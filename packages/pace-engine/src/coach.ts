import { tr } from './lang';
import { GEAR_INFO, makeRng } from './chaos';
import { PaceCorrector, type Correction, type CorrectorOptions } from './corrector';
import { estimateMaxHr } from './fitness';
import { activePacks, helloMoment, LinePicker, MOMENTS, type LinePack, type Moment, type MomentInfo, type VoiceClip, isExVoice } from './lines';
import { bandTarget, GradeMeter, paceBand, paceFactor, type PaceBand } from './grade';
import { FRIEND_PACES, friendPace, segmentTitle } from './friend-pace';
import { INFO, type Info } from './lines/info';
import { PACE_RULES, PaceMeter, SteadyPace } from './pace-meter';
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

/** 룰렛 워밍업에서 느리다고 말하는 최소 간격(초) */
const LAZY_GAP_S = 30;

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
/** 초/km. 이보다 느린 평균은 거리가 제대로 안 잡힌 것이라 읽어 주지 않는다 */
const MAX_AVG_PACE = 1800;

/**
 * 링크로 들어온 사람이 페이스를 바꿀 때의 안전 규칙. 누가 눌러도 이 규칙이 먼저다.
 * - 무엇을 누르든 30초 뒤에 원래 하던 구간으로 돌아온다
 * - 누가 한 번 바꾸면 60초 동안 아무도 못 바꾼다 (제한시간은 모두가 같이 쓴다)
 * - 워밍업(최소 3분)·쿨다운 중엔 못 건드림
 * - 지금보다 빨라지는 페이스는 심박이 높거나 빠른 구간 직후 회복 중이면 무시
 * - 빡센 페이스(3·4·5분)는 러닝당 8번까지, 이미 빠른 기어면 무시하고,
 *   빠른 시간이 전체 계획의 40%를 넘게 만들면 무시. 끝나면 반드시 1분 회복이 붙는다
 */
export const FRIEND_RULES = {
  holdS: 30,
  attacks: 8,
  gapS: 60,
  minWarmupS: 180,
  hardShareMax: 0.4,
  recoveryS: 60,
  /** 원래 구간이 이만큼도 안 남았으면 돌아가지 않고 다음 구간으로 간다 */
  minRestS: 10,
  minRestM: 50,
} as const;

