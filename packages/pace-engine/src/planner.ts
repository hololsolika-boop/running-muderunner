import { tr } from './lang';
import { estimateFitness } from './fitness';
import { computeLoad, isHard } from './load';
import type {
  FitnessEstimate, Goal, LoadState, Plan, PlanContext, PlanSegment, Profile, Reason, ReasonCode,
  RunRecord, SegmentKind, SessionType,
} from './types';
import { DAY, clamp, eulReul, formatDistance, formatPace, km, perUnit, median, round } from './util';

export const SESSION_LABEL: Record<SessionType, string> = {
  easy: tr('편하게 달리기', "Easy run"), recovery: tr('회복런', "Recovery run"), long: tr('롱런', "Long run"), tempo: tr('템포런', "Tempo run"),
  interval: tr('인터벌', "Intervals"), progression: tr('점점 빠르게', "Progression run"), chaos: tr('미친 페이스 룰렛', "Crazy Pace Roulette"), free: tr('그냥 뛰기', "Just Run"), rest: tr('쉬는 날', "Rest day"),
};

const TOLERANCE: Record<SegmentKind, number> = { warmup: 20, build: 12, steady: 10, work: 6, jog: 40, cooldown: 25 };
/** 기록이 없을 때 한 번에 뛰는 거리, 늘 허용하는 주간 거리 */
const BASE_RUN_M = 4000;
const MIN_WEEK_M = 12000;
/** 목표별 일주일 강도 높은 러닝 횟수 */
const HARD_PER_WEEK: Record<Goal, number> = { health: 1, '5k': 2, '10k': 2, half: 2, full: 2 };

export function reason(code: ReasonCode, params: Record<string, number | string>): Reason {
  return { code, params, text: REASON_TEXT[code](params) };
}

