import { GEAR_INFO, gearPaces, makeRng } from './chaos';
import { PaceCorrector, type Correction, type CorrectorOptions } from './corrector';
import { estimateMaxHr } from './fitness';
import * as R from './roast';
import type {
  Cue, CueMood, CueTone, CueType, Effort, FeedbackMode, FriendMove, FriendRefusal, FriendResult, FriendStatus, Gear, Voice, LiveState, Plan, PlanSegment, Profile, RunRecord, RunReport, Sample, SegmentReport, SegmentResult,
} from './types';
import { clamp, formatPace, spokenPace } from './util';
import { intensityOfPace } from './vdot';

export interface CoachOptions {
  profile?: Profile;
  /** 같은 종류의 경고를 다시 말하기까지 최소 간격(초) */
  cueCooldownS?: number;
  /** 구간 시작 후 경고를 참는 시간(초)·거리(m) */
  graceS?: number;
  graceM?: number;
  /** 벗어난 상태가 이만큼 지속돼야 경고(초) */
  sustainS?: number;
  /** 현재 페이스 계산 창(초) */
  windowS?: number;
  /** 힘들어할 때 목표를 자동으로 늦춰줄지 */
  autoAdjust?: boolean;
  /** 말투. 미친 페이스 플랜이면 기본 roast */
  voice?: Voice;
  /** 다음 구간 몇 초 전에 미리 알려줄지. 0이면 안 함. 미친 페이스 플랜이면 기본 10 */
  countdownS?: number;
  /** 멘트 고르는 난수 시드 */
  seed?: number;
  /** 러닝 시작 시각(기기 로컬, 0~23). 주면 첫 멘트에 시간대 드립이 붙는다 */
  startHour?: number;
  /** 페이스 교정 방식. 기본 adaptive (벗어난 정도에 따라 5/7/9초마다) */
  feedback?: FeedbackMode;
  /** adaptive 교정 세부 설정 (간격, 심각도 기준 등) */
  corrector?: CorrectorOptions;
}

interface SegStat {
  t: number; d: number; inRangeT: number; hrSum: number; hrT: number;
  slowT: number; adjusted: number;
}

const MAX_SPEED = 11; // m/s. 이보다 빠르면 GPS 튐으로 보고 무시

/**
 * 친구 조종 모드 안전 규칙. 친구가 눌러도 엔진의 안전 규칙이 먼저다.
 * - 워밍업(최소 3분)·쿨다운 중엔 못 건드림
 * - 공격(멧돼지·경찰)은 러닝당 3번, 봐주기는 2번, 누른 뒤 90초는 다시 못 누름
 * - 이미 빠른 기어거나, 빠른 기어 직후 회복 중이거나, 심박이 높으면 공격 무시
 * - 빠른 기어 시간이 전체 계획의 40%를 넘게 만들면 공격 무시
 * - 공격 뒤엔 반드시 1분 회복 기어가 붙는다
 */
export const FRIEND_RULES = {
  attacks: 3,
  mercies: 2,
  gapS: 90,
  minWarmupS: 180,
  hardShareMax: 0.4,
  /** 공격 구간 길이(초). 초보는 전력질주가 더 짧다 */
  attackS: { sprint: 20, sprintBeginner: 15, fast: 40 },
  recoveryS: 60,
  mercyS: 60,
} as const;

