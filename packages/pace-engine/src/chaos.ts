import { tr } from './lang';
import { estimateFitness } from './fitness';
import { computeLoad } from './load';
import { reason } from './planner';
import type { Gear, Plan, PlanContext, PlanSegment, Profile, Reason, RunRecord, SegmentKind } from './types';
import { clamp, formatPace } from './util';

/**
 * 미친 페이스 룰렛: 한 번의 러닝 안에서 기어(페이스)가 계속 바뀐다.
 * 예) 7분 → 5분 → 12분 → 3분 → 12분 → 4분 ...
 *
 * 기어의 페이스는 누구에게나 똑같다. 잘 뛰는 사람과 처음 뛰는 사람을 나누지 않는다.
 * 못 따라가도 러닝이 길어지지 않게 구간은 거리가 아니라 시간으로 끝난다.
 * 순서와 길이는 시드 난수로 매번 다르게 섞되, 안전 규칙(빠른 기어 뒤엔 반드시 회복, 빠른 기어 비율 상한)은 지킨다.
 */

export const GEAR_ORDER: Gear[] = ['crawl', 'easy', 'cruise', 'tempo', 'fast', 'sprint'];

export interface GearInfo {
  name: string; emoji: string;
  /** 목표 페이스(초/km) */
  pace: number;
  tolerance: number;
  /** 빠른 기어. 뒤에 회복이 붙고 전체에서 차지하는 비율에 상한이 있다 */
  hard: boolean;
  /** 못 따라가는 게 당연한 기어. 느려도 안 잡고 채점도 안 한다 */
  allOut: boolean;
}

/** 페이스 여섯 개. 룰렛과 링크 버튼(friend-pace.ts)이 같이 쓴다 */
export const GEAR_INFO: Record<Gear, GearInfo> = {
  crawl: { name: tr('거북이 새끼', "Damn Turtle"), emoji: '🐢', pace: 720, tolerance: 90, hard: false, allOut: false },
  easy: { name: tr('아직 멀쩡', "Still Fine"), emoji: '😌', pace: 420, tolerance: 20, hard: false, allOut: false },
  cruise: { name: tr('정신 차림', "Locked In"), emoji: '😳', pace: 360, tolerance: 15, hard: false, allOut: false },
  tempo: { name: tr('진심 모드', "Dead Serious"), emoji: '🔥', pace: 300, tolerance: 10, hard: true, allOut: false },
  fast: { name: tr('눈 돌아감', "Gone Feral"), emoji: '🤪', pace: 240, tolerance: 8, hard: true, allOut: true },
  sprint: { name: tr('인간 포기', "Not Human"), emoji: '💀', pace: 180, tolerance: 12, hard: true, allOut: true },
};

/** 기어별 구간 길이 범위(초) */
const DURATION: Record<Gear, [number, number]> = {
  crawl: [60, 150], easy: [90, 210], cruise: [60, 180], tempo: [30, 75], fast: [20, 45], sprint: [12, 30],
};
const KIND: Record<Gear, SegmentKind> = { crawl: 'steady', easy: 'steady', cruise: 'steady', tempo: 'work', fast: 'work', sprint: 'work' };
/** 전체 본 구간 시간 중 빠른 기어 비율 */
const HARD_RATIO = 0.22;
const DEFAULT_MIN = 30;

export interface ChaosContext extends PlanContext {
  /** 같은 시드면 같은 플랜. 없으면 날짜로 정해서 하루에 하나 */
  seed?: number;
  /** 총 러닝 시간(분). 없으면 30분, maxMinutes가 있으면 그 안에서 */
  minutes?: number;
}

/** 결정적 난수 (Park–Miller) */
export function makeRng(seed: number) {
  let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
}