const REASON_TEXT: Record<ReasonCode, (p: Record<string, any>) => string> = {
  cold_start: (p) => tr(`아직 기록이 ${p.n}개라 편한 강도로 몸의 기준을 잡고 있어요.`, `You only have ${p.n} ${p.n === 1 ? 'run' : 'runs'} so far, so we're keeping it easy to find your baseline.`),
  low_readiness: (p) => tr(`컨디션 점수가 ${p.r}점으로 낮아요. 오늘은 몸을 회복시키는 게 이득이에요.`, `Your readiness is low at ${p.r}. Recovering is the better deal today.`),
  acwr_high: (p) => tr(`최근 1주 운동량이 평소의 ${p.x}배예요. 부상 위험을 줄이려고 강도를 낮췄어요.`, `Your load this week is ${p.x}x your usual. We lowered the intensity to cut injury risk.`),
  acwr_low: () => tr(`평소보다 운동량이 적어서 조금 더 달려도 괜찮아요.`, `You've been doing less than usual, so a little extra is fine.`),
  recent_hard: (p) => tr(`${p.h}시간 전에 힘든 러닝을 했어요. 강한 자극 사이엔 48시간을 두는 게 좋아요.`, `You had a hard run ${p.h} hours ago. It's best to leave 48 hours between hard efforts.`),
  hard_due: (p) => tr(`마지막 강한 러닝이 ${p.d}일 전이에요. 오늘은 ${p.t}로 자극을 줄 차례예요.`, `Your last hard run was ${p.d} days ago. Time for another one: ${p.t}.`),
  long_day: () => tr(`주말이라 거리를 늘리는 롱런을 넣었어요. 지구력이 가장 많이 느는 러닝이에요.`, `It's the weekend, so here's a long run. Nothing builds endurance better.`),
  rest_due: () => tr(`연속으로 달렸고 몸이 지쳐 있어요. 오늘은 쉬거나 20분 걷기를 추천해요.`, `You've run several days in a row and your body is tired. Rest today, or walk for 20 minutes.`),
  warmup_explain: (p) => tr(`처음 ${p.d}${p.u}는 ${p.w}로 천천히 시작해서 심박과 관절을 데워요.`, `Start slow at ${p.w} for the first ${p.d}${p.u} to warm up your heart and joints.`),
  easy_pace: (p) => tr(`지금 추정한 당신의 편한 페이스는 ${p.e}/${p.u}예요${p.c < 100 ? ` (내 데이터 반영 ${p.c}%)` : ''}.`, `Your estimated easy pace is ${p.e}/${p.u}${p.c < 100 ? ` (${p.c}% based on your own data)` : ''}.`),
  trend_up: (p) => tr(`최근 체력이 ${p.x}% 좋아져서 기준 페이스를 당겼어요.`, `Your fitness is up ${p.x}% lately, so we picked up your base pace.`),
  trend_down: (p) => tr(`최근 기록이 ${p.x}% 느려져서 기준을 여유 있게 잡았어요.`, `You've been ${p.x}% slower lately, so we gave you more room.`),
  weekly_cap: (p) => tr(`이번 주 ${p.w}${p.u} 달렸어요. 주간 거리를 한 번에 10% 넘게 늘리지 않도록 ${p.t}${p.u}로 맞췄어요.`, `You've run ${p.w}${p.u} this week. We set today at ${p.t}${p.u} so your weekly distance doesn't jump more than 10%.`),
  heat: (p) => tr(`기온이 ${p.t}°C라 페이스를 ${p.s}초 느리게 잡았어요. 물 챙기세요.`, `It's ${p.t}°C out, so we slowed the pace by ${p.s}s. Bring water.`),
  cold: (p) => tr(`기온이 ${p.t}°C로 추워서 워밍업을 조금 길게 잡았어요.`, `It's cold at ${p.t}°C, so we made the warm-up a little longer.`),
  goal: (p) => tr(`목표(${p.g})에 맞춰 ${eulReul(p.t)} 넣었어요.`, `Added for your goal (${p.g}): ${p.t}.`),
  theme_soft: () => tr(`그래서 빠른 구간을 평소보다 살살 잡았어요.`, `So we made the fast parts gentler than usual.`),
  interval_pace: (p) => tr(`뛰는 페이스 ${p.p}/${p.u}는 지금 체력으로 버틸 수 있는 인터벌 페이스예요${p.c < 100 ? ` (내 데이터 반영 ${p.c}%)` : ''}.`, `Your run pace of ${p.p}/${p.u} is an interval pace you can hold at your current fitness${p.c < 100 ? ` (${p.c}% based on your own data)` : ''}.`),
  interval_own: (p) => tr(`페이스는 직접 정한 거예요. 내 기록으로 보면 ${p.p}/${p.u} 정도가 맞아요.`, `You set this pace yourself. Based on your runs, about ${p.p}/${p.u} would fit.`),
  chaos_intro: (p) => tr(`오늘은 ${p.m}분 동안 기어 ${p.n}번 바뀌어요. 가장 느린 ${p.slow}부터 가장 빠른 ${p.fast}까지, 누구한테나 똑같은 페이스예요.`, `The gear changes ${p.n} times over ${p.m} minutes today, from ${p.slow} at the slowest to ${p.fast} at the fastest. Same paces for everyone.`),
};

const GOAL_LABEL: Record<Goal, string> = { health: tr('건강하게 꾸준히', "Stay healthy"), '5k': '5km', '10k': '10km', half: tr('하프 마라톤', "Half marathon"), full: tr('풀 마라톤', "Full marathon") };

export interface ChooseResult { type: SessionType; reasons: Reason[] }

