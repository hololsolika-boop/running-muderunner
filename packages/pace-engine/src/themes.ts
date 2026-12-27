import { tr } from './lang';
import { CHASE_TITLE } from './chase';
import { estimateFitness } from './fitness';
import { computeLoad } from './load';
import { chooseDistance, planToday, reason, SESSION_LABEL } from './planner';
import type { FitnessEstimate, Plan, PlanContext, PlanSegment, Profile, Reason, RunRecord, SegmentKind, SessionType } from './types';
import { clamp, formatPace } from './util';

/**
 * AI 추천 탭의 테마 런. 이름은 달라도 페이스와 거리는 전부 내 기록에서 추정한 체력으로 정한다.
 * id는 기록에 저장되므로 바꾸지 않는다.
 */
export interface RunTheme {
  id: string;
  emoji: string;
  name: string;
  /** 카드에 쓰는 한 줄 */
  about: string;
  /** 플랜 화면에 따로 보여 주는 주의할 점 */
  tip?: string;
}

interface Paces {
  easy: number;
  recovery: number;
  marathon: number;
  threshold: number;
  interval: number;
}
interface Part {
  kind: SegmentKind;
  label: string;
  /** 정해진 거리(m) */
  m?: number;
  /** 정해진 거리를 뺀 나머지에서 차지하는 몫 */
  share?: number;
  pace: number;
  tolerance?: number;
}
interface Recipe {
  type: SessionType;
  /** 그 종류의 평소 거리에 곱한다 */
  mult: number;
  /** 빠른 구간이 있어서, 지쳐 있으면 눌러야 하는 테마 */
  hard?: boolean;
  /** 워밍업과 쿨다운 사이. 없으면 그 종류의 기본 플랜을 그대로 쓴다 */
  parts?: (p: Paces) => Part[];
  warm?: { label: string; m: number };
  cool?: { label: string; m: number };
}

