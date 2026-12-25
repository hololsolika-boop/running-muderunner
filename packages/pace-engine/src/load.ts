import type { Effort, LoadState, RunRecord, SessionType } from './types';
import { DAY, HOUR, clamp } from './util';

/** 힘듦(1~5) → Foster CR-10 세션 RPE */
export const EFFORT_TO_RPE: Record<Effort, number> = { 1: 2, 2: 3, 3: 5, 4: 7, 5: 9 };
const DEFAULT_RPE: Record<SessionType, number> = { easy: 4, recovery: 3, long: 5, tempo: 7, interval: 8, progression: 6, chaos: 7, free: 4, rest: 0 };

export const isHard = (r: RunRecord): boolean =>
  r.type === 'tempo' || r.type === 'interval' || r.type === 'chaos' || !!r.isRace || (r.effort ?? 0) >= 4;

/** 세션 부하 = 시간(분) × RPE (Foster의 session-RPE) */
export function sessionLoad(r: RunRecord): number {
  const rpe = r.effort ? EFFORT_TO_RPE[r.effort] : DEFAULT_RPE[r.type];
  return (r.durationS / 60) * rpe;
}

export function computeLoad(runs: RunRecord[], now: number): LoadState {
  const past = runs.filter((r) => r.startedAt <= now).sort((a, b) => a.startedAt - b.startedAt);
  // 하루 단위 부하 (최근 56일)
  const days = 56;
  const daily = new Array<number>(days).fill(0);
  for (const r of past) {
    const ago = Math.floor((now - r.startedAt) / DAY);
    if (ago < days) daily[days - 1 - ago]! += sessionLoad(r);
  }
  // EWMA (Williams et al. 2017): 급성 7일, 만성 28일
  const la = 2 / (7 + 1), lc = 2 / (28 + 1);
  let acute = 0, chronic = 0;
  for (const x of daily) {
    acute = x * la + acute * (1 - la);
    chronic = x * lc + chronic * (1 - lc);
  }
  const hasHistory = chronic > 1;
  const acwr = hasHistory ? acute / chronic : 1;
  const form = chronic - acute;

  const last = past[past.length - 1];
  const lastHard = [...past].reverse().find(isHard);
  const hoursSinceLastRun = last ? (now - last.startedAt - last.durationS * 1000) / HOUR : Infinity;
  const hoursSinceLastHard = lastHard ? (now - lastHard.startedAt) / HOUR : Infinity;

  const sumDist = (from: number, to: number) =>
    past.filter((r) => now - r.startedAt >= from * DAY && now - r.startedAt < to * DAY).reduce((s, r) => s + r.distanceM, 0);

  // 컨디션 점수: 설명 가능한 규칙 합
  let readiness = 75;
  if (hasHistory) {
    if (acwr > 1.3) readiness -= (acwr - 1.3) * 90;
    if (acwr < 0.8) readiness += 6;
    readiness += clamp(form / Math.max(chronic, 10), -1, 1) * 12;
  }
  if (last) {
    const e = last.effort ?? (isHard(last) ? 4 : 3);
    if (hoursSinceLastRun < 16) readiness -= 12;
    if (e === 5 && hoursSinceLastRun < 48) readiness -= 22;
    else if (e === 4 && hoursSinceLastRun < 36) readiness -= 12;
    if (hoursSinceLastRun > 60) readiness += 8;
  }
  readiness = Math.round(clamp(readiness, 0, 100));

  return {
    acute: Math.round(acute * 10) / 10,
    chronic: Math.round(chronic * 10) / 10,
    acwr: Math.round(acwr * 100) / 100,
    form: Math.round(form * 10) / 10,
    readiness,
    weekDistanceM: sumDist(0, 7),
    lastWeekDistanceM: sumDist(7, 14),
    hoursSinceLastRun: Math.round(hoursSinceLastRun * 10) / 10,
    hoursSinceLastHard: Math.round(hoursSinceLastHard * 10) / 10,
  };
}
