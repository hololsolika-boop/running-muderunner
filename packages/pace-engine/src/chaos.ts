import { estimateFitness } from './fitness';
import { computeLoad } from './load';
import { heatFactor, reason } from './planner';
import type { FitnessEstimate, Gear, Level, Plan, PlanContext, PlanSegment, Profile, Reason, RunRecord, SegmentKind } from './types';
import { clamp, formatPace, perUnit } from './util';

/**
 * 미친 페이스 룰렛: 한 번의 러닝 안에서 기어(페이스)가 계속 바뀐다.
 * 예) 8'00" → 5'00" → 7'30" → 3'40" → 8'10" → 4'50" ...
 *
 * 기어의 실제 페이스는 전부 내 체력 존(VDOT)에서 나오므로 사람마다 다르고,
 * 기록이 쌓일수록 내 몸에 맞게 바뀐다. 순서와 길이는 시드 난수로 매번 다르게 섞되
 * 안전 규칙(빠른 기어 뒤엔 반드시 회복, 전체 중 빠른 기어 비율 상한)은 지킨다.
 */

export const GEAR_ORDER: Gear[] = ['crawl', 'easy', 'cruise', 'tempo', 'fast', 'sprint'];

/** 이름은 링크로 고르는 페이스 여섯 개(friend-pace.ts)와 같이 쓴다. 룰렛에선 같은 이름이라도 실제 페이스가 내 실력에 맞춰진다 */
export const GEAR_INFO: Record<Gear, { name: string; emoji: string; hard: boolean }> = {
  crawl: { name: '영혼 가출', emoji: '👻', hard: false },
  easy: { name: '아직 멀쩡', emoji: '😌', hard: false },
  cruise: { name: '정신 차림', emoji: '😳', hard: false },
  tempo: { name: '진심 모드', emoji: '🔥', hard: true },
  fast: { name: '눈 돌아감', emoji: '🤪', hard: true },
  sprint: { name: '인간 포기', emoji: '💀', hard: true },
};

/** 기어별 구간 길이 범위(초) */
const DURATION: Record<Gear, [number, number]> = {
  crawl: [60, 150], easy: [90, 210], cruise: [60, 180], tempo: [45, 120], fast: [30, 75], sprint: [12, 30],
};
const TOL: Record<Gear, number> = { crawl: 30, easy: 15, cruise: 10, tempo: 8, fast: 8, sprint: 12 };
const KIND: Record<Gear, SegmentKind> = { crawl: 'steady', easy: 'steady', cruise: 'steady', tempo: 'work', fast: 'work', sprint: 'work' };
/** 전체 본 구간 시간 중 빠른 기어 비율 */
const HARD_RATIO: Record<Level, number> = { beginner: 0.18, intermediate: 0.26, advanced: 0.33 };
const DEFAULT_MIN: Record<Level, number> = { beginner: 20, intermediate: 30, advanced: 40 };

export interface ChaosContext extends PlanContext {
  /** 같은 시드면 같은 플랜. 없으면 날짜로 정해서 하루에 하나 */
  seed?: number;
  /** 총 러닝 시간(분). 없으면 레벨 기본값, maxMinutes가 있으면 그 안에서 */
  minutes?: number;
}

/** 결정적 난수 (Park–Miller) */
export function makeRng(seed: number) {
  let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
}

/** 내 체력 존에서 기어별 목표 페이스(초/km) */
export function gearPaces(fit: FitnessEstimate, temperatureC?: number): Record<Gear, number> {
  const z = fit.zones;
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const E = fit.easyPace;
  const hf = heatFactor(temperatureC);
  const raw: Record<Gear, number> = {
    crawl: Math.min(E + 55, 600),
    easy: E,
    cruise: mid(z.marathon),
    tempo: mid(z.threshold),
    fast: mid(z.interval),
    sprint: mid(z.repetition),
  };
  const out = {} as Record<Gear, number>;
  for (const g of GEAR_ORDER) out[g] = Math.round(raw[g] * hf);
  return out;
}