const DEFS: Array<RunTheme & Recipe> = [
  {
    id: 'rain', emoji: '🌧️', name: tr('우중런', "Rain Run"), about: tr('짧게 젖고 빨리 들어오기', "Get wet, get home fast"),
    tip: tr('맨홀 뚜껑이랑 횡단보도 흰 줄은 미끄러워요. 천둥이 치면 바로 그만두세요.', "Manhole covers and painted crosswalks are slippery. If you hear thunder, stop right away."),
    type: 'easy', mult: 0.8, warm: { label: tr('워밍업 · 젖을 각오', "Warm-up · Accept the rain"), m: 1000 }, cool: { label: tr('쿨다운 · 얼른 집으로', "Cool-down · Get home quick"), m: 400 },
    parts: (p) => [{ kind: 'steady', label: tr('본게임 · 빗속 질주인 척', "Main event · Movie rain scene"), share: 1, pace: p.easy + 12, tolerance: 20 }],
  },
  {
    id: 'travel', emoji: '🧳', name: tr('여행런', "Travel Run"), about: tr('구경하면서 느긋하게', "Take your time and look around"),
    tip: tr('모르는 길이니까 이어폰은 한쪽만 끼고, 돌아올 길을 먼저 봐 두세요.', "You don't know these streets, so keep one ear free and check your way back first."),
    type: 'easy', mult: 1, warm: { label: tr('워밍업 · 숙소 탈출', "Warm-up · Escape the hotel"), m: 600 },
    parts: (p) => [
      { kind: 'steady', label: tr('동네 구경', "Neighborhood tour"), share: 0.4, pace: p.easy + 25, tolerance: 30 },
      { kind: 'jog', label: tr('사진 찍는 구간 · 걸어도 돼요', "Photo stop · Walking is fine"), m: 300, pace: p.recovery + 30 },
      { kind: 'steady', label: tr('본게임 · 현지인인 척', "Main event · Act like a local"), share: 0.6, pace: p.easy + 10, tolerance: 25 },
    ],
  },
  {
    id: 'dumped', emoji: '💔', name: tr('차임런', "Breakup Run"), about: tr('울면서 세 번 터뜨리기', "Cry through three sprints"),
    tip: tr('숨 고르는 구간에 연락하지 마세요. 그건 못 도와줘요.', "Don't text them during the rest parts. We can't save you from that."),
    type: 'interval', mult: 0.9, hard: true, warm: { label: tr('워밍업 · 멍하니', "Warm-up · Stare into space"), m: 800 }, cool: { label: tr('쿨다운 · 씻고 자기', "Cool-down · Shower and sleep"), m: 600 },
    parts: (p) => [
      { kind: 'build', label: tr('슬슬 생각남', "It's coming back to you"), m: 400, pace: p.easy + 10 },
      { kind: 'work', label: tr('본게임 1 · 왜 그랬대', "Main event 1 · How could you"), m: 400, pace: p.interval },
      { kind: 'jog', label: tr('숨 고르기 · 연락 금지', "Breathe · No texting"), m: 300, pace: p.recovery },
      { kind: 'work', label: tr('본게임 2 · 내가 뭘 잘못했는데', "Main event 2 · What did I do"), m: 400, pace: p.interval },
      { kind: 'jog', label: tr('숨 고르기 · 폰 넣어', "Breathe · Phone away"), m: 300, pace: p.recovery },
      { kind: 'work', label: tr('본게임 3 · 잘 살아라', "Main event 3 · Have a nice life"), m: 400, pace: p.interval },
      { kind: 'steady', label: tr('털어내기', "Shake it off"), share: 1, pace: p.easy + 10 },
    ],
  },
  {
    id: 'hangover', emoji: '🍺', name: tr('해장런', "Hangover Run"), about: tr('땀만 살짝, 아주 천천히', "Just a light sweat, very slow"),
    tip: tr('아직 취했거나 어지러우면 뛰지 말고 걸으세요. 물부터 마시고 나가요.', "If you're still drunk or dizzy, walk instead. Drink water before you head out."),
    type: 'recovery', mult: 0.8, warm: { label: tr('워밍업 · 살아 있나 확인', "Warm-up · Check for a pulse"), m: 600 }, cool: { label: tr('쿨다운 · 국밥집 방향', "Cool-down · Toward the diner"), m: 400 },
    parts: (p) => [{ kind: 'steady', label: tr('본게임 · 속 안 흔들리게', "Main event · Don't shake the stomach"), share: 1, pace: p.recovery + 15, tolerance: 25 }],
  },
  {
    id: 'offwork', emoji: '🏢', name: tr('퇴근런', "After-Work Run"), about: tr('회사 생각날수록 빨라짐', "The more you think of work, the faster it gets"),
    type: 'progression', mult: 0.9, hard: true, warm: { label: tr('워밍업 · 로그아웃', "Warm-up · Log out"), m: 800 }, cool: { label: tr('쿨다운 · 내일 걱정은 내일', "Cool-down · Tomorrow's problem"), m: 500 },
    parts: (p) => [
      { kind: 'steady', label: tr('회의 생각', "Thinking about meetings"), share: 0.35, pace: p.easy },
      { kind: 'steady', label: tr('상사 생각', "Thinking about your boss"), share: 0.35, pace: (p.easy + p.marathon) / 2 },
      { kind: 'work', label: tr('본게임 · 퇴사 각', "Main event · I quit"), share: 0.3, pace: p.marathon },
    ],
  },
  {
    id: 'morning', emoji: '🌅', name: tr('모닝런', "Morning Run"), about: tr('눈 뜨고 짧게 한 바퀴', "A short lap right out of bed"),
    tip: tr('일어나자마자는 몸이 굳어 있어요. 워밍업을 길게 잡았으니 건너뛰지 마세요.', "Your body is stiff right after waking up. The warm-up is long on purpose, so don't skip it."),
    type: 'easy', mult: 0.7, warm: { label: tr('워밍업 · 잠 깨기', "Warm-up · Wake up"), m: 1000 }, cool: { label: tr('쿨다운 · 하루 시작', "Cool-down · Start the day"), m: 400 },
    parts: (p) => [{ kind: 'steady', label: tr('본게임 · 나만 깨어 있음', "Main event · Only one awake"), share: 1, pace: p.easy + 5, tolerance: 15 }],
  },
  {
    id: 'date', emoji: '💕', name: tr('데이트런', "Date Run"), about: tr('둘이 수다 떨 수 있는 속도', "Slow enough to chat"),
    tip: tr('둘 중 숨찬 사람 속도가 오늘의 정답이에요.', "Whoever's out of breath sets the pace today."),
    type: 'easy', mult: 0.8, warm: { label: tr('워밍업 · 어색함 풀기', "Warm-up · Break the ice"), m: 600 }, cool: { label: tr('쿨다운 · 뭐 먹을지 정하기', "Cool-down · Decide what to eat"), m: 500 },
    parts: (p) => [{ kind: 'steady', label: tr('본게임 · 대화 되는 속도', "Main event · Talking pace"), share: 1, pace: p.easy + 35, tolerance: 40 }],
  },
  { id: 'interval', emoji: '⏱️', name: tr('인터벌런', "Interval Run"), about: tr('거리도 휴식도 내 맘대로', "Your distance, your rest"), type: 'interval', mult: 1, hard: true },
  { id: 'record', emoji: '🏅', name: tr('기록런', "Record Run"), about: tr('진지하게 빨라지고 싶은 날', "For days you seriously want to get faster"), type: 'tempo', mult: 1, hard: true },
  { id: 'far', emoji: '🛣️', name: tr('장거리런', "Distance Run"), about: tr('오늘은 멀리, 대신 천천히', "Going far today, but slowly"), tip: tr('1시간 가까이 뛸 거면 물을 챙기세요.', "If you'll be out close to an hour, bring water."), type: 'long', mult: 1 },
];