export function chooseSession(
  runs: RunRecord[], profile: Profile, fit: FitnessEstimate, load: LoadState, ctx: PlanContext,
): ChooseResult {
  const reasons: Reason[] = [];
  if (ctx.forceType) return { type: ctx.forceType, reasons };
  const weekday = ctx.weekday ?? new Date(ctx.now).getUTCDay();
  const past = runs.filter((r) => r.startedAt <= ctx.now).sort((a, b) => b.startedAt - a.startedAt);
  const last7 = past.filter((r) => ctx.now - r.startedAt < 7 * DAY);
  const last = past[0];

  if (load.readiness < 30 && load.hoursSinceLastRun < 30) {
    reasons.push(reason('rest_due', {}));
    return { type: 'rest', reasons };
  }
  if (load.readiness < 45) {
    reasons.push(reason('low_readiness', { r: load.readiness }));
    return { type: 'recovery', reasons };
  }
  if (fit.samples < 3) {
    reasons.push(reason('cold_start', { n: fit.samples }));
    return { type: 'easy', reasons };
  }
  if (load.hoursSinceLastHard < 44 || (last && (last.effort ?? 0) >= 4 && load.hoursSinceLastRun < 40)) {
    reasons.push(reason('recent_hard', { h: Math.round(Math.min(load.hoursSinceLastHard, load.hoursSinceLastRun)) }));
    return { type: 'recovery', reasons };
  }
  if (load.acwr > 1.35) {
    reasons.push(reason('acwr_high', { x: load.acwr.toFixed(1) }));
    return { type: 'easy', reasons };
  }
  const isWeekend = weekday === 0 || weekday === 6;
  const longRecent = past.some((r) => r.type === 'long' && ctx.now - r.startedAt < 5 * DAY);
  if (isWeekend && !longRecent && profile.daysPerWeek >= 3 && profile.goal !== 'health') {
    reasons.push(reason('long_day', {}));
    return { type: 'long', reasons };
  }
  const hardsThisWeek = last7.filter(isHard).length;
  const hardTarget = Math.min(HARD_PER_WEEK[profile.goal], Math.max(1, profile.daysPerWeek - 2));
  if (hardsThisWeek < hardTarget && load.hoursSinceLastHard > 60) {
    const type = pickHardType(past, profile);
    const d = Number.isFinite(load.hoursSinceLastHard) ? Math.round(load.hoursSinceLastHard / 24) : 7;
    reasons.push(reason('hard_due', { d, t: SESSION_LABEL[type] }));
    if (profile.goal !== 'health') reasons.push(reason('goal', { g: GOAL_LABEL[profile.goal], t: SESSION_LABEL[type] }));
    return { type, reasons };
  }
  if (load.acwr < 0.8) reasons.push(reason('acwr_low', {}));
  return { type: 'easy', reasons };
}

function pickHardType(past: RunRecord[], profile: Profile): SessionType {
  if (profile.goal === 'health') {
    const lastP = past.find((r) => r.type === 'progression' || r.type === 'tempo');
    return lastP?.type === 'progression' ? 'tempo' : 'progression';
  }
  const lastT = past.findIndex((r) => r.type === 'tempo');
  const lastI = past.findIndex((r) => r.type === 'interval');
  const longGoal = profile.goal === 'half' || profile.goal === 'full';
  if (lastT === -1 && lastI === -1) return longGoal ? 'tempo' : 'interval';
  if (lastT === -1) return 'tempo';
  if (lastI === -1) return 'interval';
  // 더 오래 전에 한 쪽을 고름 (인덱스가 클수록 오래 전)
  return lastT > lastI ? 'tempo' : 'interval';
}

/** 오늘의 거리(미터) */
/** 최근 4주 평소 러닝 거리(롱런 제외 중앙값) */
export function typicalDistance(runs: RunRecord[], profile: Profile, now: number): number {
  const recentNonLong = runs
    .filter((r) => r.startedAt <= now && now - r.startedAt < 28 * DAY && r.type !== 'long')
    .sort((a, b) => b.startedAt - a.startedAt).slice(0, 6).map((r) => r.distanceM);
  return recentNonLong.length >= 2 ? median(recentNonLong) : BASE_RUN_M;
}

