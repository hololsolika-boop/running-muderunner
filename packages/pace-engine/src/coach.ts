import { GEAR_INFO, gearPaces, makeRng } from './chaos';
import { PaceCorrector, type Correction, type CorrectorOptions } from './corrector';
import { estimateMaxHr } from './fitness';
import { activePacks, helloMoment, LinePicker, MOMENTS, type LinePack, type Moment, type MomentInfo, type VoiceClip } from './lines';
import { bandTarget, GradeMeter, paceBand, paceFactor, type PaceBand } from './grade';
import { INFO, type Info } from './lines/info';
import * as R from './roast';
import { PaceScorer } from './score';
import type {
  Cue, CueType, Effort, FeedbackMode, FriendMove, FriendRefusal, FriendResult, FriendStatus, Gear, Voice, LiveState, PaceScore, Plan, PlanSegment, Profile, RunRecord, RunReport, Sample, SegmentReport, SegmentResult,
} from './types';
import { clamp, formatPace, perUnit, unitM, type Unit } from './util';
import { intensityOfPace } from './vdot';

export interface CoachOptions {
  /** 말하고 끊는 거리 단위. 안 주면 프로필의 것, 없으면 km */
  unit?: Unit;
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
  /** 샘플에 고도가 있으면 오르막·내리막을 목표 페이스에 반영할지. 기본 켬 */
  hills?: boolean;
  /** 멘트 고르는 난수 시드 */
  seed?: number;
  /** 쓸 대사 팩. 기본은 오늘 켜져 있는 팩 전부 (기본 세트 + 시즌) */
  packs?: LinePack[];
  /** 러닝 시작 시각(기기 로컬, 0~23). 주면 첫 멘트 앞에 시간대 인사가 붙는다 */
  startHour?: number;
  /** 페이스 교정 방식. 기본 adaptive (벗어난 정도에 따라 5/7/9초마다) */
  feedback?: FeedbackMode;
  /** adaptive 교정 세부 설정 (간격, 심각도 기준 등) */
  corrector?: CorrectorOptions;
}

interface SegStat {
  t: number; d: number; inRangeT: number; hrSum: number; hrT: number;
  slowT: number; adjusted: number;
  /** 거리로 가중한 경사 범위 배수의 합 (구간 전체의 경사 반영 목표용) */
  fastK: number; slowK: number;
  /** 경사를 평지로 환산한 거리 */
  flatD: number;
}
const newStat = (): SegStat => ({ t: 0, d: 0, inRangeT: 0, hrSum: 0, hrT: 0, slowT: 0, adjusted: 0, fastK: 0, slowK: 0, flatD: 0 });

/** 언덕 안내: 이만큼 가파르면 시작, 이 아래면 끝. 안내 사이 최소 간격(초), 이만큼은 올라야 '다 올라왔다' */
const HILL = { enter: 0.03, exit: 0.01, gapS: 60, topM: 5 } as const;

/** 코치가 할 말 하나: 화면·TTS용 글과 녹음 클립 순서 */
interface Said { text: string; clips?: VoiceClip[]; moment: Moment }

/** 대사의 '킬로'를 '마일'로 (받침에 맞게 조사도) */
export function toMiles(text: string): string {
  const josa: Record<string, string> = { 가: '이', 를: '을', 는: '은', 야: '이야', 라고: '이라고', '': '' };
  return text.replace(/킬로(라고|가|를|는|야|)/g, (_, j: string) => `마일${josa[j]}`);
}

const MAX_SPEED = 11; // m/s. 이보다 빠르면 GPS 튐으로 보고 무시

/**
 * 링크로 들어온 사람이 페이스를 바꿀 때의 안전 규칙. 누가 눌러도 이 규칙이 먼저다.
 * - 누가 한 번 바꾸면 60초 동안 아무도 못 바꾼다 (제한시간은 모두가 같이 쓴다)
 * - 워밍업(최소 3분)·쿨다운 중엔 못 건드림
 * - 공격(멧돼지·경찰)은 러닝당 8번, 봐주기는 5번까지. 누를 때마다 러닝이 길어져서 끝없이 늘어나지 않게 막는다
 * - 이미 빠른 기어거나, 빠른 기어 직후 회복 중이거나, 심박이 높으면 공격 무시
 * - 빠른 기어 시간이 전체 계획의 40%를 넘게 만들면 공격 무시
 * - 공격 뒤엔 반드시 1분 회복 기어가 붙는다
 * - 빠르게/느리게(목표 10초 옮기기)는 한 기어에서 ±20초까지. 빠르게는 공격과 같은 몸 상태 규칙을 지키고,
 *   쉬는 기어에선 안 되며, 막차(tempo) 기어 페이스보다 빨라지지 않는다
 */