export const RUN_THEMES: readonly RunTheme[] = DEFS;
export const runTheme = (id: string | undefined): RunTheme | undefined => RUN_THEMES.find((t) => t.id === id);

/** 기록과 스티커에 쓰는 러닝 이름 */
export function runTitle(r: { type: SessionType; theme?: string }): string {
  return CHASE_TITLE[r.theme as keyof typeof CHASE_TITLE] ?? runTheme(r.theme)?.name ?? SESSION_LABEL[r.type];
}

const TOLERANCE: Record<SegmentKind, number> = { warmup: 20, build: 12, steady: 10, work: 8, jog: 40, cooldown: 25 };

/** 테마 플랜. 모르는 테마면 null */
export function planTheme(runs: RunRecord[], profile: Profile, ctx: PlanContext, id: string): Plan | null {
  if (id === 'interval') return planInterval(runs, profile, ctx, INTERVAL.start);
  const def = DEFS.find((d) => d.id === id);
  if (!def) return null;
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const load = computeLoad(runs, ctx.now);
  const tired = !!def.hard && (load.readiness < 45 || load.hoursSinceLastHard < 44);
  const why: Reason[] = [];
  if (tired) {
    why.push(load.readiness < 45 ? reason('low_readiness', { r: load.readiness }) : reason('recent_hard', { h: Math.round(load.hoursSinceLastHard) }));
    why.push(reason('theme_soft', {}));
  }

  if (!def.parts) {
    // 지쳐 있으면 빠른 구간이 있는 플랜 대신 편한 러닝으로
    const plan = planToday(runs, profile, { ...ctx, forceType: tired ? 'easy' : def.type });
    return { ...plan, theme: id, reasons: [...why, ...plan.reasons] };
  }

  const distance = Math.max(1600, chooseDistance(def.type, runs, profile, fitness, load, ctx, why) * def.mult);
  const segments = build(def, def.parts(paces(fitness, tired)), distance, fitness);
  const base = planToday(runs, profile, { ...ctx, forceType: 'easy' });
  return {
    type: tired ? 'easy' : def.type, theme: id, segments, fitness, load,
    totalDistanceM: segments.reduce((a, s) => a + s.distanceM, 0),
    estDurationS: Math.round(segments.reduce((a, s) => a + (s.distanceM / 1000) * s.pace, 0)),
    // 편한 페이스, 체력 변화 설명은 어느 플랜이든 같다
    reasons: [...why, ...base.reasons.filter((r) => r.code === 'easy_pace' || r.code === 'trend_up' || r.code === 'trend_down')],
  };
}

function paces(fit: FitnessEstimate, tired: boolean): Paces {
  const mid = ([a, b]: [number, number]) => (a + b) / 2;
  const z = fit.zones;
  const marathon = mid(z.marathon);
  const easy = fit.easyPace;
  // 지쳤으면 빠른 구간을 한 단계씩 낮춘다
  return tired
    ? { easy: easy + 10, recovery: mid(z.recovery), marathon: (easy + marathon) / 2, threshold: marathon, interval: marathon }
    : { easy, recovery: mid(z.recovery), marathon, threshold: mid(z.threshold), interval: mid(z.interval) };
}

function build(def: Recipe, main: Part[], distanceM: number, fit: FitnessEstimate): PlanSegment[] {
  const E = fit.easyPace;
  const parts: Part[] = [
    { kind: 'warmup', label: def.warm?.label ?? tr('워밍업', "Warm-up"), m: def.warm?.m ?? 800, pace: Math.min(E + clamp(60 - (fit.vdot - 35) * 0.6, 35, 70), 600) },
    ...main,
    { kind: 'cooldown', label: def.cool?.label ?? tr('쿨다운', "Cool-down"), m: def.cool?.m ?? 500, pace: Math.min(E + 50, 630) },
  ];
  const fixed = parts.reduce((a, p) => a + (p.m ?? 0), 0);
  const rest = Math.max(600, distanceM - fixed);
  return parts.map((p) => ({
    kind: p.kind, label: p.label, distanceM: Math.round((p.m ?? rest * (p.share ?? 0)) / 10) * 10,
    pace: Math.round(p.pace), tolerance: p.tolerance ?? TOLERANCE[p.kind],
  }));
}

