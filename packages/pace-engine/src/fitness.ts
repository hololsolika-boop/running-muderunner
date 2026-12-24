import type { Effort, FitnessEstimate, Level, Profile, RunRecord, SegmentResult, Zones } from './types';
import { DAY, clamp, median, weightedMean } from './util';
import { ZONE_INTENSITY, paceAtIntensity, vdotFromRace, vo2AtVelocity, velocityFromPace } from './vdot';

/** 기록이 없을 때 출발점 VDOT (입문 5km ≈ 34분, 중급 ≈ 27분, 상급 ≈ 21분) */
export const PRIOR_VDOT: Record<Level, number> = { beginner: 28, intermediate: 36, advanced: 48 };

/** 힘듦(1~5) → 이 러닝을 VDOT의 몇 % 강도로 지속했는지 */
// 3(적당)은 Daniels 편한 존의 위쪽(대화 가능한 상한)
const EFFORT_INTENSITY: Record<Effort, number> = { 1: 0.58, 2: 0.63, 3: 0.68, 4: 0.78, 5: 0.88 };
/** 인터벌·템포 '빠른 구간'만 따로 볼 때 힘듦 → 강도 */
const WORK_INTENSITY: Record<Effort, number> = { 1: 0.82, 2: 0.86, 3: 0.9, 4: 0.95, 5: 0.99 };

const HALF_LIFE_DAYS = 21;
const LOOKBACK_DAYS = 120;

export interface FitnessOptions {
  now: number;
}

/** 오르막 1m ≈ 평지 6m. 더위는 15°C부터 1°C당 0.35% 느려짐 */
export function effectiveDistance(distanceM: number, elevationGainM = 0, temperatureC?: number): number {
  const climb = distanceM + 6 * elevationGainM;
  const heat = temperatureC !== undefined && temperatureC > 15 ? 1 + 0.0035 * (temperatureC - 15) : 1;
  return climb * heat;
}

/** 심박 예비율(%HRR) ≈ VO2 예비율(Swain). 반환은 VO2max 대비 강도 */
export function intensityFromHr(avgHr: number, restingHr: number, maxHr: number): number | null {
  if (!(maxHr > restingHr) || !(avgHr > restingHr)) return null;
  const hrr = clamp((avgHr - restingHr) / (maxHr - restingHr), 0.3, 1);
  // VO2R → VO2max 비율 (안정시 VO2 ≈ 3.5 ml/kg/min을 VDOT 40 기준으로 근사)
  return clamp(hrr * 0.91 + 0.09, 0.4, 1);
}

export function estimateMaxHr(profile: Profile): number | undefined {
  if (profile.maxHr) return profile.maxHr;
  if (profile.age) return 208 - 0.7 * profile.age; // Tanaka
  return undefined;
}

/** 러닝 한 번에서 VDOT 샘플 하나를 뽑는다. 쓸 수 없는 기록이면 null */
export function vdotSample(run: RunRecord, profile: Profile): { vdot: number; weight: number } | null {
  if (run.distanceM < 1000 || run.durationS < 300) return null;
  const pace = run.durationS / (run.distanceM / 1000);
  if (pace < 150 || pace > 1080) return null; // 2'30"보다 빠르거나 18'보다 느리면(걷기) 제외

  if (run.isRace) {
    const d = effectiveDistance(run.distanceM, run.elevationGainM, run.temperatureC);
    return { vdot: vdotFromRace(d, run.durationS), weight: 3 };
  }

  const effort: Effort = run.effort ?? 3;
  // 미친 페이스 룰렛의 짧은 전력질주는 체력을 부풀리므로 빠른 구간 샘플에서 뺀다
  // 언덕 인터벌은 느려 보여도 힘은 똑같이 들었으니 평지로 환산한 거리로 본다
  const work = run.type === 'chaos' ? [] : (run.segments ?? []).filter((s) => s.kind === 'work');
  const main = mainPortion(run);
  let samples: Array<[number, number]> = [];

  // 1) 빠른 구간 (템포·인터벌)
  if (work.length) {
    const w = sumSegs(work);
    if (w.distanceM >= 400) {
      const p = w.durationS / (effectiveDistance(work.reduce((a, s) => a + (s.flatDistanceM ?? s.distanceM), 0), 0, run.temperatureC) / 1000);
      samples.push([vo2AtVelocity(velocityFromPace(p)) / WORK_INTENSITY[effort], 1.3]);
    }
  }
  // 2) 본런 전체
  {
    const scale = run.distanceM > 0 ? main.distanceM / run.distanceM : 1;
    const d = effectiveDistance(main.distanceM, (run.elevationGainM ?? 0) * scale, run.temperatureC);
    const p = main.durationS / (d / 1000);
    let intensity = work.length || run.type === 'chaos' ? EFFORT_INTENSITY[effort] + 0.05 : EFFORT_INTENSITY[effort];
    // 심박이 있으면 심박 기반 강도와 섞는다 (심박 쪽을 더 믿음)
    const maxHr = estimateMaxHr(profile);
    const hrAvg = main.avgHr ?? run.avgHr;
    if (hrAvg && maxHr && profile.restingHr) {
      const hi = intensityFromHr(hrAvg, profile.restingHr, maxHr);
      if (hi) intensity = run.effort ? 0.4 * intensity + 0.6 * hi : hi;
    }
    // 오래 달릴수록 같은 강도에서도 지속 비율이 떨어지는 효과(심박 드리프트)를 약하게 보정
    const minutes = main.durationS / 60;
    intensity *= 1 - clamp((minutes - 40) / 400, 0, 0.08);
    samples.push([vo2AtVelocity(velocityFromPace(p)) / intensity, run.effort || hrAvg ? 1 : 0.6]);
  }
  samples = samples.filter(([v]) => Number.isFinite(v) && v > 15 && v < 85);
  if (!samples.length) return null;
  const vdot = weightedMean(samples);
  const weight = Math.max(...samples.map(([, w]) => w)) * clamp(run.durationS / 1200, 0.5, 1.2);
  return { vdot, weight };
}