export function chooseDistance(
  type: SessionType, runs: RunRecord[], profile: Profile, fit: FitnessEstimate, load: LoadState, ctx: PlanContext, reasons: Reason[],
): number {
  if (type === 'rest') return 0;
  const typical = typicalDistance(runs, profile, ctx.now);
  const mult: Record<SessionType, number> = { easy: 1, recovery: 0.7, long: 1.6, tempo: 1.05, interval: 1.05, progression: 1, chaos: 1, free: 1, rest: 0 };
  let d = typical * mult[type];

  // 주간 거리 10% 규칙 (기록이 적으면 최소 주간 거리까지는 허용)
  const allowedWeek = Math.max(load.lastWeekDistanceM * 1.1, MIN_WEEK_M);
  const room = allowedWeek - load.weekDistanceM;
  if (fit.samples >= 3 && d > room) {
    const capped = Math.max(room, typical * 0.6, 2000);
    if (capped < d) {
      d = capped;
      reasons.push(reason('weekly_cap', { w: formatDistance(load.weekDistanceM, profile.unit, 1), t: formatDistance(Math.round(d / 100) * 100, profile.unit, 1), u: profile.unit ?? 'km' }));
    }
  }
  // 롱런은 주간 거리의 35% 이하
  if (type === 'long') d = Math.min(d, Math.max(allowedWeek * 0.35, typical * 1.2));
  // 시간 제한
  if (ctx.maxMinutes) d = Math.min(d, (ctx.maxMinutes * 60) / (fit.easyPace + 15) * 1000);
  return clamp(round(d, 100), 1600, 42000);
}

/** 기온에 따른 페이스 보정(초/km를 곱으로) */
export function heatFactor(t?: number): number {
  return t !== undefined && t > 15 ? 1 + 0.0035 * (t - 15) : 1;
}

export function buildSegments(type: SessionType, distanceM: number, fit: FitnessEstimate, profile: Profile, ctx: PlanContext): PlanSegment[] {
  if (type === 'rest' || distanceM <= 0) return [];
  const z = fit.zones;
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const E = fit.easyPace;
  const hf = heatFactor(ctx.temperatureC);
  const segs: PlanSegment[] = [];
  const add = (kind: SegmentKind, label: string, m: number, pace: number) => {
    if (m < 50) return;
    segs.push({ kind, label, distanceM: Math.round(m), pace: Math.round(pace * hf), tolerance: TOLERANCE[kind] });
  };
  const hard = type === 'tempo' || type === 'interval';
  const cold = ctx.temperatureC !== undefined && ctx.temperatureC < 5;

  // 워밍업: 편한 페이스보다 약 1분 느리게 (체력 좋을수록 간격이 조금 작음. VDOT 35 기준 60초)
  const warmGap = clamp(60 - (fit.vdot - 35) * 0.6, 35, 70);
  const warmPace = Math.min(E + warmGap, 600);
  let warmM = type === 'recovery' ? 600 : hard ? 1200 : 800;
  if (cold) warmM += 300;
  if (distanceM < 3000) warmM = Math.min(warmM, 500);
  const coolM = hard ? 800 : type === 'recovery' ? 400 : 500;
  const coolPace = Math.min(E + 50, 630);
  const buildM = type === 'recovery' ? 0 : 400;
  add('warmup', tr('워밍업', "Warm-up"), warmM, warmPace);
  add('build', tr('빌드업', "Build-up"), buildM, E + 15);
  let rest = distanceM - warmM - buildM - coolM;
  rest = Math.max(rest, 600);

  switch (type) {
    case 'easy': add('steady', tr('본런', "Main run"), rest, E); break;
    case 'recovery': add('steady', tr('회복 조깅', "Recovery jog"), rest, mid(z.recovery)); break;
    case 'long': add('steady', tr('롱런', "Long run"), rest, E + 8); break;
    case 'progression': {
      const a = rest / 3;
      add('steady', tr('편하게', "Easy"), a, E);
      add('steady', tr('조금 빠르게', "A bit faster"), a, (E + mid(z.marathon)) / 2);
      add('work', tr('마라톤 페이스', "Marathon pace"), rest - 2 * a, mid(z.marathon));
      break;
    }
    case 'tempo': {
      const T = mid(z.threshold);
      const tm = Math.min(rest, (20 * 60) / T * 1000);
      add('work', tr('템포', "Tempo"), round(tm, 100), T);
      add('steady', tr('편하게', "Easy"), rest - round(tm, 100), E);
      break;
    }
    case 'interval': {
      const I = mid(z.interval);
      const rep = 800;
      const jog = rep / 2;
      const reps = clamp(Math.floor(rest / (rep + jog)), 3, 5);
      for (let i = 0; i < reps; i++) {
        add('work', tr(`빠르게 ${i + 1}/${reps}`, `Fast ${i + 1}/${reps}`), rep, I);
        if (i < reps - 1) add('jog', tr('회복 조깅', "Recovery jog"), jog, mid(z.recovery));
      }
      const used = reps * rep + (reps - 1) * jog;
      add('steady', tr('편하게', "Easy"), rest - used, E);
      break;
    }
  }
  add('cooldown', tr('쿨다운', "Cool-down"), coolM, coolPace);
  return segs;
}

