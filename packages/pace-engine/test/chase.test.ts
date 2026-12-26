import { describe, expect, it } from 'vitest';
import { GEAR_INFO } from '../src/chaos';
import { CHASE_RULES, planChase } from '../src/chase';
import { LiveCoach } from '../src/coach';
import { runTitle } from '../src/themes';
import type { Profile, RunRecord } from '../src/types';
import { NOW, run, simulate } from './helpers';

const mid: Profile = { goal: '10k', daysPerWeek: 4 };
const plan = (seed: number, runs: RunRecord[] = [], who: 'exf' | 'exm' = 'exf') => planChase(runs, mid, { now: NOW, seed }, who);
const seeds = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);
const main = (seed: number, runs?: RunRecord[]) => plan(seed, runs).segments.slice(1, -1);

describe('전 애인 뛰어옴', () => {
  it('30분이고, 평균 2분쯤마다 1km당 2분 넘게 확 바뀐다', () => {
    let n = 0;
    for (const seed of seeds) {
      const p = plan(seed);
      expect(p.estDurationS, `${seed}`).toBe(CHASE_RULES.minutes * 60);
      const m = main(seed);
      n += m.length;
      for (let i = 1; i < m.length; i++) expect(Math.abs(m[i]!.pace - m[i - 1]!.pace), `${seed}.${i}`).toBeGreaterThanOrEqual(120);
      for (const s of m) expect(s.durationS!, `${seed}`).toBeGreaterThanOrEqual(30);
    }
    const every = (CHASE_RULES.minutes * 60 - CHASE_RULES.warmS - CHASE_RULES.coolS) / (n / seeds.length);
    expect(every).toBeGreaterThan(95);
    expect(every).toBeLessThan(130);
  });
  it('매번 다르고, 3분에서 6분으로 뚝 떨어지는 것도 나온다', () => {
    expect(new Set(seeds.map((s) => main(s).map((x) => x.gear).join())).size).toBeGreaterThan(280);
    expect(seeds.some((s) => main(s).some((x, i, all) => x.gear === 'sprint' && all[i + 1]?.gear === 'cruise'))).toBe(true);
    const sprints = seeds.filter((s) => main(s).some((x) => x.gear === 'sprint')).length;
    expect(sprints / seeds.length).toBeGreaterThan(0.8);
  });
  it('안전: 빠른 기어 뒤엔 그만큼 쉬고, 빠른 시간과 3분 횟수에 한도가 있고, 지친 날엔 3분이 없다', () => {
    const tired = [0.5, 1, 1.5, 2, 3].map((d) => run(d, 'interval', 10, 300, 5));
    for (const seed of seeds) for (const runs of [[], tired]) {
      const m = main(seed, runs);
      const total = CHASE_RULES.minutes * 60 - CHASE_RULES.warmS - CHASE_RULES.coolS;
      const hard = m.filter((s) => GEAR_INFO[s.gear!].hard);
      expect(hard.reduce((a, s) => a + s.durationS!, 0) / total, `${seed}`).toBeLessThanOrEqual(CHASE_RULES.hardShare);
      expect(m.filter((s) => s.gear === 'sprint').length, `${seed}`).toBeLessThanOrEqual(runs.length ? 0 : CHASE_RULES.sprints);
      expect(m[0]!.gear === 'sprint', `${seed}`).toBe(false);
      m.forEach((s, i) => {
        const next = m[i + 1];
        if (!GEAR_INFO[s.gear!].hard || !next) return;
        expect(GEAR_INFO[next.gear!].hard, `${seed}.${i}`).toBe(false);
        // 마지막 쉬는 구간은 쿨다운으로 이어지니 짧아도 된다
        if (i + 1 < m.length - 1) expect(next.durationS!, `${seed}.${i}`).toBeGreaterThanOrEqual(s.durationS!);
      });
    }
  });
  it('전 애인 말투로, 바뀌기 전에 예고 없이 말한다. 기록 이름도 남는다', () => {
    for (const who of ['exf', 'exm'] as const) {
      const p = plan(5, [], who);
      const coach = new LiveCoach(p, { startHour: 8 });
      const cues = coach.start();
      for (const s of simulate(p, (_, __, target) => target)) cues.push(...coach.push(s));
      expect(cues.some((c) => c.type === 'countdown')).toBe(false);
      expect(cues.filter((c) => c.type === 'segment_start')).toHaveLength(p.segments.length);
      expect(cues.every((c) => (who === 'exf' ? !!c.clips?.length : c.clips === undefined))).toBe(true);
      expect(cues.at(-1)!.type).toBe('finish');
      expect(runTitle(coach.toRunRecord({ id: 'a', startedAt: NOW }))).toBe(who === 'exf' ? '전여친 뛰어옴' : '전남친 뛰어옴');
    }
  });
});