function sumSegs(segs: SegmentResult[]) {
  let distanceM = 0, durationS = 0, hr = 0, hrT = 0;
  for (const s of segs) {
    distanceM += s.distanceM; durationS += s.durationS;
    if (s.avgHr) { hr += s.avgHr * s.durationS; hrT += s.durationS; }
  }
  return { distanceM, durationS, avgHr: hrT ? hr / hrT : undefined };
}

/** 워밍업·쿨다운을 뺀 본 구간 */
export function mainPortion(run: RunRecord) {
  const segs = run.segments ?? [];
  const main = segs.filter((s) => s.kind !== 'warmup' && s.kind !== 'cooldown');
  if (main.length && sumSegs(main).distanceM >= 500) return sumSegs(main);
  return { distanceM: run.distanceM, durationS: run.durationS, avgHr: run.avgHr };
}

export function zonesFromVdot(vdot: number): Zones {
  const z = {} as Zones;
  for (const k of Object.keys(ZONE_INTENSITY) as Array<keyof Zones>) {
    const [fast, slow] = ZONE_INTENSITY[k];
    z[k] = [Math.round(paceAtIntensity(vdot, fast)), Math.round(paceAtIntensity(vdot, slow))];
  }
  return z;
}

export function priorVdot(profile: Profile, now: number): { vdot: number; strength: number } {
  const r = profile.recentRace;
  if (r && r.distanceM >= 1000 && r.durationS > 0) {
    const ageDays = r.at ? (now - r.at) / DAY : 30;
    // 오래된 기록일수록 약하게, 그리고 쉬는 동안 체력이 조금 떨어졌다고 가정
    const decay = clamp(1 - Math.max(0, ageDays - 30) / 365 * 0.15, 0.8, 1);
    return { vdot: vdotFromRace(r.distanceM, r.durationS) * decay, strength: ageDays < 90 ? 2 : 1 };
  }
  return { vdot: PRIOR_VDOT[profile.level], strength: 0 };
}

export function estimateFitness(runs: RunRecord[], profile: Profile, { now }: FitnessOptions): FitnessEstimate {
  const prior = priorVdot(profile, now);
  const recent = runs.filter((r) => r.startedAt <= now && now - r.startedAt < LOOKBACK_DAYS * DAY);

  type S = { vdot: number; w: number; age: number };
  let pts: S[] = [];
  // 최근 60일 안에 대회(전력) 기록이 있으면 그게 기준. 평소 러닝은 보조 정보로만
  const hasRace = recent.some((r) => r.isRace && now - r.startedAt < 60 * DAY);
  for (const r of recent) {
    const s = vdotSample(r, profile);
    if (!s) continue;
    const age = (now - r.startedAt) / DAY;
    const w = s.weight * Math.pow(0.5, age / HALF_LIFE_DAYS) * (hasRace && !r.isRace ? 0.35 : 1);
    pts.push({ vdot: s.vdot, w, age });
  }

  // 이상치 제거 (GPS 튐, 잘못 누른 힘듦 등): 중앙값에서 3 MAD 밖
  if (pts.length >= 4) {
    const m = median(pts.map((p) => p.vdot));
    const mad = median(pts.map((p) => Math.abs(p.vdot - m))) || 1;
    pts = pts.filter((p) => Math.abs(p.vdot - m) <= 3 * mad * 1.4826);
  }

  const sumW = pts.reduce((s, p) => s + p.w, 0);
  const learned = weightedMean(pts.map((p) => [p.vdot, p.w]));
  // 내 데이터 반영 비율: 가중치 합 4(최근 기록 4~5개)면 거의 100%
  const confidence = pts.length ? clamp(1 - Math.exp(-sumW / 1.6), 0, 1) : 0;
  const priorWeight = prior.strength ? 1 - confidence * 0.7 : 1 - confidence;
  let vdot = pts.length ? learned * (1 - priorWeight) + prior.vdot * priorWeight : prior.vdot;
  if (!Number.isFinite(vdot)) vdot = prior.vdot;
  vdot = clamp(vdot, 18, 85);

  // 추세: 최근 3주 vs 그 이전 3~9주
  let trend = 0;
  const a = pts.filter((p) => p.age <= 21), b = pts.filter((p) => p.age > 21 && p.age <= 63);
  if (a.length >= 2 && b.length >= 2) {
    const va = weightedMean(a.map((p) => [p.vdot, p.w])), vb = weightedMean(b.map((p) => [p.vdot, p.w]));
    trend = clamp((va - vb) / vb, -0.2, 0.2);
  } else if (pts.length >= 4) {
    const s = [...pts].sort((x, y) => x.age - y.age);
    const h = Math.floor(s.length / 2);
    const va = weightedMean(s.slice(0, h).map((p) => [p.vdot, 1])), vb = weightedMean(s.slice(h).map((p) => [p.vdot, 1]));
    trend = clamp((va - vb) / vb, -0.2, 0.2);
  }

  const zones = zonesFromVdot(vdot);
  return {
    vdot: Math.round(vdot * 10) / 10,
    easyPace: Math.round((zones.easy[0] + zones.easy[1]) / 2),
    zones,
    confidence: Math.round(confidence * 100) / 100,
    trend: Math.round(trend * 1000) / 1000,
    source: !pts.length ? 'prior' : confidence > 0.95 && !prior.strength ? 'history' : 'blend',
    samples: pts.length,
  };
}
