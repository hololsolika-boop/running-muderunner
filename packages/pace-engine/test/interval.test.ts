import { describe, expect, it } from 'vitest';
import { createPaceEngine } from '../src/engine';
import { INTERVAL, type IntervalSetup } from '../src/themes';
import type { Cue, Profile } from '../src/types';
import { NOW, run } from './helpers';

const mid: Profile = { goal: '10k', daysPerWeek: 4 };
const e = createPaceEngine(mid, [2, 4, 6, 9].map((d) => run(d, 'easy', 5, 380, 3)));
const make = (s: Partial<IntervalSetup> = {}) => e.interval({ ...INTERVAL.start, ...s }, { now: NOW });

describe('인터벌런', () => {
  it('정한 대로 짠다. 마지막엔 안 쉬고 끝난다', () => {
    const p = make({ distM: 200, restS: 60, reps: 4, pace: 270 });
    expect(p.segments.map((s) => s.kind)).toEqual(['warmup', 'work', 'jog', 'work', 'jog', 'work', 'jog', 'work', 'cooldown']);
    const work = p.segments.filter((s) => s.kind === 'work');
    expect(work.every((s) => s.distanceM === 200 && s.pace === 270 && s.durationS === undefined)).toBe(true);
    expect(p.segments.filter((s) => s.kind === 'jog').every((s) => s.durationS === 60)).toBe(true);
    expect(make({ warm: false }).segments[0]!.kind).toBe('work');
  });
  it('말이 안 되는 값은 범위 안으로 당긴다', () => {
    const p = make({ distM: 99999, restS: 0, reps: 500, pace: 10 });
    const work = p.segments.filter((s) => s.kind === 'work');
    expect([work.length, work[0]!.distanceM, work[0]!.pace, p.segments[2]!.durationS]).toEqual([INTERVAL.reps.max, INTERVAL.distM.max, INTERVAL.pace.min, INTERVAL.restS.min]);
  });
  it('쉬는 동안 가만히 서 있어도 시간이 되면 다음으로 넘어가고, 10초 전에 알려 준다', () => {
    const p = make({ distM: 400, restS: 90, reps: 3, pace: 300, warm: false });
    const coach = e.coach(p);
    let t = 0, d = 0;
    const cues: Cue[] = [...coach.start()];
    while (!coach.state().finished && t < 3000) { t++; if (coach.state().segment.kind !== 'jog') d += 1000 / 300; cues.push(...coach.push({ t, d })); }
    expect(coach.state().finished).toBe(true);
    // 400m를 2분씩 세 번, 90초씩 두 번
    expect(Math.abs(t - (3 * 120 + 2 * 90))).toBeLessThanOrEqual(4);
    expect(Math.abs(d - 1200)).toBeLessThan(10);
    const soon = cues.filter((c) => c.type === 'countdown').map((c) => c.text);
    expect(soon.some((x) => /^(9|10)초 뒤, 2번째 뛰기\./.test(x))).toBe(true);
    expect(soon.some((x) => x.includes('쉬기.'))).toBe(true);
    expect(cues.some((c) => c.type === 'segment_start' && c.text.startsWith('1분 30초 쉬기.'))).toBe(true);
  });
  it('직접 정한 페이스는 힘들어해도 안 바꾼다', () => {
    const coach = e.coach(make({ distM: 3000, reps: 2, pace: 240, warm: false }));
    const cues: Cue[] = [];
    for (let t = 1; t < 600; t++) cues.push(...coach.push({ t, d: t * (1000 / 330) }));
    expect(cues.some((c) => c.type === 'too_slow')).toBe(true);
    expect(cues.some((c) => c.type === 'adjusted')).toBe(false);
  });
});