/** 지난 룰렛 기록에서 빠른 구간을 얼마나 놓쳤는지(+면 느렸음, 초/km) */
export function chaosMiss(runs: RunRecord[], now: number): { miss: number; n: number } {
  const past = runs.filter((r) => r.type === 'chaos' && r.startedAt <= now).sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  const deltas: number[] = [];
  for (const r of past) {
    for (const s of r.segments ?? []) {
      if (s.kind !== 'work' || !s.targetPace || s.distanceM < 40) continue;
      deltas.push(s.durationS / (s.distanceM / 1000) - s.targetPace);
    }
  }
  if (!deltas.length) return { miss: 0, n: past.length };
  return { miss: deltas.reduce((a, b) => a + b, 0) / deltas.length, n: past.length };
}

export function planChaos(runs: RunRecord[], profile: Profile, ctx: ChaosContext): Plan {
  const fitness = estimateFitness(runs, profile, { now: ctx.now });
  const load = computeLoad(runs, ctx.now);
  const seed = ctx.seed ?? Math.floor(ctx.now / 86_400_000);
  const rnd = makeRng(seed);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const reasons: Reason[] = [];
  const pace = gearPaces(fitness, ctx.temperatureC);

  let minutes = ctx.minutes ?? DEFAULT_MIN[profile.level];
  if (ctx.maxMinutes) minutes = Math.min(minutes, ctx.maxMinutes);
  minutes = clamp(minutes, 12, 90);

  // 빠른 기어 비율: 레벨 → 컨디션 → 지난 룰렛 결과
  let ratio = HARD_RATIO[profile.level];
  let allowed: Gear[] = ['cruise', 'tempo', 'fast', 'sprint'];
  if (load.readiness < 45) {
    ratio *= 0.5;
    allowed = ['cruise', 'tempo', 'fast'];
    reasons.push(reason('low_readiness', { r: load.readiness }));
  }
  const { miss, n } = chaosMiss(runs, ctx.now);
  if (n && miss > 8) {
    ratio *= 0.75;
    reasons.push(reason('chaos_down', { s: Math.round(perUnit(miss, profile.unit)) }));
  } else if (n >= 2 && miss < 2) {
    ratio *= 1.15;
    reasons.push(reason('chaos_up', {}));
  }
  ratio = clamp(ratio, 0.08, 0.38);

  const sprintRange: [number, number] = profile.level === 'beginner' ? [10, 20] : DURATION.sprint;
  const segs: PlanSegment[] = [];
  const add = (kind: SegmentKind, gear: Gear, label: string, sec: number, p = pace[gear], tol = TOL[gear]) => {
    const durationS = Math.round(sec);
    const distanceM = Math.max(50, Math.round((durationS / p) * 1000 / 10) * 10);
    segs.push({ kind, label, gear, distanceM, pace: p, tolerance: tol, durationS: Math.round((distanceM / 1000) * p) });
  };

  const warmS = (profile.level === 'beginner' ? 300 : 240) + (ctx.temperatureC !== undefined && ctx.temperatureC < 5 ? 120 : 0);
  const coolS = 180;
  add('warmup', 'crawl', '워밍업', warmS, pace.crawl, 20);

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
    const range = g === 'sprint' ? sprintRange : DURATION[g];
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
  add('cooldown', 'crawl', '쿨다운', coolS, Math.min(pace.crawl + 10, 630), 25);

  const changes = segs.length - 1;
  reasons.unshift(reason('chaos_intro', {
    m: minutes, n: changes,
    slow: formatPace(Math.max(...segs.map((s) => s.pace)), profile.unit),
    fast: formatPace(Math.min(...segs.map((s) => s.pace)), profile.unit),
  }));
  reasons.push(reason('easy_pace', { e: formatPace(fitness.easyPace, profile.unit), u: profile.unit ?? 'km', c: Math.round(fitness.confidence * 100) }));
  if (ctx.temperatureC !== undefined && ctx.temperatureC > 22)
    reasons.push(reason('heat', { t: ctx.temperatureC, s: Math.round(perUnit(fitness.easyPace * (heatFactor(ctx.temperatureC) - 1), profile.unit)) }));

  const total = segs.reduce((s, x) => s + x.distanceM, 0);
  return {
    type: 'chaos',
    mode: 'chaos',
    seed,
    segments: segs,
    totalDistanceM: total,
    estDurationS: Math.round(segs.reduce((s, x) => s + (x.distanceM / 1000) * x.pace, 0)),
    reasons,
    fitness,
    load,
  };
}