export function planToday(runs: RunRecord[], profile: Profile, ctx: PlanContext): Plan {
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const load = computeLoad(runs, ctx.now);
  const chosen = chooseSession(runs, profile, fitness, load, ctx);
  let { type } = chosen;
  const reasons = chosen.reasons;
  let distance = chooseDistance(type, runs, profile, fitness, load, ctx, reasons);
  // 주간 한도 때문에 롱런이 평소보다 짧아지면 롱런 의미가 없으니 편한 러닝으로
  if (type === 'long' && !ctx.forceType && distance < typicalDistance(runs, profile, ctx.now) * 1.2) {
    type = 'easy';
    const i = reasons.findIndex((r) => r.code === 'long_day');
    if (i >= 0) reasons.splice(i, 1);
    reasons.splice(0, reasons.length, ...reasons.filter((r) => r.code !== 'weekly_cap'));
    distance = chooseDistance(type, runs, profile, fitness, load, ctx, reasons);
  }
  const segments = buildSegments(type, distance, fitness, profile, ctx);
  const total = segments.reduce((s, x) => s + x.distanceM, 0);

  if (segments.length) {
    const w = segments[0]!;
    reasons.push(reason('easy_pace', { e: formatPace(fitness.easyPace, profile.unit), u: profile.unit ?? 'km', c: Math.round(fitness.confidence * 100) }));
    reasons.push(reason('warmup_explain', { d: profile.unit === 'mi' ? formatDistance(w.distanceM, 'mi', 1) : km(w.distanceM), w: formatPace(w.pace, profile.unit), u: profile.unit ?? 'km' }));
    if (fitness.trend > 0.015) reasons.push(reason('trend_up', { x: (fitness.trend * 100).toFixed(1) }));
    if (fitness.trend < -0.015) reasons.push(reason('trend_down', { x: (-fitness.trend * 100).toFixed(1) }));
    if (ctx.temperatureC !== undefined && ctx.temperatureC > 22)
      reasons.push(reason('heat', { t: ctx.temperatureC, s: Math.round(perUnit(fitness.easyPace * (heatFactor(ctx.temperatureC) - 1), profile.unit)) }));
    if (ctx.temperatureC !== undefined && ctx.temperatureC < 5) reasons.push(reason('cold', { t: ctx.temperatureC }));
  }
  return {
    type,
    segments,
    totalDistanceM: total,
    estDurationS: Math.round(segments.reduce((s, x) => s + (x.distanceM / 1000) * x.pace, 0)),
    reasons,
    fitness,
    load,
  };
}