/** 친구 이름 정리: 공백·특수기호 정리, 최대 8글자. 비면 '익명의 친구' */
export function cleanFriendName(raw: string | undefined | null): string {
  const s = Array.from(String(raw ?? '').replace(/[\u0000-\u001f{}<>\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8).join('').trim();
  return s || '익명의 친구';
}

/**
 * 실시간 러닝 코치. 타이머를 갖지 않는 순수 상태 기계라서
 * 앱(GPS 콜백)에서 push(sample)만 불러 주면 된다.
 */
export class LiveCoach {
  readonly plan: Plan;
  private o: Required<Omit<CoachOptions, 'profile'>> & { profile?: Profile };
  private samples: Sample[] = [];
  private bounds: number[] = [];
  private seg = 0;
  private segStartD = 0;
  private segStartT = 0;
  private targets: number[];
  private stats: SegStat[];
  private lastCue = new Map<CueType, number>();
  private offSince: { dir: 'fast' | 'slow' | null; t: number } = { dir: null, t: 0 };
  private warned = false;
  private hrHighSince: number | null = null;
  private splitsDone = 0;
  private splits: number[] = [];
  private lastSplitT = 0;
  private halfwayDone = false;
  private done = false;
  private maxHr?: number;
  private countdownDone = -1;
  private rnd: () => number;
  private slowCount = 0;
  private lastWarnDir: 'fast' | 'slow' | null = null;
  private usedLines = new Map<string[], Set<number>>();
  private corr: PaceCorrector;
  private friendAttacks = 0;
  private friendMercies = 0;
  private lastFriendT = -Infinity;
  /** 마지막 빠른 기어가 끝난 시각과 길이 (친구 공격 전 회복 확인용) */
  private lastHardEnd: { t: number; dur: number; gear: Gear } | null = null;

  constructor(plan: Plan, opts: CoachOptions = {}) {
    // 친구 조종 모드가 구간을 끼워 넣으므로 구간 배열은 복사해서 쓴다
    this.plan = { ...plan, segments: [...plan.segments] };
    const chaos = plan.mode === 'chaos';
    const feedback: FeedbackMode = opts.feedback ?? 'adaptive';
    // adaptive: 짧은 창(10~12초)으로 지금 페이스를 보고 바로바로 교정
    // 미친 페이스는 구간이 짧아서(전력질주 10~30초) 더 빠르게
    const base = feedback === 'classic'
      ? { cueCooldownS: 45, graceS: 45, graceM: 150, sustainS: 15, windowS: 30 }
      : chaos
        ? { cueCooldownS: 20, graceS: 8, graceM: 30, sustainS: 3, windowS: 10 }
        : { cueCooldownS: 30, graceS: 10, graceM: 40, sustainS: 3, windowS: 12 };
    this.o = {
      ...base, voice: chaos ? 'roast' : 'calm', countdownS: chaos ? 10 : 0, feedback, corrector: {},
      autoAdjust: true, seed: plan.seed ?? 1, startHour: -1, ...opts,
    };
    this.corr = new PaceCorrector({ firstDelayS: this.o.sustainS, ...this.o.corrector });
    this.rnd = makeRng(this.o.seed + 7);
    let acc = 0;
    for (const s of plan.segments) { acc += s.distanceM; this.bounds.push(acc); }
    this.targets = plan.segments.map((s) => s.pace);
    this.stats = plan.segments.map(() => ({ t: 0, d: 0, inRangeT: 0, hrSum: 0, hrT: 0, slowT: 0, adjusted: 0 }));
    this.maxHr = opts.profile ? estimateMaxHr(opts.profile) : undefined;
  }

  /** 첫 안내 (러닝 시작 버튼을 누른 직후) */
  start(): Cue[] {
    const s = this.plan.segments[0];
    if (!s) return [];
    let text = this.startLine(s, 0);
    if (this.roast && this.o.startHour >= 0) {
      const tod = R.timeOfDayLine(this.o.startHour, this.rnd);
      if (tod) text = `${tod} ${text}`;
    }
    return [this.cue('segment_start', 0, text, { index: 0, ...gearData(s) })];
  }

  push(raw: Sample): Cue[] {
    if (this.done) return [];
    const prev = this.samples[this.samples.length - 1];
    let sample = raw;
    if (prev) {
      if (raw.t <= prev.t) return [];
      const dd = raw.d - prev.d;
      // GPS 튐: 거리가 줄거나 말도 안 되게 빠르면 이전 거리로 유지
      if (dd < 0 || dd / (raw.t - prev.t) > MAX_SPEED) sample = { ...raw, d: prev.d };
    }
    this.samples.push(sample);
    if (this.samples.length > 2000) this.samples.splice(0, 1000);

    const cues: Cue[] = [];
    const dt = prev ? sample.t - prev.t : 0;
    const t = sample.t, d = sample.d;

    // 현재 구간 통계
    const st = this.stats[this.seg]!;
    st.t += dt; st.d += prev ? sample.d - prev.d : 0;
    if (sample.hr) { st.hrSum += sample.hr * dt; st.hrT += dt; }

    const cur = this.currentPace();
    const seg = this.plan.segments[this.seg]!;
    const target = this.targets[this.seg]!;
    if (cur !== null && Math.abs(cur - target) <= seg.tolerance) st.inRangeT += dt;

    // km 스플릿
    while (d >= (this.splitsDone + 1) * 1000) {
      this.splitsDone++;
      const split = this.interpTime((this.splitsDone) * 1000) - this.lastSplitT;
      this.lastSplitT += split;
      this.splits.push(Math.round(split));
      const text = this.roast ? this.splitLine(split) : `${this.splitsDone}킬로미터. 이번 1킬로 ${spokenPace(split)}.`;
      cues.push(this.cue('split', t, text, { km: this.splitsDone, split: Math.round(split) }));
    }
    if (!this.halfwayDone && d >= this.plan.totalDistanceM / 2 && this.plan.totalDistanceM >= 3000) {
      this.halfwayDone = true;
      cues.push(this.roast ? this.cue('halfway', t, this.say(R.HALFWAY, {}), {}, true) : this.cue('halfway', t, '절반 왔어요. 지금처럼만 가요.', {}, false));
    }

    // 구간 전환
    while (this.seg < this.plan.segments.length && d >= this.bounds[this.seg]!) {
      const ended = this.plan.segments[this.seg]!;
      if (ended.gear && GEAR_INFO[ended.gear].hard) this.lastHardEnd = { t, dur: this.stats[this.seg]!.t, gear: ended.gear };
      this.seg++;
      this.segStartD = this.bounds[this.seg - 1]!;
      this.segStartT = this.interpTime(this.segStartD);
      this.offSince = { dir: null, t };
      this.warned = false;
      this.hrHighSince = null;
      this.corr.reset();
      if (this.seg >= this.plan.segments.length) {
        this.done = true;
        const avg = t / (d / 1000);
        let text = `완주! 평균 ${spokenPace(avg)}. 오늘 얼마나 힘들었는지 알려주세요.`;
        if (this.roast) {
          const c = this.report().compliance;
          text = this.say(c >= 75 ? R.FINISH_W : c >= 45 ? R.FINISH_MID : R.FINISH_L, { p: spokenPace(avg) });
        }
        cues.push(this.cue('finish', t, text, { avg: Math.round(avg) }));
        return cues;
      }
      const n = this.plan.segments[this.seg]!;
      const eased = this.maybeCarryAdjust();
      cues.push(this.cue('segment_start', t, this.startLine(n, this.seg), { index: this.seg, ...gearData(n), target: this.targets[this.seg]! }));
      if (eased) cues.push(this.cue('adjusted', t, this.say(R.ADJUSTED, { p: spokenPace(this.targets[this.seg]!) }), { from: n.pace, to: this.targets[this.seg]! }));
    }
    if (this.done) return cues;

    // 다음 구간 미리 알림 (미친 페이스: "10초 뒤 기어 체인지")
    const next = this.plan.segments[this.seg + 1];
    const segDur = this.plan.segments[this.seg]!.durationS ?? Infinity;
    if (this.o.countdownS > 0 && next && next.kind !== 'cooldown' && this.countdownDone < this.seg && segDur >= this.o.countdownS + 20) {
      const speed = 1000 / (cur ?? this.targets[this.seg]!); // m/s
      const left = (this.bounds[this.seg]! - d) / speed;
      if (left <= this.o.countdownS && t - this.segStartT >= 3) {
        this.countdownDone = this.seg;
        const s = Math.max(1, Math.round(left));
        const g = next.gear ? GEAR_INFO[next.gear].name : next.label;
        const text = this.roast ? this.say(R.COUNTDOWN, { s, g, p: spokenPace(next.pace) }) : `${s}초 뒤 ${next.label}, ${spokenPace(next.pace)}.`;
        cues.push(this.cue('countdown', t, text, { inS: s, ...gearData(next) }));
      }
    }

    // 미친 페이스: 구간이 짧아서 이전 기어가 섞이지 않게 이번 구간 안의 샘플로만 판단
    const adaptive = this.o.feedback === 'adaptive';
    cues.push(...this.paceCues(t, d, this.plan.mode === 'chaos' || adaptive ? this.segmentPace() : cur));
    cues.push(...this.hrCues(t, sample.hr));
    return cues;
  }

  private paceCues(t: number, d: number, cur: number | null): Cue[] {
    const seg = this.plan.segments[this.seg]!;
    const target = this.targets[this.seg]!;
    const out: Cue[] = [];
    const sinceStartT = t - this.segStartT, sinceStartD = d - this.segStartD;
    if (cur === null || (sinceStartT < this.o.graceS && sinceStartD < this.o.graceM)) return out;
    if (seg.kind === 'jog') return out; // 회복 조깅은 걷든 뛰든 자유

    const diff = cur - target; // +면 느림
    let dir: 'fast' | 'slow' | null = diff < -seg.tolerance ? 'fast' : diff > seg.tolerance ? 'slow' : null;
    if (dir === 'slow' && seg.gear === 'crawl') dir = null; // 쉬는 기어는 느려도 OK
    if (dir !== this.offSince.dir) this.offSince = { dir, t };
    const held = t - this.offSince.t;
    const st = this.stats[this.seg]!;
    if (dir === 'slow') st.slowT += this.samples.length > 1 ? t - this.samples[this.samples.length - 2]!.t : 0;

    if (this.o.feedback === 'adaptive') {
      // 워밍업·쿨다운·쉬는 기어는 느린 건 괜찮다
      const chill = seg.kind === 'warmup' || seg.kind === 'cooldown' || seg.gear === 'crawl';
      const c = this.corr.update(t, cur, target, seg.tolerance, { slow: !chill });
      if (c) out.push(this.correctionCue(c, seg, target, t));
    } else if (dir && held >= this.o.sustainS) {
      const type = dir === 'fast' ? 'too_fast' : 'too_slow';
      if (this.ready(type, t)) {
        this.warned = true;
        this.lastWarnDir = dir;
        if (dir === 'slow') this.slowCount++;
        out.push(this.cue(type, t, this.roast ? this.roastPace(seg, dir, Math.abs(diff), target) : paceText(seg, dir, Math.abs(diff), target), { diff: Math.round(diff), target }));
      }
    } else if (!dir && this.warned && held >= 8) {
      this.warned = false;
      const lines = this.lastWarnDir === 'slow' ? R.COMEBACK : R.ON_PACE;
      out.push(this.cue('on_pace', t, this.roast ? this.say(lines, {}) : '좋아요, 지금 페이스 그대로!', { comeback: this.lastWarnDir === 'slow' ? 1 : 0 }, true));
      this.lastWarnDir = null;
    }

    // 힘들어하면 목표를 살짝 늦춘다 (절대 빠르게 올리지 않음: 안전 우선)
    if (this.o.autoAdjust && (seg.kind === 'steady' || seg.kind === 'work') && st.slowT >= 120 && st.adjusted < 2 && dir === 'slow') {
      const add = Math.round(clamp(diff / 2, 4, 12));
      this.targets[this.seg] = target + add;
      st.adjusted++;
      st.slowT = 0;
      out.push(this.cue('adjusted', t, this.roast ? this.say(R.ADJUSTED, { p: spokenPace(target + add) }) : `괜찮아요, 오늘 몸 상태에 맞춰 목표를 ${formatPace(target + add)}로 늦췄어요.`, { from: target, to: target + add }));
    }
    return out;
  }

  /**
   * 앞 빠른 구간에서 목표를 늦췄으면 다음 빠른 구간도 절반만큼 늦춘다.
   * 미친 페이스 모드는 짧아서 자동 완화가 안 걸리니, 앞 빠른 구간을 실제로 못 따라갔으면
   * 다음 빠른 구간을 실시간으로 늦춰준다 (같은 기어끼리만, 절대 빠르게 올리지 않음).
   * 늦췄으면 true (미친 페이스에서 멘트용)
   */
  private maybeCarryAdjust(): boolean {
    const n = this.plan.segments[this.seg]!;
    if (n.kind !== 'work') return false;
    for (let i = this.seg - 1; i >= 0; i--) {
      const p = this.plan.segments[i]!;
      if (p.kind !== 'work') continue;
      if (this.plan.mode === 'chaos') {
        if (p.gear !== n.gear) continue;
        const st = this.stats[i]!;
        if (st.d < 40) return false;
        const miss = st.t / (st.d / 1000) - this.targets[i]!;
        if (miss > p.tolerance + 4) {
          this.targets[this.seg] = n.pace + Math.round(clamp(miss / 2, 3, 20));
          return this.roast;
        }
        return false;
      }
      const delta = this.targets[i]! - p.pace;
      if (delta > 0) this.targets[this.seg] = n.pace + Math.round(delta / 2);
      return false;
    }
    return false;
  }

  private get roast() { return this.o.voice !== 'calm'; }

  private correctionCue(c: Correction, seg: PlanSegment, target: number, t: number): Cue {
    const data = { diff: c.deltaS, target, severity: c.severity, kind: c.kind, count: c.count, nextInS: c.nextInS };
    if (c.kind === 'back') {
      const comeback = this.lastWarnDir === 'slow' && this.roast;
      const lines = this.o.voice === 'spicy' ? R.NUDGE_SPICY.back : comeback ? R.COMEBACK : this.roast ? [...R.ON_PACE, ...R.NUDGE_ROAST.back] : null;
      this.lastWarnDir = null;
      return this.cue('on_pace', t, lines ? this.say(lines, {}) : '좋아요, 지금 페이스 그대로!', { ...data, comeback: comeback ? 1 : 0 });
    }
    const type: CueType = c.kind === 'closing' ? 'closing' : c.dir === 'fast' ? 'too_fast' : 'too_slow';
    if (c.kind === 'warn' || c.kind === 'repeat' || c.kind === 'overshoot') this.lastWarnDir = c.dir;
    if (c.kind === 'warn' && c.dir === 'slow') this.slowCount++;
    const abs = Math.abs(c.deltaS);
    let text: string;
    if (!this.roast) text = calmCorrection(c, seg, abs, target);
    else {
      const set = this.o.voice === 'spicy' ? R.NUDGE_SPICY : R.NUDGE_ROAST;
      const v = { s: abs, p: spokenPace(target), n: this.slowCount };
      if (c.kind === 'warn') text = set.warn ? this.say(set.warn[c.dir], v) : this.roastPace(seg, c.dir, abs, target);
      else if (c.kind === 'closing') text = this.say(set.closing[c.dir], v);
      else if (c.kind === 'overshoot') text = this.say(set.overshoot[c.dir], v);
      else text = this.say(set.repeat[c.dir][c.severity], v);
    }
    return this.cue(type, t, text, data);
  }

  /** 묶음에서 아직 안 쓴 멘트를 골라 채운다 (다 쓰면 다시 섞음) */
  private say(lines: string[], v: Record<string, string | number>): string {
    let used = this.usedLines.get(lines);
    if (!used || used.size >= lines.length) { used = new Set(); this.usedLines.set(lines, used); }
    const free = lines.map((_, i) => i).filter((i) => !used!.has(i));
    const i = free[Math.floor(this.rnd() * free.length)]!;
    used.add(i);
    return R.fill(lines[i]!, v);
  }

  private splitLine(split: number): string {
    const km = this.splitsDone, p = spokenPace(split);
    const prev = this.splits[this.splits.length - 2];
    if (prev === undefined) return this.say(R.SPLIT, { km, p });
    const diff = Math.round(split - prev);
    if (Math.abs(diff) <= 3) return this.say(R.SPLIT_EVEN, { km, p });
    return this.say(diff < 0 ? R.SPLIT_FASTER : R.SPLIT_SLOWER, { km, p, s: Math.abs(diff) });
  }

  private startLine(s: PlanSegment, i: number): string {
    const target = this.targets[i]!;
    if (!this.roast) return startText(s, i, this.plan.segments.length, target);
    const p = spokenPace(target);
    if (this.plan.mode !== 'chaos') return this.say(R.KIND_START_PLAIN[s.kind], { p });
    const byKind = R.KIND_START[s.kind];
    if (byKind) return this.say(byKind, { p });
    if (s.gear) return this.say(R.GEAR_START[s.gear], { p });
    return this.say(R.GEAR_START[s.kind === 'work' ? 'fast' : 'easy'], { p });
  }

  private roastPace(s: PlanSegment, dir: 'fast' | 'slow', diff: number, target: number): string {
    const v = { s: Math.round(diff), p: spokenPace(target) };
    if (dir === 'slow') {
      const n = this.slowCount;
      return this.say(n >= 5 ? R.TOO_SLOW_3 : n >= 3 ? R.TOO_SLOW_2 : R.TOO_SLOW, { ...v, n });
    }
    if (s.kind === 'warmup') return this.say(R.TOO_FAST_WARMUP, v);
    const chill = s.kind === 'cooldown' || s.gear === 'crawl' || s.gear === 'easy';
    return this.say(chill ? R.TOO_FAST_EASY : R.TOO_FAST, v);
  }

  private hrCues(t: number, hr?: number): Cue[] {
    if (!hr || !this.maxHr) return [];
    const seg = this.plan.segments[this.seg]!;
    const cap = seg.kind === 'warmup' ? 0.75 : seg.kind === 'work' ? 0.95 : seg.kind === 'build' ? 0.82 : 0.85;
    if (hr > cap * this.maxHr) {
      this.hrHighSince ??= t;
      if (t - this.hrHighSince >= 20 && this.ready('hr_high', t)) {
        const text = this.roast ? this.say(R.HR_HIGH, { hr: Math.round(hr) }) : `심박이 ${Math.round(hr)}으로 높아요. 페이스를 조금 늦추고 숨을 고르세요.`;
        return [this.cue('hr_high', t, text, { hr: Math.round(hr) })];
      }
    } else this.hrHighSince = null;
    return [];
  }

  private ready(type: CueType, t: number): boolean {
    const last = this.lastCue.get(type);
    return last === undefined || t - last >= this.o.cueCooldownS;
  }

  private cue(type: CueType, t: number, text: string, data: Record<string, number | string> = {}, speak = true): Cue {
    this.lastCue.set(type, t);
    const { tone, mood, interrupt } = cueStyle(type, data, this.o.voice);
    // 반대 방향 경고도 같이 쿨다운 (빨라요/느려요 번갈아 말하지 않게)
    if (type === 'too_fast') this.lastCue.set('too_slow', t - this.o.cueCooldownS / 2);
    if (type === 'too_slow') this.lastCue.set('too_fast', t - this.o.cueCooldownS / 2);
    return { type, t, text, speak, data, tone, mood, interrupt };
  }

  /** 이번 구간 시작 3초 뒤부터, 최근 windowS 초 동안의 페이스 (최소 6초·25m) */
  segmentPace(): number | null {
    const s = this.samples;
    const last = s[s.length - 1];
    if (!last) return null;
    const from = this.segStartT + 3;
    for (let i = s.length - 2; i >= 0; i--) {
      const p = s[i]!;
      if (p.t < from) break;
      const dt = last.t - p.t, dd = last.d - p.d;
      if (dt >= this.o.windowS && dd >= 25) return dt / (dd / 1000);
    }
    // 창을 다 못 채웠으면 구간 안에서 가장 긴 범위로
    const first = s.find((p) => p.t >= from);
    if (!first || first === last) return null;
    const dt = last.t - first.t, dd = last.d - first.d;
    return dt >= 6 && dd >= 25 ? dt / (dd / 1000) : null;
  }

  /** 최근 windowS 초(최소 60m) 동안의 페이스 */
  currentPace(): number | null {
    const s = this.samples;
    const last = s[s.length - 1];
    if (!last) return null;
    for (let i = s.length - 2; i >= 0; i--) {
      const p = s[i]!;
      const dt = last.t - p.t, dd = last.d - p.d;
      if (dt >= this.o.windowS && dd >= 60) return dt / (dd / 1000);
      if (dd >= 250) return dt / (dd / 1000);
    }
    return null; // 아직 판단할 데이터 부족 (또는 멈춰 있음)
  }

  /** 거리 d에 도달한 시각을 샘플 사이 선형보간으로 */
  private interpTime(d: number): number {
    const s = this.samples;
    for (let i = s.length - 1; i > 0; i--) {
      const a = s[i - 1]!, b = s[i]!;
      if (a.d <= d && b.d >= d) return b.d === a.d ? b.t : a.t + ((d - a.d) / (b.d - a.d)) * (b.t - a.t);
    }
    return s[s.length - 1]?.t ?? 0;
  }

  /** 친구 화면 버튼 상태 */
  friendStatus(t = this.lastT()): FriendStatus {
    const a = this.friendCheck('boar', t), m = this.friendCheck('mercy', t);
    return {
      attack: a.reason, mercy: m.reason,
      attacksLeft: Math.max(0, FRIEND_RULES.attacks - this.friendAttacks),
      mercyLeft: Math.max(0, FRIEND_RULES.mercies - this.friendMercies),
      waitS: Math.max(a.waitS, 0),
    };
  }

  /**
   * 친구 조종 모드: 친구가 버튼을 누르면 지금 위치에서 바로 기어를 바꾼다.
   * 공격이면 [지금 구간 자르기] → 빠른 기어 → 1분 회복 → 원래 구간 나머지 → 이후 플랜.
   * 안전 규칙에 걸리면 아무것도 안 바꾸고 이유를 돌려준다.
   */
  friend(move: FriendMove, rawName: string, t = this.lastT()): FriendResult {
    const chk = this.friendCheck(move, t);
    if (chk.reason) return { ok: false, reason: chk.reason, text: R.fill(R.FRIEND_REFUSAL[chk.reason], { s: chk.waitS }), cues: [] };
    const name = cleanFriendName(rawName);
    const i = this.seg;
    const segs = this.plan.segments;
    const cur = segs[i]!;
    const d = this.samples[this.samples.length - 1]?.d ?? 0;
    const covered = clamp(d - this.segStartD, 0, cur.distanceM);
    const remain = cur.distanceM - covered;
    const curHard = !!cur.gear && GEAR_INFO[cur.gear].hard;
    const pace = this.gearPaceTable();
    const mk = (gear: Gear, sec: number, kind: PlanSegment['kind']): PlanSegment => {
      const distanceM = Math.max(30, Math.round((sec / pace[gear]) * 1000 / 10) * 10);
      return {
        kind, gear, label: `${GEAR_INFO[gear].emoji} ${GEAR_INFO[gear].name}`, distanceM, pace: pace[gear],
        tolerance: gear === 'crawl' ? 30 : gear === 'sprint' ? 12 : 8, durationS: Math.round((distanceM / 1000) * pace[gear]),
      };
    };
    const ins: PlanSegment[] = [];
    let gear: Gear;
    if (move === 'mercy') {
      gear = 'crawl';
      const rest = mk('crawl', FRIEND_RULES.mercyS, 'steady');
      if (cur.gear === 'crawl') rest.distanceM += Math.round(remain);
      ins.push(rest);
      if (!curHard && cur.gear !== 'crawl' && remain >= 50) ins.push({ ...cur, distanceM: Math.round(remain), durationS: Math.round((remain / 1000) * cur.pace) });
      if (curHard) this.lastHardEnd = { t, dur: t - this.segStartT, gear: cur.gear! };
      this.friendMercies++;
    } else {
      gear = move === 'boar' ? 'sprint' : 'fast';
      const sec = gear === 'fast' ? FRIEND_RULES.attackS.fast : this.o.profile?.level === 'beginner' ? FRIEND_RULES.attackS.sprintBeginner : FRIEND_RULES.attackS.sprint;
      ins.push(mk(gear, sec, 'work'), mk('crawl', FRIEND_RULES.recoveryS, 'steady'));
      if (remain >= 50) ins.push({ ...cur, distanceM: Math.round(remain), durationS: Math.round((remain / 1000) * cur.pace) });
      this.friendAttacks++;
    }
    const keepTarget = this.targets[i]!;
    segs[i] = { ...cur, distanceM: covered, durationS: Math.round((covered / 1000) * cur.pace) };
    segs.splice(i + 1, 0, ...ins);
    this.targets.splice(i + 1, 0, ...ins.map((s) => (s.gear === cur.gear && s.label === cur.label ? keepTarget : s.pace)));
    this.stats.splice(i + 1, 0, ...ins.map(() => ({ t: 0, d: 0, inRangeT: 0, hrSum: 0, hrT: 0, slowT: 0, adjusted: 0 })));
    let acc = 0;
    this.bounds = segs.map((s) => (acc += s.distanceM));
    this.plan.totalDistanceM = acc;
    this.plan.estDurationS = Math.round(segs.reduce((x, s) => x + (s.distanceM / 1000) * s.pace, 0));

    // 바로 새 구간으로 넘어간다
    this.seg = i + 1;
    this.segStartD = d;
    this.segStartT = t;
    this.offSince = { dir: null, t };
    this.warned = false;
    this.corr.reset();
    this.countdownDone = this.seg;
    this.lastFriendT = t;

    const target = this.targets[this.seg]!;
    const v = { n: name, ni: R.josa(name, '이', '가'), nn: R.josa(name, '은', '는'), p: spokenPace(target) };
    const lines = move === 'mercy' ? R.FRIEND_MERCY : R.FRIEND_ATTACK[gear as 'sprint' | 'fast'];
    const text = this.roast ? this.say(lines, v) : R.fill(move === 'mercy' ? R.FRIEND_MERCY_CALM : R.FRIEND_ATTACK_CALM, v);
    const cue = this.cue('friend', t, text, { move, friend: name, index: this.seg, ...gearData(segs[this.seg]!), target });
    return { ok: true, text, cues: [cue] };
  }

  private friendCheck(move: FriendMove, t: number): { reason: FriendRefusal | null; waitS: number } {
    const no = (reason: FriendRefusal, waitS = 0) => ({ reason, waitS: Math.max(0, Math.ceil(waitS)) });
    if (this.done) return no('finished');
    if (this.plan.mode !== 'chaos') return no('not_chaos');
    const seg = this.plan.segments[this.seg]!;
    if (seg.kind === 'warmup' || t < FRIEND_RULES.minWarmupS) return no('warmup');
    if (seg.kind === 'cooldown') return no('cooldown');
    const used = move === 'mercy' ? this.friendMercies >= FRIEND_RULES.mercies : this.friendAttacks >= FRIEND_RULES.attacks;
    if (used) return no('limit');
    const gap = this.lastFriendT + FRIEND_RULES.gapS - t;
    if (gap > 0) return no('too_soon', gap);
    if (move === 'mercy') return { reason: null, waitS: 0 };
    if (this.hrHighSince !== null) return no('hr_high');
    if (seg.gear && GEAR_INFO[seg.gear].hard) return no('hard_now');
    if (this.lastHardEnd) {
      const h = this.lastHardEnd;
      const need = h.gear === 'sprint' ? Math.max(60, h.dur * 2) : Math.max(45, h.dur);
      if (h.t + need > t) return no('recovering', h.t + need - t);
    }
    const dur = (s: PlanSegment) => s.durationS ?? (s.distanceM / 1000) * s.pace;
    const total = this.plan.segments.reduce((x, s) => x + dur(s), 0);
    const hard = this.plan.segments.reduce((x, s) => x + (s.gear && GEAR_INFO[s.gear].hard ? dur(s) : 0), 0);
    const add = move === 'boar' ? FRIEND_RULES.attackS.sprint : FRIEND_RULES.attackS.fast;
    if ((hard + add) / (total + add + FRIEND_RULES.recoveryS) > FRIEND_RULES.hardShareMax) return no('hard_cap');
    return { reason: null, waitS: 0 };
  }

  /** 기어별 페이스: 이 플랜에 이미 있는 값을 우선 (오늘 날씨 반영), 없으면 체력 존에서 */
  private gearPaceTable(): Record<Gear, number> {
    const out = gearPaces(this.plan.fitness);
    for (const s of this.plan.segments) {
      if (s.gear && s.kind !== 'warmup' && s.kind !== 'cooldown') out[s.gear] = s.pace;
    }
    return out;
  }

  private lastT(): number {
    return this.samples[this.samples.length - 1]?.t ?? 0;
  }

  state(): LiveState {
    const last = this.samples[this.samples.length - 1] ?? { t: 0, d: 0 };
    const i = Math.min(this.seg, this.plan.segments.length - 1);
    const seg = this.plan.segments[i]!;
    return {
      segmentIndex: i,
      segment: seg,
      targetPace: this.targets[i]!,
      currentPace: this.currentPace(),
      avgPace: last.d > 50 ? last.t / (last.d / 1000) : null,
      distanceM: last.d,
      elapsedS: last.t,
      segmentProgress: clamp((last.d - this.segStartD) / seg.distanceM, 0, 1),
      totalProgress: clamp(last.d / this.plan.totalDistanceM, 0, 1),
      finished: this.done,
    };
  }

  /** 러닝 후 분석. 사용자 힘듦이 없으면 추정값을 준다 */
  report(): RunReport {
    const rows = this.plan.segments.map((s, i) => {
      const st = this.stats[i]!;
      const actual = st.d > 0 ? st.t / (st.d / 1000) : 0;
      const r: SegmentReport = {
        kind: s.kind, label: s.label, targetPace: s.pace, actualPace: Math.round(actual),
        deltaS: Math.round(actual - s.pace), inRange: st.t ? Math.round((st.inRangeT / st.t) * 100) / 100 : 0,
      };
      return { r, seg: s, d: st.d };
    }).filter((x) => x.r.actualPace > 0);
    const segs = rows.map((x) => x.r);
    const scored = rows.filter((x) => x.seg.kind !== 'jog');
    const wsum = scored.reduce((a, x) => a + x.d, 0) || 1;
    let compliance = 0;
    for (const { r, seg, d } of scored) {
      const dev = Math.max(0, Math.abs(r.deltaS) - seg.tolerance);
      compliance += (0.5 * r.inRange + 0.5 * clamp(1 - dev / 30, 0, 1)) * d / wsum;
    }
    const highlights: string[] = [];
    const warm = segs.find((s) => s.kind === 'warmup');
    if (warm && warm.deltaS < -15) highlights.push(`워밍업을 목표보다 ${-warm.deltaS}초 빠르게 달렸어요. 다음엔 처음을 더 천천히!`);
    const works = segs.filter((s) => s.kind === 'work');
    if (works.length >= 3 && this.plan.mode !== 'chaos') {
      const spread = Math.max(...works.map((w) => w.actualPace)) - Math.min(...works.map((w) => w.actualPace));
      highlights.push(spread <= 8 ? `빠른 구간 ${works.length}개를 ${spread}초 차이로 고르게 달렸어요.` : `빠른 구간끼리 ${spread}초 차이가 났어요. 첫 구간을 아끼면 더 고르게 갈 수 있어요.`);
    }
    if (this.splits.length >= 3) {
      const h = Math.floor(this.splits.length / 2);
      const a = avg(this.splits.slice(0, h)), b = avg(this.splits.slice(h));
      if (b < a - 3) highlights.push('후반이 더 빨랐어요 (네거티브 스플릿). 아주 좋아요.');
      if (b > a + 20) highlights.push('후반에 많이 느려졌어요. 초반을 조금 아껴봐요.');
    }
    if (this.plan.mode === 'chaos') {
      const gears = rows.filter((x) => x.seg.gear && x.seg.kind !== 'warmup' && x.seg.kind !== 'cooldown');
      const nailed = gears.filter((x) => x.r.inRange >= 0.5 || Math.abs(x.r.deltaS) <= x.seg.tolerance).length;
      if (gears.length) highlights.unshift(`기어 체인지 ${gears.length}번 중 ${nailed}번 성공. ${nailed / gears.length >= 0.75 ? 'W 확정 🏆' : nailed / gears.length >= 0.45 ? '반타작 ⚖️' : '엘 가져가 🫴L'}`);
      const sprints = gears.filter((x) => x.seg.gear === 'sprint' || x.seg.gear === 'fast');
      if (sprints.length) {
        const best = Math.min(...sprints.map((x) => x.r.actualPace));
        highlights.push(`오늘 최고 속도 구간 ${formatPace(best)}/km.`);
      }
    }
    return {
      segments: segs,
      compliance: Math.round(compliance * 100),
      estimatedEffort: this.estimateEffort(),
      highlights,
    };
  }

  private estimateEffort(): Effort {
    const last = this.samples[this.samples.length - 1];
    if (!last || last.d < 500) return 2;
    const vdot = this.plan.fitness.vdot;
    // 본 구간 기준 강도
    let t = 0, d = 0;
    this.plan.segments.forEach((s, i) => { if (s.kind !== 'warmup' && s.kind !== 'cooldown') { t += this.stats[i]!.t; d += this.stats[i]!.d; } });
    if (d < 300) { t = last.t; d = last.d; }
    const intensity = intensityOfPace(vdot, t / (d / 1000));
    let e = intensity < 0.64 ? 1 : intensity < 0.7 ? 2 : intensity < 0.78 ? 3 : intensity < 0.87 ? 4 : 5;
    const hasWork = this.plan.segments.some((s) => s.kind === 'work');
    if (hasWork) e = Math.max(e, 3);
    const totalMin = last.t / 60;
    if (totalMin > 75) e += 1;
    if (this.splits.length >= 3) {
      const h = Math.floor(this.splits.length / 2);
      if (avg(this.splits.slice(h)) > avg(this.splits.slice(0, h)) + 20) e += 1; // 후반에 무너짐
    }
    return clamp(e, 1, 5) as Effort;
  }

  /** 저장용 기록으로 변환 */
  toRunRecord(meta: { id: string; startedAt: number; effort?: Effort; temperatureC?: number; elevationGainM?: number }): RunRecord {
    const last = this.samples[this.samples.length - 1] ?? { t: 0, d: 0 };
    const segments: SegmentResult[] = this.plan.segments.map((s, i) => {
      const st = this.stats[i]!;
      return { kind: s.kind, distanceM: Math.round(st.d), durationS: Math.round(st.t), targetPace: s.pace, avgHr: st.hrT ? Math.round(st.hrSum / st.hrT) : undefined };
    }).filter((s) => s.distanceM > 0);
    const hrs = this.samples.filter((s) => s.hr).map((s) => s.hr!);
    return {
      id: meta.id,
      startedAt: meta.startedAt,
      type: this.plan.type,
      distanceM: Math.round(last.d),
      durationS: Math.round(last.t),
      effort: meta.effort ?? this.estimateEffort(),
      segments,
      splits: [...this.splits],
      avgHr: hrs.length ? Math.round(avg(hrs)) : undefined,
      maxHr: hrs.length ? Math.max(...hrs) : undefined,
      temperatureC: meta.temperatureC,
      elevationGainM: meta.elevationGainM,
    };
  }
}

/** 효과음·감정·끊기 여부. 사람 코치처럼 들리게 하는 앱 쪽 힌트 */
function cueStyle(type: CueType, data: Record<string, number | string>, voice: Voice): { tone?: CueTone; mood: CueMood; interrupt: boolean } {
  const calm = voice === 'calm';
  const severe = data.severity === 'severe';
  switch (type) {
    case 'too_fast': return { tone: 'slow_down', mood: calm ? 'neutral' : severe ? 'urgent' : 'annoyed', interrupt: true };
    case 'too_slow': return { tone: 'speed_up', mood: calm ? 'neutral' : severe ? 'urgent' : 'annoyed', interrupt: true };
    case 'closing': return { tone: data.diff !== undefined && Number(data.diff) < 0 ? 'slow_down' : 'speed_up', mood: calm ? 'neutral' : 'hype', interrupt: true };
    case 'on_pace': return { tone: 'good', mood: calm ? 'neutral' : 'proud', interrupt: false };
    case 'hr_high': return { tone: 'alert', mood: 'urgent', interrupt: true };
    case 'segment_start': case 'countdown': return { tone: 'info', mood: calm ? 'neutral' : 'hype', interrupt: true };
    case 'finish': return { tone: 'good', mood: calm ? 'neutral' : 'proud', interrupt: true };
    case 'friend': return { tone: data.move === 'mercy' ? 'good' : 'alert', mood: calm ? 'neutral' : data.move === 'mercy' ? 'chill' : 'hype', interrupt: true };
    case 'adjusted': return { tone: 'info', mood: calm ? 'neutral' : 'chill', interrupt: false };
    default: return { mood: calm ? 'neutral' : 'chill', interrupt: false };
  }
}

function calmCorrection(c: Correction, s: PlanSegment, abs: number, target: number): string {
  if (c.kind === 'warn') return paceText(s, c.dir, abs, target);
  if (c.kind === 'closing') return c.dir === 'fast' ? '좋아요, 조금만 더 늦춰요.' : '좋아요, 조금만 더 올려요.';
  if (c.kind === 'overshoot') return c.dir === 'fast' ? '이번엔 조금 빨라요. 살짝 풀어요.' : '이번엔 조금 느려요. 살짝 올려요.';
  const word = c.severity === 'severe' ? '많이' : c.severity === 'medium' ? '조금' : '살짝';
  return c.dir === 'fast' ? `아직 ${word} 빨라요.` : `아직 ${word} 느려요.`;
}

const gearData = (s: PlanSegment): Record<string, string | number> =>
  s.gear ? { gear: s.gear, gearName: GEAR_INFO[s.gear].name, emoji: GEAR_INFO[s.gear].emoji, pace: s.pace } : { pace: s.pace };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function startText(s: PlanSegment, i: number, n: number, target = s.pace): string {
  const p = spokenPace(target);
  switch (s.kind) {
    case 'warmup': return `러닝 시작! 처음엔 ${p} 페이스로 천천히 몸을 풀어요. 옆 사람과 대화할 수 있을 정도면 충분해요.`;
    case 'build': return `몸이 풀렸어요. 조금씩 올려서 ${p}까지.`;
    case 'work': return `${s.label}. ${p} 페이스로 힘차게!`;
    case 'jog': return `잘했어요. 천천히 조깅하면서 숨 고르세요.`;
    case 'cooldown': return `마지막 쿨다운이에요. ${p}로 천천히 마무리해요.`;
    default: return `${s.label} 시작. 목표 ${p}.`;
  }
}

function paceText(s: PlanSegment, dir: 'fast' | 'slow', diff: number, target: number): string {
  const sec = Math.round(diff);
  if (dir === 'fast') {
    if (s.kind === 'warmup') return `너무 빨라요! 워밍업은 ${spokenPace(target)}로 몸만 풀어요.`;
    if (s.kind === 'cooldown') return '쿨다운이에요. 천천히 마무리해요.';
    if (s.kind === 'work') return `목표보다 ${sec}초 빨라요. 뒤 구간을 위해 조금만 아껴요.`;
    return `목표보다 ${sec}초 빨라요. 살짝 늦춰요.`;
  }
  if (s.kind === 'work') return `목표보다 ${sec}초 느려요. 팔을 더 힘차게 흔들어봐요.`;
  return `목표보다 ${sec}초 느려요. 보폭 말고 발걸음 수를 늘려봐요.`;
}