/** 친구 이름 정리: 공백·특수기호 정리, 최대 8글자. 비면 '익명의 친구' */
export function cleanFriendName(raw: string | undefined | null): string {
  const s = Array.from(String(raw ?? '').replace(/[\u0000-\u001f{}<>\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8).join('').trim();
  return s || tr('익명의 친구', "Some stranger");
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
  /** 페이스를 평균하는 동안 지나온 경사 (페이스 1에 대한 범위) */
  private slopes: Array<PaceBand & { t: number }> = [];
  private hill: { dir: 'up' | 'down'; rise: number; said: boolean } | null = null;
  private lastHillT = -Infinity;
  private scorer = new PaceScorer();
  /** 거리가 마지막으로 늘어난 시각 (GPS가 끊겼다 돌아온 것과 튄 것을 가르는 데 쓴다) */
  private movedT = 0;
  /** 러닝 내내 이어서 재는 페이스 (화면용) */
  private live = new PaceMeter();
  private shown: SteadyPace;
  private shownPace: number | null = null;
  /** 이 시각 전에는 페이스에 앞 구간이 섞여 있을 수 있어서 코치가 판단하지 않는다 */
  private segFrom = 0;
  private friendAttacks = 0;
  private lastFriendT = -Infinity;
  private lastLazyT = -Infinity;
  /** 마지막 빠른 구간이 끝난 시각과 그 뒤 쉬어야 하는 시간 (친구 공격 전 회복 확인용) */
  private lastHardEnd: { t: number; restS: number } | null = null;

  constructor(plan: Plan, opts: CoachOptions = {}) {
    // 친구 조종 모드가 구간을 끼워 넣으므로 구간 배열은 복사해서 쓴다
    this.plan = { ...plan, segments: [...plan.segments] };
    const chaos = plan.mode === 'chaos';
    const feedback: FeedbackMode = opts.feedback ?? 'adaptive';
    // adaptive: 벗어나면 바로바로 교정
    // 미친 페이스는 구간이 짧아서(전력질주 10~30초) 더 빠르게
    const base = feedback === 'classic'
      ? { cueCooldownS: 45, graceS: 45, graceM: 150, sustainS: 15 }
      : chaos
        ? { cueCooldownS: 20, graceS: 8, graceM: 30, sustainS: 3 }
        : { cueCooldownS: 30, graceS: 10, graceM: 40, sustainS: 5 };
    this.o = {
      ...base, voice: plan.voice ?? (chaos ? 'roast' : 'calm'), countdownS: (chaos && !plan.surprise) || plan.custom ? 10 : 0, feedback, corrector: {},
      unit: opts.profile?.unit ?? 'km', autoAdjust: true, hills: true, seed: plan.seed ?? 1, startHour: -1, packs: opts.packs ?? activePacks(new Date()), ...opts,
    };
    this.shown = new SteadyPace(this.o.unit);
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
    // 전 애인은 인사하지 않는다. 첫마디가 곧 비웃음
    if (this.o.startHour >= 0 && !isExVoice(this.o.voice)) {
      const hi = this.say(helloMoment(this.o.startHour));
      said = { ...said, text: `${hi.text} ${said.text}`, clips: hi.clips && said.clips && [...hi.clips, ...said.clips] };
    }
    return [this.cue('segment_start', 0, said, { index: 0, ...gearData(s) })];
  }

  push(raw: Sample): Cue[] {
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
    this.live.push(sample.t, sample.d);
    this.shownPace = this.shown.update(this.live.pace());
    if (this.samples.length > 2000) this.samples.splice(0, 1000);
    // 플랜이 끝난 뒤에 더 뛰어도 거리와 시간은 기록에 남긴다. 말과 채점은 없다
    if (this.done) { this.passSplits(sample.d); return []; }

    const cues: Cue[] = [];
    const dt = prev ? sample.t - prev.t : 0;
    const t = sample.t, d = sample.d;

    // 현재 구간 통계
    const st = this.stats[this.seg]!;
    const dd = prev ? sample.d - prev.d : 0;
    if (this.o.hills) this.meter.push(d, sample.alt, sample.altSource);
    const unit = paceBand(1, this.grade);
    this.slopes = [...this.slopes.filter((s) => t - s.t < PACE_RULES.slopeS), { ...unit, t }];
    st.t += dt; st.d += dd;
    st.fastK += dd * unit.fast; st.slowK += dd * unit.slow; st.flatD += dd * paceFactor(this.grade);
    if (sample.hr) { st.hrSum += sample.hr * dt; st.hrT += dt; }

    const cur = this.currentPace();
    const seg = this.plan.segments[this.seg]!;
    if (cur !== null && Math.abs(cur - this.aim(cur)) <= seg.tolerance) st.inRangeT += dt;
    this.scorer.push({
      t, d, seg: this.seg, pace: this.targets[this.seg]!, band: this.okBand(), tolerance: seg.tolerance, free: seg.kind === 'jog' || freeFast(seg) || !!seg.anyPace,
      lax: seg.kind === 'warmup' || seg.kind === 'cooldown' || freeSlow(seg),
      friend: !!seg.move,
    });

    // km(마일) 스플릿
    this.passSplits(d, (split) => cues.push(this.cue('split', t, this.splitLine(split), { km: this.splitsDone, split: Math.round(split) })));
    if (!this.halfwayDone && this.plan.mode !== 'free' && this.progress(t, d) >= 0.5 && this.plan.totalDistanceM >= 3000) {
      this.halfwayDone = true;
      cues.push(this.cue('halfway', t, this.say('halfway')));
    }

    // 구간 전환
    while (this.seg < this.plan.segments.length && d >= this.segEnd(t, d)) {
      const ended = this.plan.segments[this.seg]!;
      if (isHardSeg(ended)) this.lastHardEnd = { t, restS: restAfter(ended, this.stats[this.seg]!.t) };
      this.seg++;
      this.segStartD = this.bounds[this.seg - 1]!;
      this.segStartT = this.timed(ended) ? this.segStartT + ended.durationS! : this.interpTime(this.segStartD);
      this.offSince = { dir: null, t };
      this.warned = false;
      this.hrHighSince = null;
      this.corr.reset();
      this.newSegPace();
      if (this.seg >= this.plan.segments.length) {
        this.done = true;
        // 러닝머신처럼 GPS 거리가 거의 없으면 평균 페이스가 뜻이 없다 (0으로 나누기도 막는다)
        const avg = d > 0 && t / (d / 1000) <= MAX_AVG_PACE ? t / (d / 1000) : null;
        const c = this.report().compliance;
        const said = this.say(c >= 75 ? 'finish_good' : c >= 45 ? 'finish_mid' : 'finish_hard', { before: avg === null ? null : INFO.finish(avg, this.o.unit) });
        cues.push(this.cue('finish', t, said, avg === null ? {} : { avg: Math.round(avg) }));
        return cues;
      }
      const n = this.plan.segments[this.seg]!;
      this.maybeCarryAdjust();
      cues.push(this.cue('segment_start', t, this.startLine(n, this.seg), { index: this.seg, ...gearData(n), target: this.targets[this.seg]! }));
    }
    if (this.done) return cues;

    // 다음 구간 미리 알림 (미친 페이스: "10초 뒤 기어 체인지")
    const next = this.plan.segments[this.seg + 1];
    const segDur = this.plan.segments[this.seg]!.durationS ?? Infinity;
    if (this.o.countdownS > 0 && next && next.kind !== 'cooldown' && this.countdownDone < this.seg && segDur >= this.o.countdownS + 20) {
      const speed = 1000 / (cur ?? this.targets[this.seg]!); // m/s
      const left = this.timed(this.plan.segments[this.seg]!) ? segDur - (t - this.segStartT) : (this.bounds[this.seg]! - d) / speed;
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

  /** 새로 지난 km(마일)마다 걸린 시간을 남긴다 */
  private passSplits(d: number, each?: (split: number) => void): void {
    const step = unitM(this.o.unit);
    while (d >= (this.splitsDone + 1) * step) {
      this.splitsDone++;
      const split = this.interpTime(this.splitsDone * step) - this.lastSplitT;
      this.lastSplitT += split;
      this.splits.push(Math.round(split));
      each?.(split);
    }
  }

  /** 지금 경사 (비율). 평지거나 고도를 모르면 0 */
  private get grade(): number { return this.o.hills ? this.meter.grade : 0; }

  /**
   * 지금 구간에서 cur와 견줄 목표. 평지면 목표 그대로.
   * cur는 지난 몇 초의 평균이라, 그동안 지나온 경사 중 어느 것에라도 맞으면 봐준다 (언덕을 막 넘었을 때 느리다고 하지 않게)
   */
  private aim(cur: number): number {
    const target = this.targets[this.seg]!, now = this.okBand();
    return bandTarget(cur, {
      fast: Math.min(now.fast, ...this.slopes.map((s) => s.fast * target)),
      slow: Math.max(now.slow, ...this.slopes.map((s) => s.slow * target)),
    });
  }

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
    this.slopes = [];
    this.hill = null;
    this.movedT = this.lastT();
    // 멈춰 서 있던 몇 초 때문에 다시 뛰자마자 느리다고 하지 않게
    this.live.reset();
    this.shown.reset();
    this.shownPace = null;
    this.corr.reset();
    this.offSince = { dir: null, t: this.lastT() };
    this.scorer.resume(this.lastT());
  }

  /** 언덕이 시작되거나 오르막이 끝나면 한 번씩만 말한다 */
  private hillCues(t: number, dd: number): Cue[] {
    const g = this.grade;
    const target = this.targets[this.seg]!;
    const cur = this.plan.segments[this.seg]!;
    const jog = cur.kind === 'jog' || cur.anyPace; // 회복 조깅은 페이스가 자유
    const out: Cue[] = [];
    const emit = (moment: 'hill_up' | 'hill_top' | 'hill_down', to: number | null) => {
      this.lastHillT = t;
      out.push(this.cue('hill', t, this.say(moment, { after: to === null || jog ? null : INFO.target(to, this.o.unit) }), { kind: moment, gradePct: Math.round(g * 100) }));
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
    if (seg.kind === 'jog' || seg.anyPace) return out; // 회복 조깅은 걷든 뛰든 자유

    const target = this.aim(cur); // 언덕이면 경사를 반영한 목표
    const diff = cur - target; // +면 느림
    let dir: 'fast' | 'slow' | null = diff < -seg.tolerance ? 'fast' : diff > seg.tolerance ? 'slow' : null;
    if (dir === 'slow' && (freeSlow(seg) || freeFast(seg))) dir = null; // 쉬는 기어와 전력 기어는 느려도 OK
    if (dir !== this.offSince.dir) this.offSince = { dir, t };
    const held = t - this.offSince.t;
    const st = this.stats[this.seg]!;
    if (dir === 'slow') st.slowT += this.samples.length > 1 ? t - this.samples[this.samples.length - 2]!.t : 0;

    if (this.o.feedback === 'adaptive') {
      // 워밍업·쿨다운·쉬는 기어는 느린 건 괜찮다
      const chill = seg.kind === 'warmup' || seg.kind === 'cooldown' || freeSlow(seg) || freeFast(seg);
      // 룰렛 워밍업은 5분이나 돼서, 많이 느리면 가끔은 말을 건다
      const lazy = this.plan.mode === 'chaos' && seg.kind === 'warmup';
      const c = this.corr.update(t, cur, target, seg.tolerance, { slow: !chill || lazy, soon: this.live.ahead(PACE_RULES.aheadS), doubt: Math.min(this.live.doubt() * PACE_RULES.sure, seg.tolerance * PACE_RULES.maxDoubt) });
      const wait = lazy && c && c.dir === 'slow' && c.kind !== 'back' && t - this.lastLazyT < LAZY_GAP_S;
      if (lazy && c?.dir === 'slow' && !wait) this.lastLazyT = t;
      if (c && !wait) out.push(this.correctionCue(c, seg, target, t));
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
    // 룰렛은 누구에게나 같은 페이스고, 그냥 뛰기는 직접 정한 페이스라 안 건드린다
    if (this.o.autoAdjust && !this.plan.mode && !this.plan.custom && (seg.kind === 'steady' || seg.kind === 'work') && st.slowT >= 120 && st.adjusted < 2 && dir === 'slow') {
      const add = Math.round(clamp(diff / 2, 4, 12));
      this.targets[this.seg] = flat + add;
      st.adjusted++;
      st.slowT = 0;
      out.push(this.cue('adjusted', t, this.say('adjusted', { after: INFO.target(flat + add, this.o.unit) }), { from: flat, to: flat + add }));
    }
    return out;
  }

  /** 앞 빠른 구간에서 목표를 늦췄으면 다음 빠른 구간도 절반만큼 늦춘다. 룰렛은 누구에게나 같은 페이스라 안 늦춘다 */
  private maybeCarryAdjust(): void {
    const n = this.plan.segments[this.seg]!;
    if (n.kind !== 'work' || this.plan.mode === 'chaos') return;
    for (let i = this.seg - 1; i >= 0; i--) {
      const p = this.plan.segments[i]!;
      if (p.kind !== 'work') continue;
      const delta = this.targets[i]! - p.pace;
      if (delta > 0) this.targets[this.seg] = n.pace + Math.round(delta / 2);
      return;
    }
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
    const ex = isExVoice(this.o.voice);
    const seg = this.plan.segments[this.seg];
    const line = this.lines.pick(moment, ex ? {
      stage: Math.min(2, Math.floor(this.progress(this.lastT(), this.samples[this.samples.length - 1]?.d ?? 0) * 3)),
      gear: this.plan.mode === 'chaos' && seg && seg.kind !== 'warmup' && seg.kind !== 'cooldown' ? seg.gear : undefined,
    } : {});
    // 마일이면 '킬로' 대사를 바꿔 읽는다. 녹음에는 '킬로'라고 돼 있어서 기기 음성으로
    const text = this.o.unit === 'mi' ? toMiles(line.text) : line.text;
    const parts: Info[] = [{ text, clips: text === line.text ? [{ id: line.id }] : null }];
    if (info.before) parts.unshift(info.before);
    if (info.after) parts.push(info.after);
    const said = { moment, text: parts.map((p) => p.text).join(' ') };
    // 조각 하나가 없어도(친구 이름, 마일) 그 조각만 기기 음성으로 읽는다
    return { ...said, clips: parts.flatMap<VoiceClip>((p) => p.clips ?? [{ tts: p.text }]) };
  }

  private splitLine(split: number): Said {
    const prev = this.splits[this.splits.length - 2];
    const diff = prev === undefined ? 0 : Math.round(split - prev);
    const moment: Moment = prev === undefined ? 'split_first' : Math.abs(diff) <= perUnit(3, this.o.unit) ? 'split_even' : diff < 0 ? 'split_faster' : 'split_slower';
    return this.say(moment, { before: INFO.split(this.splitsDone, split, this.o.unit) });
  }

  private startLine(s: PlanSegment, i: number): Said {
    const edge = s.kind === 'warmup' || s.kind === 'cooldown';
    const moment: Moment = this.plan.mode === 'free' && i === 0 ? 'start_free'
      // 거리로 뛰는 플랜에도 링크로 바꾼 뒤 숨 고르는 구간에는 기어가 붙는다
      : this.plan.mode !== 'chaos' ? (s.gear ? `gear_${s.gear}` : `start_${s.kind}`)
      : edge ? `chaos_${s.kind as 'warmup' | 'cooldown'}`
      : `gear_${s.gear ?? (s.kind === 'work' ? 'fast' : 'easy')}`;
    // 회복 조깅은 페이스가 자유라 목표를 말하지 않는다
    return this.say(moment, { before: s.kind === 'jog' && s.durationS ? INFO.rest(Math.round(s.durationS)) : null, after: s.kind === 'jog' || s.anyPace ? null : INFO.target(this.targets[i]!, this.o.unit) });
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

  /** 구간이 바뀌면 곧 속도가 바뀔 테니 빨리 따라갈 준비를 하고, 바뀌는 몇 초는 판단하지 않는다 */
  private newSegPace(): void {
    this.live.expectChange();
    this.segFrom = this.segStartT + PACE_RULES.switchS;
  }

  /** 이번 구간의 페이스. 아직 모르거나 서 있으면 null */
  segmentPace(): number | null { return this.lastT() < this.segFrom ? null : this.live.pace(); }

  /** 지금 페이스 */
  currentPace(): number | null { return this.live.pace(); }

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
    const checks = FRIEND_PACES.map((p) => [p.move, this.friendCheck(p.move, t)] as const);
    return {
      no: Object.fromEntries(checks.map(([m, c]) => [m, c.reason])) as FriendStatus['no'],
      attacksLeft: Math.max(0, FRIEND_RULES.attacks - this.friendAttacks),
      waitS: Math.max(...checks.map(([, c]) => c.waitS)),
      gapS: this.done ? 0 : Math.max(0, Math.ceil(this.lastFriendT + FRIEND_RULES.gapS - t)),
    };
  }

  /**
   * 링크로 들어온 사람이 페이스를 고르면 지금 위치에서 바로 30초 동안 그 페이스가 된다.
   * [지금 구간 자르기] → 고른 페이스 30초 → (빡센 페이스였으면 1분 회복) → 원래 구간 나머지 → 이후 플랜.
   * 시간으로 끝나는 구간은 남은 시간만큼, 거리로 끝나는 구간은 남은 거리만큼 이어서 뛴다 (정해 둔 거리가 늘지 않게).
   * 안전 규칙에 걸리면 아무것도 안 바꾸고 이유를 돌려준다.
   */
  friend(move: FriendMove, rawName: string, t = this.lastT()): FriendResult {
    const chk = this.friendCheck(move, t);
    if (chk.reason) return { ok: false, reason: chk.reason, text: R.fill(R.FRIEND_REFUSAL[chk.reason], { s: chk.waitS }), cues: [] };
    const name = cleanFriendName(rawName);
    const pick = friendPace(move)!;
    const cur = this.plan.segments[this.seg]!;
    const was = this.targets[this.seg]!;
    // 페이스를 안 정했으면 지금 뛰는 속도와 견준다
    const now = cur.anyPace ? this.currentPace() ?? was : was;
    const d = this.samples[this.samples.length - 1]?.d ?? 0;
    const mk = (gear: Gear, sec: number): PlanSegment => {
      const { pace, tolerance, emoji, name: gearName, hard } = GEAR_INFO[gear];
      return { kind: hard ? 'work' : 'steady', gear, label: `${emoji} ${gearName}`, pace, tolerance, distanceM: Math.round((sec / pace) * 1000), durationS: sec };
    };

    const { hard } = GEAR_INFO[pick.gear];
    const held: PlanSegment = { ...mk(pick.gear, FRIEND_RULES.holdS), move };
    const ins = [held];
    if (hard) {
      ins.push(mk('crawl', FRIEND_RULES.recoveryS));
      this.friendAttacks++;
    } else if (isHardSeg(cur)) this.lastHardEnd = { t, restS: restAfter(cur, t - this.segStartT) };
    if (cur.durationS !== undefined) {
      // 안 빡센 페이스는 횟수 제한이 없으니, 원래 구간에서 그만큼 빼서 러닝이 늘어나지 않게 한다
      const remainS = cur.durationS - (t - this.segStartT) - (hard ? 0 : FRIEND_RULES.holdS);
      if (remainS >= FRIEND_RULES.minRestS) ins.push({ ...cur, distanceM: Math.round((remainS / cur.pace) * 1000), durationS: remainS });
    } else {
      const remainM = Math.round(this.bounds[this.seg]! - d - ins.reduce((a, s) => a + s.distanceM, 0));
      if (remainM >= FRIEND_RULES.minRestM) ins.push({ ...cur, distanceM: remainM });
    }
    this.insertNow(ins, d, t);
    // 힘들어해서 늦춰 둔 목표가 있었으면 돌아와서도 그대로
    if (!ins[ins.length - 1]!.gear || ins[ins.length - 1]!.gear === cur.gear) this.targets[this.seg + ins.length - 1] = was;
    this.countdownDone = this.seg;
    this.lastFriendT = t;

    const kind = pick.pace < now - 5 ? '공격' : pick.pace > now + 5 ? '선물' : '선택';
    const said = this.say(`friend_${move}`, { before: INFO.friend(name, kind), after: INFO.target(pick.pace, this.o.unit) });
    const cue = this.cue('friend', t, said, { move, friend: name, index: this.seg, ...gearData(held), target: pick.pace });
    return { ok: true, text: said.text, cues: [cue] };
  }

  /** 지금 구간을 달린 데까지만 남기고, 새 구간들을 끼워 넣어 바로 그 첫 구간으로 넘어간다 */
  private insertNow(ins: PlanSegment[], d: number, t: number) {
    const i = this.seg;
    const segs = this.plan.segments;
    segs[i] = { ...segs[i]!, distanceM: Math.max(0, d - this.segStartD), ...(segs[i]!.durationS === undefined ? {} : { durationS: t - this.segStartT }) };
    segs.splice(i + 1, 0, ...ins);
    this.targets.splice(i + 1, 0, ...ins.map((s) => s.pace));
    this.stats.splice(i + 1, 0, ...ins.map(newStat));
    let acc = 0;
    this.bounds = segs.map((x) => (acc += x.distanceM));
    this.plan.totalDistanceM = acc;
    this.plan.estDurationS = Math.round(segs.reduce((x, y) => x + segS(y), 0));
    this.seg = i + 1;
    this.segStartD = d;
    this.segStartT = t;
    this.offSince = { dir: null, t };
    this.warned = false;
    this.corr.reset();
    this.newSegPace();
  }

  /** 거리가 아니라 시간으로 끝나는 구간. 목표를 못 따라가는 사람도 같은 시간만 뛰게 */
  private timed(s: PlanSegment): boolean { return s.durationS !== undefined; }

  /** 지금 구간이 끝나는 거리. 시간으로 끝나는 구간이면 실제 속도에 맞게 옮긴다 */
  private segEnd(t: number, d: number): number {
    const seg = this.plan.segments[this.seg]!;
    const end = this.bounds[this.seg]!;
    if (!this.timed(seg)) return end;
    const left = seg.durationS! - (t - this.segStartT);
    const to = left <= 0 ? Math.max(this.segStartD, this.distAt(t + left)) : d >= end ? d + (left / seg.pace) * 1000 : end;
    if (to !== end) {
      this.plan.segments[this.seg] = { ...seg, distanceM: to - this.segStartD };
      this.bounds = this.bounds.map((b, i) => (i < this.seg ? b : b + to - end));
      this.plan.totalDistanceM += to - end;
    }
    return to;
  }

  /** 시각 t에 있던 거리 (마지막 두 샘플 사이) */
  private distAt(t: number): number {
    const b = this.samples[this.samples.length - 1]!, a = this.samples[this.samples.length - 2] ?? b;
    return b.t === a.t ? b.d : a.d + clamp((t - a.t) / (b.t - a.t), 0, 1) * (b.d - a.d);
  }

  /** 플랜을 얼마나 채웠는지 (0~1). 룰렛은 시간으로 */
  private progress(t: number, d: number): number {
    return clamp(this.plan.mode === 'chaos' ? t / this.plan.estDurationS : d / this.plan.totalDistanceM, 0, 1);
  }

  private friendCheck(move: FriendMove, t: number): { reason: FriendRefusal | null; waitS: number } {
    const no = (reason: FriendRefusal, waitS = 0) => ({ reason, waitS: Math.max(0, Math.ceil(waitS)) });
    const ok = { reason: null, waitS: 0 };
    if (this.done) return no('finished');
    const pick = friendPace(move);
    // 예전 앱이 남긴 기록에는 지금 없는 버튼이 있을 수 있다
    if (!pick) return no('unknown');
    const seg = this.plan.segments[this.seg]!;
    if (seg.kind === 'warmup' || t < FRIEND_RULES.minWarmupS) return no('warmup');
    if (seg.kind === 'cooldown') return no('cooldown');
    const gap = this.lastFriendT + FRIEND_RULES.gapS - t;
    if (gap > 0) return no('too_soon', gap);
    const { hard } = GEAR_INFO[pick.gear];
    if (hard && this.friendAttacks >= FRIEND_RULES.attacks) return no('limit');
    if (hard || seg.anyPace || pick.pace < this.targets[this.seg]!) {
      if (this.hrHighSince !== null) return no('hr_high');
      if (hard && isHardSeg(seg)) return no('hard_now');
      const rec = this.recoveryCheck(t);
      if (rec.reason) return rec;
    }
    if (!hard) return ok;
    const total = this.plan.segments.reduce((x, s) => x + segS(s), 0);
    const hardS = this.plan.segments.reduce((x, s) => x + (isHardSeg(s) ? segS(s) : 0), 0);
    if ((hardS + FRIEND_RULES.holdS) / (total + FRIEND_RULES.holdS + FRIEND_RULES.recoveryS) > FRIEND_RULES.hardShareMax) return no('hard_cap');
    return ok;
  }

  /** 빠른 구간 직후에는 숨 고를 시간을 준다 */
  private recoveryCheck(t: number): { reason: FriendRefusal | null; waitS: number } {
    const h = this.lastHardEnd;
    if (!h) return { reason: null, waitS: 0 };
    return h.t + h.restS > t ? { reason: 'recovering', waitS: Math.ceil(h.t + h.restS - t) } : { reason: null, waitS: 0 };
  }

  /** 목표에서 벗어났지만 지금처럼 가면 곧 맞는지. 화면에서 다그치지 않는 데 쓴다 */
  private closing(): boolean {
    const cur = this.segmentPace(), soon = this.live.ahead(PACE_RULES.aheadS);
    const seg = this.plan.segments[this.seg];
    if (cur === null || soon === null || !seg || seg.anyPace) return false;
    const off = (p: number) => Math.abs(p - this.aim(p));
    return off(cur) > seg.tolerance && off(soon) <= seg.tolerance;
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
      currentPace: this.shownPace,
      closing: this.closing(),
      avgPace: last.d > 50 ? last.t / (last.d / 1000) : null,
      distanceM: last.d,
      elapsedS: last.t,
      segmentProgress: clamp(this.timed(seg) ? (last.t - this.segStartT) / seg.durationS! : (last.d - this.segStartD) / seg.distanceM, 0, 1),
      totalProgress: this.progress(last.t, last.d),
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
        ...(s.anyPace ? { anyPace: true } : {}),
        ...(!s.anyPace && Math.abs(aim - s.pace) > 3 ? { hillTargetPace: Math.round(aim) } : {}),
      };
      return { r, seg: s, d: st.d };
    }).filter((x) => x.r.actualPace > 0);
    const segs = rows.map((x) => x.r);
    const scored = rows.filter((x) => x.seg.kind !== 'jog' && !freeFast(x.seg) && !x.seg.anyPace);
    const wsum = scored.reduce((a, x) => a + x.d, 0) || 1;
    let compliance = 0;
    for (const { r, seg, d } of scored) {
      const dev = Math.max(0, Math.abs(r.deltaS) - seg.tolerance);
      compliance += (0.5 * r.inRange + 0.5 * clamp(1 - dev / 30, 0, 1)) * d / wsum;
    }
    const highlights: string[] = [];
    const warm = segs.find((s) => s.kind === 'warmup');
    if (warm && warm.deltaS < -15) highlights.push(tr(`워밍업을 목표보다 ${Math.round(perUnit(-warm.deltaS, this.o.unit))}초 빠르게 달렸어요. 다음엔 처음을 더 천천히!`, `You ran the warm-up ${Math.round(perUnit(-warm.deltaS, this.o.unit))}s faster than target. Start slower next time!`));
    // 링크로 바뀐 빠른 구간은 내가 고른 게 아니라 뺀다
    const works = rows.filter((x) => x.r.kind === 'work' && !x.seg.move).map((x) => x.r);
    if (works.length >= 3 && this.plan.mode !== 'chaos') {
      // 언덕에서 뛴 구간은 경사만큼 빼고 견준다
      const paces = works.map((w) => w.actualPace - ((w.hillTargetPace ?? w.targetPace) - w.targetPace));
      const spread = Math.round(perUnit(Math.max(...paces) - Math.min(...paces), this.o.unit));
      highlights.push(spread <= perUnit(8, this.o.unit) ? tr(`빠른 구간 ${works.length}개를 ${spread}초 차이로 고르게 달렸어요.`, `You kept your ${works.length} fast segments within ${spread}s of each other.`) : tr(`빠른 구간끼리 ${spread}초 차이가 났어요. 첫 구간을 아끼면 더 고르게 갈 수 있어요.`, `Your fast segments varied by ${spread}s. Save a little on the first one to even them out.`));
    }
    if (this.splits.length >= 3) {
      const h = Math.floor(this.splits.length / 2);
      const a = avg(this.splits.slice(0, h)), b = avg(this.splits.slice(h));
      if (b < a - perUnit(3, this.o.unit)) highlights.push(tr('후반이 더 빨랐어요 (네거티브 스플릿). 아주 좋아요.', "Your second half was faster (negative split). Really nice."));
      if (b > a + perUnit(20, this.o.unit)) highlights.push(tr('후반에 많이 느려졌어요. 초반을 조금 아껴봐요.', "You slowed down a lot in the second half. Save a little early on."));
    }
    if (this.plan.mode === 'chaos') {
      const gears = rows.filter((x) => x.seg.gear && !freeFast(x.seg) && x.seg.kind !== 'warmup' && x.seg.kind !== 'cooldown');
      const nailed = gears.filter((x) => x.r.inRange >= 0.5 || Math.abs(x.r.deltaS) <= x.seg.tolerance).length;
      if (gears.length) highlights.unshift(tr(`기어 체인지 ${gears.length}번 중 ${nailed}번 성공. ${nailed / gears.length >= 0.75 ? 'W 확정 🏆' : nailed / gears.length >= 0.45 ? '반타작 ⚖️' : '오늘은 기어가 이겼네. 다음에 복수하자 🔥'}`, `Nailed ${nailed} of ${gears.length} gear changes. ${nailed / gears.length >= 0.75 ? "That's a W 🏆" : nailed / gears.length >= 0.45 ? 'Call it a draw ⚖️' : 'The gears won today. Get them back next time 🔥'}`));
      const sprints = rows.filter((x) => x.seg.gear === 'sprint' || x.seg.gear === 'fast');
      if (sprints.length) {
        const best = Math.min(...sprints.map((x) => x.r.actualPace));
        highlights.push(tr(`오늘 최고 속도 구간 ${formatPace(best, this.o.unit)}/${this.o.unit}.`, `Your fastest segment today: ${formatPace(best, this.o.unit)}/${this.o.unit}.`));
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
    const last = this.samples[this.samples.length - 1] ?? { t: 0, d: 0 };
    return this.scorer.result(this.done || this.plan.mode === 'free' ? 1 : this.progress(last.t, last.d));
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
      // 링크로 바뀐 30초짜리 전력질주가 체력을 부풀리지 않게 빠른 구간으로 안 남긴다
      return { kind: s.move ? 'steady' as const : s.kind, distanceM: Math.round(st.d), durationS: Math.round(st.t), ...(s.anyPace ? {} : { targetPace: st.d > 0 ? Math.round(this.segAim(i, s.pace, st.t / (st.d / 1000))) : s.pace }), ...(Math.abs(st.flatD - st.d) > st.d * 0.01 ? { flatDistanceM: Math.round(st.flatD) } : {}), avgHr: st.hrT ? Math.round(st.hrSum / st.hrT) : undefined };
    }).filter((s) => s.distanceM > 0);
    const hrs = this.samples.filter((s) => s.hr).map((s) => s.hr!);
    return {
      id: meta.id,
      startedAt: meta.startedAt,
      type: this.plan.type,
      ...(this.plan.theme ? { theme: this.plan.theme } : {}),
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

/** 구간에 걸리는 시간(초). 거리로 끝나는 구간은 목표 페이스로 어림한다 */
const segS = (s: PlanSegment): number => s.durationS ?? (s.distanceM / 1000) * s.pace;

/** 빡센 구간: 빠른 기어, 또는 기어 없는 플랜의 빠른 구간 */
const isHardSeg = (s: PlanSegment): boolean => (s.gear ? GEAR_INFO[s.gear].hard : s.kind === 'work');

/** 빡센 구간을 dur초 뛴 뒤 링크로 또 빨라지기까지 쉬는 시간(초) */
const restAfter = (s: PlanSegment, dur: number): number =>
  s.gear === 'sprint' ? Math.max(60, dur * 2) : s.gear ? Math.max(45, dur) : Math.min(120, Math.max(45, dur));

/** 못 따라가는 게 당연한 기어 */
/** 못 따라가도 봐주는 3분·4분. 남이 링크로 바꾼 페이스는 3분이어도 맞춰야 한다 */
const freeFast = (s: PlanSegment): boolean => !!s.gear && !s.move && GEAR_INFO[s.gear].allOut;
/** 느린 건 봐주는 12분(쉬는 기어). 남이 12분으로 바꿨으면 12분에 맞춰야 한다 */
const freeSlow = (s: PlanSegment): boolean => s.gear === 'crawl' && !s.move;

const gearData = (s: PlanSegment): Record<string, string | number> =>
  s.gear ? { gear: s.gear, gearName: segmentTitle(s).name, emoji: segmentTitle(s).emoji, pace: s.pace } : { pace: s.pace };

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
