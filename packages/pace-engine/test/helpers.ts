import type { Effort, Plan, RunRecord, Sample, SessionType } from '../src/types';
import { DAY } from '../src/util';

export const NOW = Date.UTC(2026, 11, 16, 9, 0, 0); // 2026-12-16 수요일 09:00 UTC

let seq = 0;
export function run(daysAgo: number, type: SessionType, km: number, paceSec: number, effort?: Effort, extra: Partial<RunRecord> = {}): RunRecord {
  const distanceM = km * 1000;
  return {
    id: `r${++seq}`,
    startedAt: NOW - daysAgo * DAY,
    type,
    distanceM,
    durationS: Math.round((distanceM / 1000) * paceSec),
    effort,
    ...extra,
  };
}

/** 결정적 난수 */
export function rng(seed = 1) {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

/**
 * 가상 러너: 계획 페이스 + bias(초) + 노이즈로 달리며 1초 간격 샘플을 만든다.
 * paceFn으로 구간·시간별 페이스를 직접 정할 수도 있다.
 */
export function simulate(
  plan: Plan,
  paceFn: (segIndex: number, t: number, target: number) => number,
  opts: { dt?: number; hr?: (t: number) => number; gpsGlitchAt?: number[] } = {},
): Sample[] {
  const dt = opts.dt ?? 1;
  const out: Sample[] = [{ t: 0, d: 0 }];
  let t = 0, d = 0, acc = 0, i = 0;
  // 룰렛 구간은 시간으로, 나머지는 거리로 끝난다
  const timed = plan.mode === 'chaos';
  const bounds = plan.segments.map((s) => (acc += timed ? s.durationS! : s.distanceM));
  while ((timed ? t < plan.estDurationS + 2 : d < plan.totalDistanceM + 5) && t < 6 * 3600) {
    while (i < bounds.length - 1 && (timed ? t : d) >= bounds[i]!) i++;
    const pace = paceFn(i, t, plan.segments[i]!.pace);
    t += dt;
    d += (dt / pace) * 1000;
    const s: Sample = { t, d: Math.round(d * 10) / 10 };
    if (opts.hr) s.hr = opts.hr(t);
    if (opts.gpsGlitchAt?.includes(t)) s.d += 400; // 튐
    out.push(s);
  }
  return out;
}
