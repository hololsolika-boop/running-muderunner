import { tr } from './lang';
import type { RunRecord } from './types';
import { DAY, formatDistance, type Unit } from './util';

/**
 * 친구에게 보여 주는 내 기록 요약. 폰에서 계산해서 합계만 서버로 보낸다 (경로, 위치, 뛴 시각은 안 보낸다).
 * 서버 쪽 같은 모양: apps/friend-relay/src/protocol.ts
 */
export interface FriendStats {
  runs: number;
  totalM: number;
  /** weekM이 어느 주 것인지 (그 주 월요일, YYYY-MM-DD). 앱을 안 켠 친구의 지난주 거리를 이번 주로 보여 주지 않으려고 */
  week: string;
  weekM: number;
  /** monthM이 어느 달 것인지 (YYYY-MM) */
  month: string;
  monthM: number;
  longestM: number;
  /** 1km 넘게 뛴 러닝 중 제일 빠른 평균 페이스(초/km) */
  bestPace: number | null;
  /** 페이스 점수 평균 */
  score: number | null;
  /** 마지막으로 뛴 날 (YYYY-MM-DD) */
  lastRun: string | null;
}

const two = (n: number) => String(n).padStart(2, '0');
/** 폰 시간대 기준 날짜 */
export const dayKey = (at: number): string => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
export const monthKey = (at: number): string => dayKey(at).slice(0, 7);
/** 그 주 월요일 */
export const weekKey = (at: number): string => {
  const d = new Date(at);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime());
};

export function friendStats(records: readonly RunRecord[], now: number): FriendStats {
  const [week, month] = [weekKey(now), monthKey(now)];
  const sum = (rs: readonly RunRecord[]) => Math.round(rs.reduce((a, r) => a + r.distanceM, 0));
  const paces = records.filter((r) => r.distanceM >= 1000).map((r) => r.durationS / (r.distanceM / 1000));
  const scores = records.flatMap((r) => (r.paceScore === undefined ? [] : [r.paceScore]));
  return {
    runs: records.length,
    totalM: sum(records),
    week,
    weekM: sum(records.filter((r) => weekKey(r.startedAt) === week)),
    month,
    monthM: sum(records.filter((r) => monthKey(r.startedAt) === month)),
    longestM: Math.round(records.reduce((a, r) => Math.max(a, r.distanceM), 0)),
    bestPace: paces.length ? Math.round(Math.min(...paces)) : null,
    score: scores.length ? Math.round((scores.reduce((a, s) => a + s, 0) / scores.length) * 100) / 100 : null,
    lastRun: records.length ? dayKey(records.reduce((a, r) => Math.max(a, r.startedAt), 0)) : null,
  };
}

/** 이번 주·이번 달 거리. 지난 것이 남아 있으면 0 */
export const weekMeters = (s: FriendStats, now: number): number => (s.week === weekKey(now) ? s.weekM : 0);
export const monthMeters = (s: FriendStats, now: number): number => (s.month === monthKey(now) ? s.monthM : 0);

/** "오늘 뛰었어요", "3일 전에 뛰었어요" */
export function lastRunText(s: FriendStats, now: number): string {
  if (!s.lastRun) return tr('아직 안 뛰었어요', "Hasn't run yet");
  // 날짜끼리만 비교한다. 시간대가 다른 친구는 하루 앞설 수 있어서 0보다 작으면 오늘로 본다
  const days = Math.max(0, Math.round((Date.parse(dayKey(now)) - Date.parse(s.lastRun)) / DAY));
  return days === 0 ? tr('오늘 뛰었어요', "Ran today") : days === 1 ? tr('어제 뛰었어요', "Ran yesterday") : days < 60 ? tr(`${days}일 전에 뛰었어요`, `Ran ${days} days ago`) : tr(`${Math.floor(days / 30)}달 전에 뛰었어요`, `Ran ${Math.floor(days / 30)} ${Math.floor(days / 30) === 1 ? 'month' : 'months'} ago`);
}

/** 이번 주 거리로 한 줄 */
export function versusText(name: string, theirsM: number, mineM: number, unit: Unit = 'km'): string {
  if (theirsM < 10 && mineM < 10) return tr('이번 주는 둘 다 안 뛰었어요. 사이좋게 누워 있네요.', "Neither of you ran this week. Lying around together, how sweet.");
  const gap = Math.abs(theirsM - mineM);
  const far = `${formatDistance(gap, unit, 1)}${unit}`;
  if (gap < 100) return tr('이번 주는 거의 동점이에요. 한 바퀴만 더 뛰면 이겨요.', "Almost tied this week. One more lap and you win.");
  return theirsM > mineM ? tr(`이번 주는 ${name}님이 ${far} 더 뛰었어요. 지금 누워 있을 때예요?`, `${name} ran ${far} more than you this week. And you're lying down?`) : tr(`이번 주는 내가 ${far} 더 뛰었어요. 놀려도 돼요.`, `You ran ${far} more this week. Go ahead, gloat.`);
}

export type FriendSort = 'name' | 'distance';

/** 거리순은 지금까지 뛴 총 거리. 기록을 안 보여 주는 친구는 맨 뒤 */
export function sortFriends<F extends { name: string; stats: FriendStats | null }>(list: readonly F[], by: FriendSort): F[] {
  const name = (a: F, b: F) => a.name.localeCompare(b.name, 'ko');
  return [...list].sort(by === 'name' ? name : (a, b) => (b.stats?.totalM ?? -1) - (a.stats?.totalM ?? -1) || name(a, b));
}
