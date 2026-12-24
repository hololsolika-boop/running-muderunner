import { describe, expect, it } from 'vitest';
import { LiveCoach, toMiles } from '../src/coach';
import { planToday } from '../src/planner';
import type { Profile } from '../src/types';
import { formatDistance, formatPace, spokenPace } from '../src/util';
import { NOW, run, simulate } from './helpers';

const us: Profile = { level: 'intermediate', goal: '10k', daysPerWeek: 4, unit: 'mi' };

describe('마일 단위', () => {
  it('거리와 페이스를 바꿔 보여 준다', () => {
    expect(formatDistance(1609.344, 'mi')).toBe('1.00');
    expect(formatPace(360, 'mi')).toBe(`9'39"`);
    expect(formatPace(360)).toBe(`6'00"`);
    expect(spokenPace(360, 'mi')).toBe('9분 39초');
  });
  it("대사의 '킬로'는 '마일'로", () => {
    expect(toMiles('첫 1킬로가 제일 어려워. 1킬로는 1킬로야. 쉬어 가는 킬로라고 치자.')).toBe('첫 1마일이 제일 어려워. 1마일은 1마일이야. 쉬어 가는 마일이라고 치자.');
  });
  it('1마일마다 끊고, 킬로라고 말하지 않는다', () => {
    const plan = planToday([2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3)), us, { now: NOW, weekday: 3, forceType: 'easy' });
    const coach = new LiveCoach(plan, { profile: us });
    const cues = coach.start();
    for (const s of simulate(plan, () => 380)) cues.push(...coach.push(s));
    const splits = cues.filter((c) => c.type === 'split');
    expect(splits.length).toBe(Math.floor(plan.totalDistanceM / 1609.344));
    for (const c of cues) expect(c.text).not.toMatch(/킬로|\/km/);
    const rec = coach.toRunRecord({ id: 'a', startedAt: NOW });
    expect(rec.splitUnit).toBe('mi');
    expect(rec.splits![0]!).toBeCloseTo(612, -1);
  });
});
