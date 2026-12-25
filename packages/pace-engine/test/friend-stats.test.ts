import { describe, expect, it } from 'vitest';
import { friendStats, lastRunText, monthMeters, sortFriends, versusText, weekKey, weekMeters } from '../src/friend-stats';
import { DAY } from '../src/util';
import { run } from './helpers';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const on = (time: number, km: number, pace: number, extra = {}) => ({ ...run(0, 'easy', km, pace), startedAt: time, ...extra });
const WED = at(2026, 12, 16);

describe('친구에게 보여 주는 기록', () => {
  it('주는 월요일부터, 달은 1일부터 센다', () => {
    expect(weekKey(at(2026, 12, 14, 0))).toBe('2026-12-14');
    expect(weekKey(at(2026, 12, 20, 23))).toBe('2026-12-14');
    expect(weekKey(at(2027, 1, 1))).toBe('2026-12-28');
    const s = friendStats([
      on(at(2026, 11, 30), 10, 400), on(at(2026, 12, 13), 5, 380, { paceScore: 80 }), on(at(2026, 12, 14, 6), 3, 350, { paceScore: 91 }), on(at(2026, 12, 15), 0.5, 200),
    ], WED);
    expect(s).toEqual({
      runs: 4, totalM: 18500, week: '2026-12-14', weekM: 3500, month: '2026-12', monthM: 8500, longestM: 10000,
      bestPace: 350, score: 85.5, lastRun: '2026-12-15',
    });
  });
  it('기록이 없어도 된다', () => {
    const s = friendStats([], WED);
    expect([s.runs, s.totalM, s.bestPace, s.score, s.lastRun]).toEqual([0, 0, null, null, null]);
    expect(lastRunText(s, WED)).toBe('아직 안 뛰었어요');
  });
  it('지난주에 보낸 요약은 이번 주 거리로 안 친다', () => {
    const s = friendStats([on(WED, 5, 360)], WED);
    expect([weekMeters(s, WED), monthMeters(s, WED)]).toEqual([5000, 5000]);
    expect([weekMeters(s, WED + 7 * DAY), monthMeters(s, WED + 7 * DAY)]).toEqual([0, 5000]);
    expect(monthMeters(s, WED + 20 * DAY)).toBe(0);
  });
  it('마지막 러닝은 시각이 아니라 날짜로', () => {
    const s = friendStats([on(at(2026, 12, 15, 23), 5, 360)], WED);
    expect(lastRunText(s, at(2026, 12, 15, 23))).toBe('오늘 뛰었어요');
    expect(lastRunText(s, at(2026, 12, 16, 0))).toBe('어제 뛰었어요');
    expect(lastRunText(s, at(2026, 12, 18))).toBe('3일 전에 뛰었어요');
    expect(lastRunText(s, at(2026, 12, 14))).toBe('오늘 뛰었어요');
  });
  it('비교 한 줄', () => {
    expect(versusText('민수', 0, 0)).toContain('둘 다');
    expect(versusText('민수', 8200, 5000)).toContain('민수님이 3.2km 더');
    expect(versusText('민수', 5000, 8200)).toContain('내가 3.2km 더');
    expect(versusText('민수', 5000, 5040)).toContain('동점');
  });
  it('이름순, 거리순', () => {
    const f = (name: string, km: number | null) => ({ name, stats: km === null ? null : friendStats([on(WED, km, 360)], WED) });
    const list = [f('하나', 3), f('가희', null), f('민수', 12), f('나영', 3)];
    expect(sortFriends(list, 'name').map((x) => x.name)).toEqual(['가희', '나영', '민수', '하나']);
    expect(sortFriends(list, 'distance').map((x) => x.name)).toEqual(['민수', '나영', '하나', '가희']);
  });
});