/** 인터벌런에서 직접 정하는 것 */
export interface IntervalSetup {
  /** 한 번에 뛰는 거리(m) */
  distM: number;
  /** 사이에 쉬는 시간(초) */
  restS: number;
  reps: number;
  /** 뛰는 페이스(초/km). 없으면 내 기록에 맞춘다 */
  pace?: number;
  /** 앞뒤에 워밍업과 쿨다운 넣기 */
  warm: boolean;
}

/** 고를 수 있는 범위와 처음 값 */
export const INTERVAL = {
  distM: { min: 100, max: 3000, step: 100 },
  restS: { min: 15, max: 600, step: 15 },
  reps: { min: 2, max: 20, step: 1 },
  pace: { min: 150, max: 720, step: 5 },
  start: { distM: 400, restS: 90, reps: 6, warm: true } as IntervalSetup,
} as const;

/** 인터벌런: [빠르게 뛰기 → 쉬기]를 정한 횟수만큼. 쉬는 건 시간으로 끝나고 걸어도 서 있어도 된다 */
export function planInterval(runs: RunRecord[], profile: Profile, ctx: PlanContext, setup: IntervalSetup): Plan {
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const load = computeLoad(runs, ctx.now);
  const fit = (k: 'distM' | 'restS' | 'reps' | 'pace', v: number) => clamp(v, INTERVAL[k].min, INTERVAL[k].max);
  const [distM, restS, reps] = [fit('distM', setup.distM), fit('restS', setup.restS), Math.round(fit('reps', setup.reps))];
  const auto = paces(fitness, false);
  const pace = fit('pace', setup.pace ?? Math.round(auto.interval));
  const main: PlanSegment[] = Array.from({ length: reps }, (_, i): PlanSegment[] => [
    { kind: 'work', label: tr(`${i + 1}번째 뛰기`, `Rep ${i + 1}`), distanceM: distM, pace, tolerance: TOLERANCE.work },
    { kind: 'jog', label: tr('쉬기', "Rest"), distanceM: Math.round((restS / auto.recovery) * 1000), durationS: restS, pace: Math.round(auto.recovery), tolerance: TOLERANCE.jog },
  ]).flat().slice(0, -1); // 마지막엔 안 쉬고 끝난다
  const edge = build({ type: 'interval', mult: 1, warm: { label: tr('워밍업', "Warm-up"), m: 1000 }, cool: { label: tr('쿨다운', "Cool-down"), m: 600 } }, [], 0, fitness);
  const segments = setup.warm ? [edge[0]!, ...main, edge[1]!] : main;

  const reasons: Reason[] = [];
  if (load.readiness < 45) reasons.push(reason('low_readiness', { r: load.readiness }));
  else if (load.hoursSinceLastHard < 44) reasons.push(reason('recent_hard', { h: Math.round(load.hoursSinceLastHard) }));
  const u = profile.unit ?? 'km';
  reasons.push(setup.pace === undefined
    ? reason('interval_pace', { p: formatPace(pace, u), u, c: Math.round(fitness.confidence * 100) })
    : reason('interval_own', { p: formatPace(auto.interval, u), u }));
  return {
    type: 'interval', theme: 'interval', custom: true, segments, fitness, load, reasons,
    totalDistanceM: segments.reduce((a, s) => a + s.distanceM, 0),
    estDurationS: Math.round(segments.reduce((a, s) => a + (s.durationS ?? (s.distanceM / 1000) * s.pace), 0)),
  };
}

/** 그냥 뛰기에서 고를 수 있는 페이스 (초/km) */
export const FREE_PACE = { min: 120, max: 1200, start: 360 } as const;
/** 끝을 안 정한 러닝. 여기까지 뛰는 사람은 없다 */
const FREE_M = 200_000;

/** 그냥 뛰기: 워밍업도 끝도 없이 한 페이스로. pace가 null이면 페이스도 안 정한다 (코치가 빠르다 느리다 안 한다) */
export function planFree(runs: RunRecord[], profile: Profile, ctx: PlanContext, pace: number | null): Plan {
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const p = pace === null ? fitness.easyPace : clamp(pace, FREE_PACE.min, FREE_PACE.max);
  return {
    type: 'free', mode: 'free', reasons: [], fitness, load: computeLoad(runs, ctx.now),
    segments: [{ kind: 'steady', label: tr('그냥 뛰기', "Just Run"), distanceM: FREE_M, pace: p, tolerance: TOLERANCE.steady, ...(pace === null ? { anyPace: true } : {}) }],
    totalDistanceM: FREE_M, estDurationS: Math.round((FREE_M / 1000) * p),
  };
}
