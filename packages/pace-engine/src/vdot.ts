/**
 * Jack Daniels & Gilbert의 산소섭취량 공식 (Daniels' Running Formula).
 * 속도 v는 m/분, 시간 t는 분.
 */

/** 속도 v(m/분)로 달릴 때 필요한 VO2 (ml/kg/min) */
export function vo2AtVelocity(v: number): number {
  return -4.6 + 0.182258 * v + 0.000104 * v * v;
}

/** t분 동안 지속할 수 있는 VO2max 비율 */
export function sustainableFraction(tMin: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);
}

/** 전력으로 달린 기록에서 VDOT */
export function vdotFromRace(distanceM: number, durationS: number): number {
  const tMin = durationS / 60;
  const v = distanceM / tMin;
  return vo2AtVelocity(v) / sustainableFraction(tMin);
}

/** VO2(ml/kg/min)를 내는 속도(m/분). vo2AtVelocity의 역함수 */
export function velocityAtVo2(vo2: number): number {
  const a = 0.000104, b = 0.182258, c = -4.6 - vo2;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** m/분 → 초/km */
export const paceFromVelocity = (v: number): number => 60000 / v;
/** 초/km → m/분 */
export const velocityFromPace = (pace: number): number => 60000 / pace;

/** VDOT의 일정 비율 강도로 달릴 때 페이스(초/km) */
export function paceAtIntensity(vdot: number, fraction: number): number {
  return paceFromVelocity(velocityAtVo2(vdot * fraction));
}

/** 특정 페이스가 VDOT 대비 몇 % 강도인지 */
export function intensityOfPace(vdot: number, pace: number): number {
  return vo2AtVelocity(velocityFromPace(pace)) / vdot;
}

/** VDOT로 예상 기록(초). 이분법 */
export function predictRaceTime(vdot: number, distanceM: number): number {
  let lo = distanceM / 400 * 60 * 0.5; // 아주 빠름
  let hi = distanceM / 50 * 60; // 아주 느림(걷기 수준)
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromRace(distanceM, mid) > vdot) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 존별 VDOT 대비 강도 [빠른쪽, 느린쪽]. Daniels 권장 범위를 기준으로 함 */
export const ZONE_INTENSITY = {
  recovery: [0.6, 0.55],
  easy: [0.7, 0.62],
  marathon: [0.84, 0.79],
  threshold: [0.89, 0.86],
  interval: [1.0, 0.96],
  repetition: [1.1, 1.04],
} as const;
