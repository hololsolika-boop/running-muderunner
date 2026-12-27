import { tr } from './lang';
import { GEAR_INFO, makeRng } from './chaos';
import { estimateFitness } from './fitness';
import type { ExVoice } from './lines';
import { computeLoad } from './load';
import { reason } from './planner';
import type { Gear, Plan, PlanContext, PlanSegment, Profile, Reason, RunRecord, SegmentKind } from './types';

/**
 * 전 애인 뛰어옴: 룰렛보다 훨씬 막 나가는 랜덤.
 * - 2분쯤마다 바뀌고, 바뀔 때마다 1km당 2분 넘게 확 튄다 (3분으로 뛰다가 갑자기 6분)
 * - 가끔은 30초 만에 마음이 바뀐다
 * - 다음에 뭐가 나올지, 언제 바뀌는지 미리 안 알려 준다 (surprise)
 *
 * 그래도 지키는 것: 빠른 기어(3·4·5분) 뒤엔 그만큼 쉬고, 빠른 시간은 본 구간의 45%까지, 3분은 세 번까지.
 * 3분과 4분은 못 따라가는 게 당연해서 느려도 안 잡고 채점도 안 한다 (GEAR_INFO.allOut).
 */
export const CHASE_RULES = { minutes: 30, warmS: 240, coolS: 180, jump: 120, hardShare: 0.45, sprints: 3, whim: 0.18 } as const;

export const CHASE_TITLE: Record<ExVoice, string> = { exf: tr('전여친 뛰어옴', "Ex-Girlfriend Chase"), exm: tr('전남친 뛰어옴', "Ex-Boyfriend Chase") };

/** 구간 길이(초). 평균 2분쯤, 빠를수록 짧게 */
const DURATION: Record<Gear, [number, number]> = {
  crawl: [90, 130], easy: [100, 150], cruise: [100, 150], tempo: [100, 140], fast: [80, 120], sprint: [60, 90],
};
const WHIM_S: [number, number] = [30, 45];
const WEIGHT: Record<Gear, number> = { crawl: 0.35, easy: 0.8, cruise: 1.1, tempo: 1, fast: 1.6, sprint: 2 };

export function planChase(runs: RunRecord[], profile: Profile, ctx: PlanContext & { seed: number }, who: ExVoice): Plan {
  const load = computeLoad(runs, ctx.now);
  const rnd = makeRng(ctx.seed);
  const between = ([a, b]: [number, number]) => Math.round(a + rnd() * (b - a));
  const reasons: Reason[] = [];
  const tired = load.readiness < 45;
  if (tired) reasons.push(reason('low_readiness', { r: load.readiness }));
  const share = tired ? CHASE_RULES.hardShare / 2 : CHASE_RULES.hardShare;

  const segments: PlanSegment[] = [];
  const add = (kind: SegmentKind, gear: Gear, label: string, durationS: number) => {
    const { pace, tolerance } = GEAR_INFO[gear];
    segments.push({ kind, gear, label, pace, tolerance, durationS, distanceM: Math.round((durationS / pace) * 1000) });
  };
  add('warmup', 'easy', tr('워밍업', "Warm-up"), CHASE_RULES.warmS);

  const mainS = CHASE_RULES.minutes * 60 - CHASE_RULES.warmS - CHASE_RULES.coolS;
  let used = 0, hardUsed = 0, sprints = 0, lastS = 0;
  let prev: Gear = 'easy';
  while (used < mainS - 45) {
    const rest = GEAR_INFO[prev].hard;
    const room = mainS * share - hardUsed;
    const pool = (Object.keys(DURATION) as Gear[]).filter((g) => {
      if (Math.abs(GEAR_INFO[g].pace - GEAR_INFO[prev].pace) < CHASE_RULES.jump) return false;
      if (!GEAR_INFO[g].hard) return true;
      if (rest || room < DURATION[g][0]) return false;
      // 몸이 덜 풀린 처음 2분과 지친 날에는 3분이 안 나온다
      return g !== 'sprint' || (!tired && used >= 120 && sprints < CHASE_RULES.sprints);
    });
    const total = pool.reduce((a, g) => a + WEIGHT[g], 0);
    let r = rnd() * total;
    const g = pool.find((x) => (r -= WEIGHT[x]) <= 0) ?? pool[pool.length - 1]!;
    const { hard, emoji, name } = GEAR_INFO[g];
    let sec = !rest && rnd() < CHASE_RULES.whim ? between(WHIM_S) : between(DURATION[g]);
    if (hard) sec = Math.min(sec, Math.floor(room));
    // 도망친 만큼은 쉬게 해 준다. 3분 뒤에는 최소 2분
    if (rest) sec = Math.max(sec, lastS, prev === 'sprint' ? 120 : 0);
    sec = Math.min(sec, mainS - used);
    add(hard ? 'work' : 'steady', g, `${emoji} ${name}`, sec);
    used += sec;
    lastS = sec;
    if (hard) hardUsed += sec;
    if (g === 'sprint') sprints++;
    prev = g;
  }
  // 바꾸기엔 애매하게 남은 몇 초는 쿨다운에
  add('cooldown', 'easy', tr('쿨다운', "Cool-down"), CHASE_RULES.coolS + mainS - used);

  return {
    type: 'chaos', mode: 'chaos', theme: who, voice: who, surprise: true, seed: ctx.seed, segments, reasons, load,
    fitness: estimateFitness(runs, profile, { now: ctx.now }),
    totalDistanceM: segments.reduce((a, s) => a + s.distanceM, 0),
    estDurationS: segments.reduce((a, s) => a + s.durationS!, 0),
  };
}