export const FRIEND_RULES = {
  attacks: 8,
  mercies: 5,
  gapS: 60,
  minWarmupS: 180,
  hardShareMax: 0.4,
  /** 공격 구간 길이(초). 초보는 전력질주가 더 짧다 */
  attackS: { sprint: 20, sprintBeginner: 15, fast: 40 },
  recoveryS: 60,
  mercyS: 60,
  nudgeS: 10,
  nudgeMaxS: 20,
  /** 기어가 이만큼도 안 남았으면 페이스를 안 바꾼다 (목표를 듣자마자 또 바뀜) */
  nudgeMinLeftS: 15,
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
  private slowCount = 0;
  private lastWarnDir: 'fast' | 'slow' | null = null;
  private lines: LinePicker;
  private corr: PaceCorrector;
  private meter = new GradeMeter();
  private hill: { dir: 'up' | 'down'; rise: number; said: boolean } | null = null;
  private lastHillT = -Infinity;
  private scorer = new PaceScorer();
  /** 거리가 마지막으로 늘어난 시각 (GPS가 끊겼다 돌아온 것과 튄 것을 가르는 데 쓴다) */
  private movedT = 0;
  /** 이 시각 전 샘플은 지금 페이스 계산에 안 넣는다 (멈춰 서 있던 몇 초 때문에 다시 뛰자마자 느리다고 하지 않게) */
  private paceFrom = 0;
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
      unit: opts.profile?.unit ?? 'km', autoAdjust: true, hills: true, seed: plan.seed ?? 1, startHour: -1, packs: opts.packs ?? activePacks(new Date()), ...opts,
    };
    this.corr = new PaceCorrector({ firstDelayS: this.o.sustainS, ...this.o.corrector });
    this.lines = new LinePicker(this.o.packs, this.o.voice, makeRng(this.o.seed + 7));
    let acc = 0;
    for (const s of plan.segments) { acc += s.distanceM; this.bounds.push(acc); }
    this.targets = plan.segments.map((s) => s.pace);
    this.stats = plan.segments.map(newStat);
    this.maxHr = opts.profile ? estimateMaxHr(opts.profile) : undefined;
  }

  /** 첫 안내 (러닝 시작 버튼을 누른 직후) */
  start(): Cue[] {
    const s = this.plan.segments[0];
    if (!s) return [];
    let said = this.startLine(s, 0);
    if (this.o.startHour >= 0) {
      const hi = this.say(helloMoment(this.o.startHour));
      said = { ...said, text: `${hi.text} ${said.text}`, clips: hi.clips && said.clips && [...hi.clips, ...said.clips] };
    }
    return [this.cue('segment_start', 0, said, { index: 0, ...gearData(s) })];
  }

  push(raw: Sample): Cue[] {
    if (this.done) return [];
    const prev = this.samples[this.samples.length - 1];
    let sample = raw;
    if (prev) {
      if (raw.t <= prev.t) return [];
      const dd = raw.d - prev.d;
      // GPS 튐: 거리가 줄거나 말도 안 되게 빠르면 이전 거리로 유지
      // 신호가 끊겼다 돌아오면 거리가 한꺼번에 늘므로, 마지막으로 움직인 때부터의 속도로 본다
      if (dd < 0 || dd / (raw.t - this.movedT) > MAX_SPEED) sample = { ...raw, d: prev.d };
    }
    if (!prev || sample.d > prev.d) this.movedT = sample.t;
    this.samples.push(sample);
    if (this.samples.length > 2000) this.samples.splice(0, 1000);

    const cues: Cue[] = [];
    const dt = prev ? sample.t - prev.t : 0;
    const t = sample.t, d = sample.d;

    // 현재 구간 통계
    const st = this.stats[this.seg]!;
    const dd = prev ? sample.d - prev.d : 0;
    if (this.o.hills) this.meter.push(d, sample.alt, sample.altSource);
    const unit = paceBand(1, this.grade);
    st.t += dt; st.d += dd;
    st.fastK += dd * unit.fast; st.slowK += dd * unit.slow; st.flatD += dd * paceFactor(this.grade);
    if (sample.hr) { st.hrSum += sample.hr * dt; st.hrT += dt; }

    const cur = this.currentPace();
    const seg = this.plan.segments[this.seg]!;
    if (cur !== null && Math.abs(cur - this.aim(cur)) <= seg.tolerance) st.inRangeT += dt;
    this.scorer.push({
      t, d, seg: this.seg, pace: this.targets[this.seg]!, band: this.okBand(), tolerance: seg.tolerance, free: seg.kind === 'jog',
      lax: seg.kind === 'warmup' || seg.kind === 'cooldown' || seg.gear === 'crawl',
    });

    // km(마일) 스플릿
    const step = unitM(this.o.unit);
    while (d >= (this.splitsDone + 1) * step) {
      this.splitsDone++;
      const split = this.interpTime(this.splitsDone * step) - this.lastSplitT;
      this.lastSplitT += split;
      this.splits.push(Math.round(split));
      cues.push(this.cue('split', t, this.splitLine(split), { km: this.splitsDone, split: Math.round(split) }));
    }
    if (!this.halfwayDone && d >= this.plan.totalDistanceM / 2 && this.plan.totalDistanceM >= 3000) {
      this.halfwayDone = true;
      cues.push(this.cue('halfway', t, this.say('halfway')));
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
        const c = this.report().compliance;
        const said = this.say(c >= 75 ? 'finish_good' : c >= 45 ? 'finish_mid' : 'finish_hard', { before: INFO.finish(avg, this.o.unit) });
        cues.push(this.cue('finish', t, said, { avg: Math.round(avg) }));
        return cues;
      }
      const n = this.plan.segments[this.seg]!;
      const eased = this.maybeCarryAdjust();
      cues.push(this.cue('segment_start', t, this.startLine(n, this.seg), { index: this.seg, ...gearData(n), target: this.targets[this.seg]! }));
      if (eased) cues.push(this.cue('adjusted', t, this.say('adjusted', { after: INFO.target(this.targets[this.seg]!, this.o.unit) }), { from: n.pace, to: this.targets[this.seg]! }));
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
        cues.push(this.cue('countdown', t, this.say('countdown', { before: INFO.countdown(s, next) }), { inS: s, ...gearData(next) }));
      }
    }

    // 미친 페이스: 구간이 짧아서 이전 기어가 섞이지 않게 이번 구간 안의 샘플로만 판단
    const adaptive = this.o.feedback === 'adaptive';
    cues.push(...this.paceCues(t, d, this.plan.mode === 'chaos' || adaptive ? this.segmentPace() : cur));
    cues.push(...this.hrCues(t, sample.hr));
    cues.push(...this.hillCues(t, dd));
    return cues;
  }

  /** 지금 경사 (비율). 평지거나 고도를 모르면 0 */
  private get grade(): number { return this.o.hills ? this.meter.grade : 0; }

  /** 지금 구간에서 cur와 견줄 목표. 평지면 목표 그대로 */
  private aim(cur: number): number { return bandTarget(cur, this.okBand()); }

  /** 지금 맞다고 볼 페이스 범위 */
  private okBand(): PaceBand {
    const target = this.targets[this.seg]!;
    const a = paceBand(target, this.grade);
    // 경사가 바뀌는 순간엔 방금 20m의 경사로도 맞으면 봐준다 (언덕 첫머리에서 느리다고 하지 않게)
    const b = this.o.hills ? paceBand(target, this.meter.near) : a;
    return { fast: Math.min(a.fast, b.fast), slow: Math.max(a.slow, b.slow) };
  }

  /** 끝난 구간 전체에서 견줄 목표: 달린 길의 경사를 거리로 평균한 범위 */
  private segAim(i: number, base: number, actual: number): number {
    const st = this.stats[i]!;
    return st.d > 0 ? bandTarget(actual, { fast: (base * st.fastK) / st.d, slow: (base * st.slowK) / st.d }) : base;
  }

  /** 일시정지했다가 다시 뛸 때: 그 사이 고도가 달라졌을 수 있으니 경사를 처음부터 잰다 */
  breakTrack(): void {
    this.meter.reset();
    this.hill = null;
    this.movedT = this.lastT();
    this.paceFrom = this.lastT();
    this.corr.reset();
    this.offSince = { dir: null, t: this.lastT() };
    this.scorer.resume(this.lastT());
  }

  /** 언덕이 시작되거나 오르막이 끝나면 한 번씩만 말한다 */
  private hillCues(t: number, dd: number): Cue[] {
    const g = this.grade;
    const target = this.targets[this.seg]!;
    const jog = this.plan.segments[this.seg]!.kind === 'jog'; // 회복 조깅은 페이스가 자유
    const out: Cue[] = [];
    const emit = (moment: 'hill_up' | 'hill_top' | 'hill_down', to: number | null) => {
      this.lastHillT = t;
      out.push(this.cue('hill', t, this.say(moment, { after: to === null || jog ? null : INFO.target(to) }), { kind: moment, gradePct: Math.round(g * 100) }));
    };
    const h = this.hill;
    if (h) {
      h.rise += g * dd;
      if (h.dir === 'up' ? g < HILL.exit : g > -HILL.exit) {
        this.hill = null;
        if (h.said && h.dir === 'up' && h.rise >= HILL.topM && g > -HILL.enter) emit('hill_top', target);
      }
    }
    if (!this.hill && Math.abs(g) >= HILL.enter) {
      const dir = g > 0 ? 'up' : 'down';
      const said = t - this.lastHillT >= HILL.gapS;
      this.hill = { dir, rise: 0, said };
      if (said) emit(dir === 'up' ? 'hill_up' : 'hill_down', dir === 'up' ? hillPace(paceBand(target, g)) : null);
    }
    return out;
  }

  private paceCues(t: number, d: number, cur: number | null): Cue[] {
    const seg = this.plan.segments[this.seg]!;
    const flat = this.targets[this.seg]!;
    const out: Cue[] = [];
    const sinceStartT = t - this.segStartT, sinceStartD = d - this.segStartD;
    if (cur === null || (sinceStartT < this.o.graceS && sinceStartD < this.o.graceM)) return out;
    if (seg.kind === 'jog') return out; // 회복 조깅은 걷든 뛰든 자유

    const target = this.aim(cur); // 언덕이면 경사를 반영한 목표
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
        out.push(this.cue(type, t, this.warnLine(seg, dir, Math.abs(diff)), { diff: Math.round(diff), target }));
      }
    } else if (!dir && this.warned && held >= 8) {
      this.warned = false;
      const comeback = this.lastWarnDir === 'slow';
      out.push(this.cue('on_pace', t, this.say(comeback ? 'back_from_slow' : 'back'), { comeback: comeback ? 1 : 0 }));
      this.lastWarnDir = null;
    }

    // 힘들어하면 목표를 살짝 늦춘다 (절대 빠르게 올리지 않음: 안전 우선)
    if (this.o.autoAdjust && (seg.kind === 'steady' || seg.kind === 'work') && st.slowT >= 120 && st.adjusted < 2 && dir === 'slow') {
      const add = Math.round(clamp(diff / 2, 4, 12));
      this.targets[this.seg] = flat + add;
      st.adjusted++;
      st.slowT = 0;
      out.push(this.cue('adjusted', t, this.say('adjusted', { after: INFO.target(flat + add) }), { from: flat, to: flat + add }));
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
        const actual = st.t / (st.d / 1000);
        const miss = actual - this.segAim(i, this.targets[i]!, actual);
        if (miss > p.tolerance + 4) {
          this.targets[this.seg] = n.pace + Math.round(clamp(miss / 2, 3, 20));
          return true;
        }
        return false;
      }
      const delta = this.targets[i]! - p.pace;
      if (delta > 0) this.targets[this.seg] = n.pace + Math.round(delta / 2);
      return false;
    }
    return false;
  }

  private correctionCue(c: Correction, seg: PlanSegment, target: number, t: number): Cue {
    const data = { diff: c.deltaS, target, severity: c.severity, kind: c.kind, count: c.count, nextInS: c.nextInS };
    if (c.kind === 'back') {
      const comeback = this.lastWarnDir === 'slow';
      this.lastWarnDir = null;
      return this.cue('on_pace', t, this.say(comeback ? 'back_from_slow' : 'back'), { ...data, comeback: comeback ? 1 : 0 });
    }
    const type: CueType = c.kind === 'closing' ? 'closing' : c.dir === 'fast' ? 'too_fast' : 'too_slow';
    if (c.kind !== 'closing') this.lastWarnDir = c.dir;
    if (c.kind === 'warn' && c.dir === 'slow') this.slowCount++;
    const said = c.kind === 'warn' ? this.warnLine(seg, c.dir, Math.abs(c.deltaS)) : this.say(`${c.dir}_${c.kind === 'repeat' ? c.severity : c.kind}`);
    return this.cue(type, t, said, data);
  }

  /** 대사를 하나 뽑고 앞뒤에 숫자 안내를 붙인다 */
  private say(moment: Moment, info: { before?: Info | null; after?: Info | null } = {}): Said {
    const line = this.lines.pick(moment);
    // 마일이면 '킬로' 대사를 바꿔 읽는다. 녹음에는 '킬로'라고 돼 있어서 기기 음성으로
    const text = this.o.unit === 'mi' ? toMiles(line.text) : line.text;
    const parts: Info[] = [{ text, clips: text === line.text ? [{ id: line.id }] : null }];
    if (info.before) parts.unshift(info.before);
    if (info.after) parts.push(info.after);
    const clips = parts.flatMap((p) => p.clips ?? []);
    return { moment, text: parts.map((p) => p.text).join(' '), clips: parts.every((p) => p.clips) ? clips : undefined };
  }

  private splitLine(split: number): Said {
    const prev = this.splits[this.splits.length - 2];
    const diff = prev === undefined ? 0 : Math.round(split - prev);
    const moment: Moment = prev === undefined ? 'split_first' : Math.abs(diff) <= perUnit(3, this.o.unit) ? 'split_even' : diff < 0 ? 'split_faster' : 'split_slower';
    return this.say(moment, { before: INFO.split(this.splitsDone, split, this.o.unit) });
  }

  private startLine(s: PlanSegment, i: number): Said {
    const edge = s.kind === 'warmup' || s.kind === 'cooldown';
    const moment: Moment = this.plan.mode !== 'chaos' ? `start_${s.kind}`
      : edge ? `chaos_${s.kind as 'warmup' | 'cooldown'}`
      : `gear_${s.gear ?? (s.kind === 'work' ? 'fast' : 'easy')}`;
    // 회복 조깅은 페이스가 자유라 목표를 말하지 않는다
    return this.say(moment, { after: s.kind === 'jog' ? null : INFO.target(this.targets[i]!) });
  }

  /** 벗어났을 때 첫마디. 느릴 때는 숫자를 말하지 않고, 여러 번 느려지면 더 세게가 아니라 더 부드럽게 */
  private warnLine(s: PlanSegment, dir: 'fast' | 'slow', diff: number): Said {
    if (dir === 'slow') return this.say(this.slowCount >= 3 ? 'slow_warn_again' : 'slow_warn');
    const chill = s.kind === 'cooldown' || s.gear === 'crawl' || s.gear === 'easy';
    return this.say(s.kind === 'warmup' ? 'fast_warn_warmup' : chill ? 'fast_warn_easy' : 'fast_warn', { before: INFO.faster(diff, this.o.unit) });
  }

  private hrCues(t: number, hr?: number): Cue[] {
    if (!hr || !this.maxHr) return [];
    const seg = this.plan.segments[this.seg]!;
    const cap = seg.kind === 'warmup' ? 0.75 : seg.kind === 'work' ? 0.95 : seg.kind === 'build' ? 0.82 : 0.85;
    if (hr > cap * this.maxHr) {
      this.hrHighSince ??= t;
      if (t - this.hrHighSince >= 20 && this.ready('hr_high', t)) {
        return [this.cue('hr_high', t, this.say('hr_high'), { hr: Math.round(hr) })];
      }
    } else this.hrHighSince = null;
    return [];
  }

  private ready(type: CueType, t: number): boolean {
    const last = this.lastCue.get(type);
    return last === undefined || t - last >= this.o.cueCooldownS;
  }

  private cue(type: CueType, t: number, said: Said, data: Record<string, number | string> = {}): Cue {
    this.lastCue.set(type, t);
    const { tone, mood } = MOMENTS[said.moment] as MomentInfo;
    // 반대 방향 경고도 같이 쿨다운 (빨라요/느려요 번갈아 말하지 않게)
    if (type === 'too_fast') this.lastCue.set('too_slow', t - this.o.cueCooldownS / 2);
    if (type === 'too_slow') this.lastCue.set('too_fast', t - this.o.cueCooldownS / 2);
    return { type, t, text: said.text, clips: said.clips, speak: true, data, tone, mood: this.o.voice === 'calm' && mood !== 'urgent' ? 'neutral' : mood, interrupt: INTERRUPTS.has(type) };
  }

  /** 이번 구간 시작 3초 뒤부터, 최근 windowS 초 동안의 페이스 (최소 6초·25m) */
  segmentPace(): number | null {
    const s = this.samples;
    const last = s[s.length - 1];
    if (!last) return null;
    const from = Math.max(this.segStartT + 3, this.paceFrom);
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
      if (p.t < this.paceFrom) break;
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
      faster: this.friendCheck('faster', t).reason, slower: this.friendCheck('slower', t).reason,
      attacksLeft: Math.max(0, FRIEND_RULES.attacks - this.friendAttacks),
      mercyLeft: Math.max(0, FRIEND_RULES.mercies - this.friendMercies),
      waitS: Math.max(a.waitS, 0),
      gapS: this.done ? 0 : Math.max(0, Math.ceil(this.lastFriendT + FRIEND_RULES.gapS - t)),
    };
  }

  /**
   * 친구 조종 모드: 친구가 버튼을 누르면 지금 위치에서 바로 기어를 바꾼다.
   * 공격이면 [지금 구간 자르기] → 빠른 기어 → 1분 회복 → 원래 구간 나머지 → 이후 플랜.
   * faster/slower면 지금 기어의 남은 부분만 목표를 10초 옮긴다.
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
    if (move === 'faster' || move === 'slower') {
      const by = this.nudgedBy(move, cur) - (cur.nudgeS ?? 0);
      const p = cur.pace + by;
      // 실시간으로 늦춰 준 목표가 있으면 그것도 같이 옮긴다
      const target = this.targets[i]! + by;
      this.insertNow([{ ...cur, distanceM: Math.round(remain), pace: p, nudgeS: (cur.nudgeS ?? 0) + by, durationS: Math.round((remain / 1000) * p) }], [target], covered, d, t);
      this.lastFriendT = t;
      const said = this.say(`friend_${move}`, { before: INFO.choice(name), after: INFO.target(target, this.o.unit) });
      return { ok: true, text: said.text, cues: [this.cue('friend', t, said, { move, friend: name, index: this.seg, ...gearData(segs[this.seg]!), target })] };
    }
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
    this.insertNow(ins, ins.map((x) => (x.gear === cur.gear && x.label === cur.label ? keepTarget : x.pace)), covered, d, t);
    this.countdownDone = this.seg;
    this.lastFriendT = t;

    const target = this.targets[this.seg]!;
    const said = this.say(`friend_${move}`, { before: INFO.friend(name, move === 'mercy'), after: INFO.target(target, this.o.unit) });
    const cue = this.cue('friend', t, said, { move, friend: name, index: this.seg, ...gearData(segs[this.seg]!), target });
    return { ok: true, text: said.text, cues: [cue] };
  }

  /** 지금 구간을 달린 데까지만 남기고, 새 구간들을 끼워 넣어 바로 그 첫 구간으로 넘어간다 */
  private insertNow(ins: PlanSegment[], targets: number[], covered: number, d: number, t: number) {
    const i = this.seg;
    const segs = this.plan.segments;
    const cur = segs[i]!;
    segs[i] = { ...cur, distanceM: covered, durationS: Math.round((covered / 1000) * cur.pace) };
    segs.splice(i + 1, 0, ...ins);
    this.targets.splice(i + 1, 0, ...targets);
    this.stats.splice(i + 1, 0, ...ins.map(newStat));
    let acc = 0;
    this.bounds = segs.map((x) => (acc += x.distanceM));
    this.plan.totalDistanceM = acc;
    this.plan.estDurationS = Math.round(segs.reduce((x, y) => x + (y.distanceM / 1000) * y.pace, 0));
    this.seg = i + 1;
    this.segStartD = d;
    this.segStartT = t;
    this.offSince = { dir: null, t };
    this.warned = false;
    this.corr.reset();
  }

  /** 빠르게/느리게 한 번 뒤의 총 이동량(초/km). 한도와 막차 기어 페이스에서 멈춘다 */
  private nudgedBy(move: 'faster' | 'slower', seg: PlanSegment): number {
    const now = seg.nudgeS ?? 0;
    if (move === 'slower') return Math.min(FRIEND_RULES.nudgeMaxS, now + FRIEND_RULES.nudgeS);
    const floor = Math.ceil(this.gearPaceTable().tempo - (seg.pace - now));
    return Math.min(now, Math.max(-FRIEND_RULES.nudgeMaxS, floor, now - FRIEND_RULES.nudgeS));
  }

  private friendCheck(move: FriendMove, t: number): { reason: FriendRefusal | null; waitS: number } {
    const no = (reason: FriendRefusal, waitS = 0) => ({ reason, waitS: Math.max(0, Math.ceil(waitS)) });
    if (this.done) return no('finished');
    if (this.plan.mode !== 'chaos') return no('not_chaos');
    const seg = this.plan.segments[this.seg]!;
    if (seg.kind === 'warmup' || t < FRIEND_RULES.minWarmupS) return no('warmup');
    if (seg.kind === 'cooldown') return no('cooldown');
    const nudge = move === 'faster' || move === 'slower';
    const gap = this.lastFriendT + FRIEND_RULES.gapS - t;
    if (gap > 0) return no('too_soon', gap);
    if (nudge) {
      if (seg.gear && GEAR_INFO[seg.gear].hard) return no('hard_now');
      if (move === 'faster' && seg.gear === 'crawl') return no('rest_gear');
      const d = this.samples[this.samples.length - 1]?.d ?? 0;
      if (((this.bounds[this.seg]! - d) / 1000) * this.targets[this.seg]! < FRIEND_RULES.nudgeMinLeftS) return no('gear_soon');
      // 몇 초만 움직이는 건 들어도 차이를 못 느낀다
      if (Math.abs(this.nudgedBy(move, seg) - (seg.nudgeS ?? 0)) < FRIEND_RULES.nudgeS / 2) return no('nudge_max');
      if (move === 'slower') return { reason: null, waitS: 0 };
      if (this.hrHighSince !== null) return no('hr_high');
      return this.recoveryCheck(t);
    }
    const used = move === 'mercy' ? this.friendMercies >= FRIEND_RULES.mercies : this.friendAttacks >= FRIEND_RULES.attacks;
    if (used) return no('limit');
    if (move === 'mercy') return { reason: null, waitS: 0 };
    if (this.hrHighSince !== null) return no('hr_high');
    if (seg.gear && GEAR_INFO[seg.gear].hard) return no('hard_now');
    const rec = this.recoveryCheck(t);
    if (rec.reason) return rec;
    const dur = (s: PlanSegment) => s.durationS ?? (s.distanceM / 1000) * s.pace;
    const total = this.plan.segments.reduce((x, s) => x + dur(s), 0);
    const hard = this.plan.segments.reduce((x, s) => x + (s.gear && GEAR_INFO[s.gear].hard ? dur(s) : 0), 0);
    const add = move === 'boar' ? FRIEND_RULES.attackS.sprint : FRIEND_RULES.attackS.fast;
    if ((hard + add) / (total + add + FRIEND_RULES.recoveryS) > FRIEND_RULES.hardShareMax) return no('hard_cap');
    return { reason: null, waitS: 0 };
  }

  /** 빠른 기어 직후에는 숨 고를 시간을 준다 */
  private recoveryCheck(t: number): { reason: FriendRefusal | null; waitS: number } {
    const h = this.lastHardEnd;
    if (!h) return { reason: null, waitS: 0 };
    const need = h.gear === 'sprint' ? Math.max(60, h.dur * 2) : Math.max(45, h.dur);
    return h.t + need > t ? { reason: 'recovering', waitS: Math.ceil(h.t + need - t) } : { reason: null, waitS: 0 };
  }

  /** 기어별 페이스: 이 플랜에 이미 있는 값을 우선 (오늘 날씨 반영), 없으면 체력 존에서 */
  private gearPaceTable(): Record<Gear, number> {
    const out = gearPaces(this.plan.fitness);
    for (const s of this.plan.segments) {
      if (s.gear && s.kind !== 'warmup' && s.kind !== 'cooldown') out[s.gear] = s.pace - (s.nudgeS ?? 0);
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
      grade: this.grade,
      paceBand: paceBand(this.targets[i]!, this.grade),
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
      const aim = this.segAim(i, s.pace, actual);
      const r: SegmentReport = {
        kind: s.kind, label: s.label, targetPace: s.pace, actualPace: Math.round(actual),
        deltaS: Math.round(actual - aim), inRange: st.t ? Math.round((st.inRangeT / st.t) * 100) / 100 : 0,
        ...(Math.abs(aim - s.pace) > 3 ? { hillTargetPace: Math.round(aim) } : {}),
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
    if (warm && warm.deltaS < -15) highlights.push(`워밍업을 목표보다 ${Math.round(perUnit(-warm.deltaS, this.o.unit))}초 빠르게 달렸어요. 다음엔 처음을 더 천천히!`);
    const works = segs.filter((s) => s.kind === 'work');
    if (works.length >= 3 && this.plan.mode !== 'chaos') {
      // 언덕에서 뛴 구간은 경사만큼 빼고 견준다
      const paces = works.map((w) => w.actualPace - ((w.hillTargetPace ?? w.targetPace) - w.targetPace));
      const spread = Math.round(perUnit(Math.max(...paces) - Math.min(...paces), this.o.unit));
      highlights.push(spread <= perUnit(8, this.o.unit) ? `빠른 구간 ${works.length}개를 ${spread}초 차이로 고르게 달렸어요.` : `빠른 구간끼리 ${spread}초 차이가 났어요. 첫 구간을 아끼면 더 고르게 갈 수 있어요.`);
    }
    if (this.splits.length >= 3) {
      const h = Math.floor(this.splits.length / 2);
      const a = avg(this.splits.slice(0, h)), b = avg(this.splits.slice(h));
      if (b < a - perUnit(3, this.o.unit)) highlights.push('후반이 더 빨랐어요 (네거티브 스플릿). 아주 좋아요.');
      if (b > a + perUnit(20, this.o.unit)) highlights.push('후반에 많이 느려졌어요. 초반을 조금 아껴봐요.');
    }
    if (this.plan.mode === 'chaos') {
      const gears = rows.filter((x) => x.seg.gear && x.seg.kind !== 'warmup' && x.seg.kind !== 'cooldown');
      const nailed = gears.filter((x) => x.r.inRange >= 0.5 || Math.abs(x.r.deltaS) <= x.seg.tolerance).length;
      if (gears.length) highlights.unshift(`기어 체인지 ${gears.length}번 중 ${nailed}번 성공. ${nailed / gears.length >= 0.75 ? 'W 확정 🏆' : nailed / gears.length >= 0.45 ? '반타작 ⚖️' : '오늘은 기어가 이겼네. 다음에 복수하자 🔥'}`);
      const sprints = gears.filter((x) => x.seg.gear === 'sprint' || x.seg.gear === 'fast');
      if (sprints.length) {
        const best = Math.min(...sprints.map((x) => x.r.actualPace));
        highlights.push(`오늘 최고 속도 구간 ${formatPace(best, this.o.unit)}/${this.o.unit}.`);
      }
    }
    return {
      segments: segs,
      compliance: Math.round(compliance * 100),
      score: this.score(),
      estimatedEffort: this.estimateEffort(),
      highlights,
    };
  }

  /** 지금까지의 페이스 점수. 채점할 만큼 안 뛰었으면 null */
  score(): PaceScore | null {
    const d = this.samples[this.samples.length - 1]?.d ?? 0;
    return this.scorer.result(this.done ? 1 : d / this.plan.totalDistanceM);
  }

  private estimateEffort(): Effort {
    const last = this.samples[this.samples.length - 1];
    if (!last || last.d < 500) return 2;
    const vdot = this.plan.fitness.vdot;
    // 본 구간 기준 강도
    let t = 0, d = 0;
    this.plan.segments.forEach((s, i) => { if (s.kind !== 'warmup' && s.kind !== 'cooldown') { t += this.stats[i]!.t; d += this.stats[i]!.flatD; } });
    if (d < 300) { t = last.t; d = last.d; }
    const intensity = intensityOfPace(vdot, t / (d / 1000));
    let e = intensity < 0.64 ? 1 : intensity < 0.7 ? 2 : intensity < 0.78 ? 3 : intensity < 0.87 ? 4 : 5;
    const hasWork = this.plan.segments.some((s) => s.kind === 'work');
    if (hasWork) e = Math.max(e, 3);
    const totalMin = last.t / 60;
    if (totalMin > 75) e += 1;
    if (this.splits.length >= 3) {
      const h = Math.floor(this.splits.length / 2);
      if (avg(this.splits.slice(h)) > avg(this.splits.slice(0, h)) + perUnit(20, this.o.unit)) e += 1; // 후반에 무너짐
    }
    return clamp(e, 1, 5) as Effort;
  }

  /** 저장용 기록으로 변환 */
  toRunRecord(meta: { id: string; startedAt: number; effort?: Effort; temperatureC?: number; elevationGainM?: number; elevationLossM?: number }): RunRecord {
    const last = this.samples[this.samples.length - 1] ?? { t: 0, d: 0 };
    const segments: SegmentResult[] = this.plan.segments.map((s, i) => {
      const st = this.stats[i]!;
      return { kind: s.kind, distanceM: Math.round(st.d), durationS: Math.round(st.t), targetPace: st.d > 0 ? Math.round(this.segAim(i, s.pace, st.t / (st.d / 1000))) : s.pace, ...(Math.abs(st.flatD - st.d) > st.d * 0.01 ? { flatDistanceM: Math.round(st.flatD) } : {}), avgHr: st.hrT ? Math.round(st.hrSum / st.hrT) : undefined };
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
      ...(this.o.unit === 'mi' ? { splitUnit: 'mi' as const } : {}),
      avgHr: hrs.length ? Math.round(avg(hrs)) : undefined,
      maxHr: hrs.length ? Math.max(...hrs) : undefined,
      temperatureC: meta.temperatureC,
      elevationGainM: meta.elevationGainM,
      elevationLossM: meta.elevationLossM,
      paceScore: this.score()?.total,
    };
  }
}

/** 화면과 음성에 쓰는 오르막 목표. 경사가 조금씩 바뀔 때 숫자가 깜빡이지 않게 5초 단위 */
export const hillPace = (b: PaceBand): number => Math.round(b.slow / 5) * 5;

/** 하던 말을 끊고 바로 말해야 하는 큐 */
const INTERRUPTS = new Set<CueType>(['too_fast', 'too_slow', 'closing', 'hr_high', 'segment_start', 'countdown', 'finish', 'friend']);

const gearData = (s: PlanSegment): Record<string, string | number> =>
  s.gear ? { gear: s.gear, gearName: GEAR_INFO[s.gear].name, emoji: GEAR_INFO[s.gear].emoji, pace: s.pace } : { pace: s.pace };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