export function planChaos(runs: RunRecord[], profile: Profile, ctx: ChaosContext): Plan {
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const load = computeLoad(runs, ctx.now);
  const seed = ctx.seed ?? Math.floor(ctx.now / 86_400_000);
  const rnd = makeRng(seed);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const reasons: Reason[] = [];

  let minutes = ctx.minutes ?? DEFAULT_MIN;
  if (ctx.maxMinutes) minutes = Math.min(minutes, ctx.maxMinutes);
  minutes = clamp(minutes, 12, 90);

  // 컨디션이 바닥인 날만 빠른 기어를 줄인다
  let ratio = HARD_RATIO;
  let allowed: Gear[] = ['cruise', 'tempo', 'fast', 'sprint'];
  if (load.readiness < 45) {
    ratio *= 0.5;
    allowed = ['cruise', 'tempo', 'fast'];
    reasons.push(reason('low_readiness', { r: load.readiness }));
  }
  const segs: PlanSegment[] = [];
  const add = (kind: SegmentKind, gear: Gear, label: string, sec: number) => {
    const { pace, tolerance } = GEAR_INFO[gear];
    const durationS = Math.round(sec);
    segs.push({ kind, label, gear, distanceM: Math.round((durationS / pace) * 1000), pace, tolerance, durationS });
  };

  const warmS = 300 + (ctx.temperatureC !== undefined && ctx.temperatureC < 5 ? 120 : 0);
  const coolS = 180;
  add('warmup', 'easy', tr('워밍업', "Warm-up"), warmS);

  const mainS = minutes * 60 - warmS - coolS;
  const hardBudget = mainS * ratio;
  let used = 0, hardUsed = 0;
  let prev: Gear = 'crawl';
  let lastHard = 0; // 직전 빠른 기어 시간 (회복 길이 계산용)
  while (used < mainS - 40) {
    let g: Gear;
    if (GEAR_INFO[prev].hard) {
      g = rnd() < 0.6 ? 'crawl' : 'easy';
    } else {
      const canHard = hardUsed < hardBudget;
      const pool: Array<[Gear, number]> = [['easy', prev === 'easy' ? 0 : 1.2], ['crawl', prev === 'crawl' ? 0 : 0.6]];
      for (const h of allowed) {
        if (h === prev) continue;
        const w = h === 'cruise' ? 1.4 : canHard ? (h === 'tempo' ? 1.1 : h === 'fast' ? 1.2 : 1) : 0;
        // 처음 3분은 전력질주 금지
        if (h === 'sprint' && used < 180) continue;
        pool.push([h, w]);
      }
      const total = pool.reduce((a, [, w]) => a + w, 0);
      let r = rnd() * total;
      g = pool[pool.length - 1]![0];
      for (const [gear, w] of pool) { if ((r -= w) <= 0) { g = gear; break; } }
    }
    const range = DURATION[g];
    let sec = between(range[0], range[1]);
    // 빠른 기어 뒤 회복은 최소 그 시간만큼(전력질주는 2배, 최소 60초)
    if (GEAR_INFO[prev].hard && !GEAR_INFO[g].hard) sec = Math.max(sec, prev === 'sprint' ? Math.max(60, lastHard * 2) : lastHard);
    sec = Math.min(sec, Math.max(mainS - used, range[0]));
    const info = GEAR_INFO[g];
    add(KIND[g], g, `${info.emoji} ${info.name}`, sec);
    used += sec;
    if (info.hard) { hardUsed += sec; lastHard = sec; }
    prev = g;
  }
  // 빠른 기어로 끝나면 쿨다운 전에 회복 한 번
  if (GEAR_INFO[prev].hard) add('steady', 'easy', `${GEAR_INFO.easy.emoji} ${GEAR_INFO.easy.name}`, 60);
  add('cooldown', 'easy', tr('쿨다운', "Cool-down"), coolS);

  const changes = segs.length - 1;
  reasons.unshift(reason('chaos_intro', {
    m: minutes, n: changes,
    slow: formatPace(Math.max(...segs.map((s) => s.pace)), profile.unit),
    fast: formatPace(Math.min(...segs.map((s) => s.pace)), profile.unit),
  }));

  const total = segs.reduce((s, x) => s + x.distanceM, 0);
  return {
    type: 'chaos',
    mode: 'chaos',
    seed,
    segments: segs,
    totalDistanceM: total,
    estDurationS: segs.reduce((s, x) => s + x.durationS!, 0),
    reasons,
    fitness,
    load,
  };
}
