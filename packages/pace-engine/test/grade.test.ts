import { describe, expect, it } from 'vitest';

import { LiveCoach } from '../src/coach';
import { altitudeFromPressure, AltitudeTrack, climb, GradeMeter, paceBand, paceFactor, type AltSource } from '../src/grade';
import type { Plan, PlanSegment, Sample } from '../src/types';
import { planToday } from '../src/planner';
import { vdotSample } from '../src/fitness';
import { NOW, rng } from './helpers';

const PROFILE = { level: 'intermediate', goal: '10k', daysPerWeek: 4 } as const;

function flatPlan(meters: number, pace = 360, seg: Partial<PlanSegment> = {}): Plan {
  const base = planToday([], PROFILE, { now: NOW });
  return { ...base, mode: undefined, segments: [{ kind: 'steady', label: '본런', distanceM: meters, pace, tolerance: 10, ...seg }], totalDistanceM: meters };
}

/** 고도 함수와 페이스 함수로 1초 간격 샘플 */
function hillRun(meters: number, altAt: (d: number) => number, paceAt: (d: number) => number, o: { noise?: number; source?: AltSource } = {}): Sample[] {
  const r = rng(11);
  const out: Sample[] = [{ t: 0, d: 0, alt: altAt(0), altSource: o.source ?? 'baro' }];
  let d = 0;
  for (let t = 1; d < meters + 5; t++) {
    d += 1000 / paceAt(d);
    out.push({ t, d, alt: altAt(d) + (r() - 0.5) * 2 * (o.noise ?? 0.15), altSource: o.source ?? 'baro' });
  }
  return out;
}
/** 400m부터 400m 동안 grade, 나머지는 평지 */
const hill = (grade: number) => (d: number) => Math.min(400, Math.max(0, d - 400)) * grade;
const on = (d: number) => d > 400 && d < 800;
const play = (plan: Plan, samples: Sample[], hills = true) => {
  const coach = new LiveCoach(plan, { profile: PROFILE, hills });
  return { coach, cues: [...coach.start(), ...samples.flatMap((s) => coach.push(s))] };
};
const nags = (cues: Array<{ type: string }>, type: string) => cues.filter((c) => c.type === type).length;

describe('경사별 페이스', () => {
  it('평지는 그대로, 오르막은 가파를수록 느리게, 내리막은 -9%에서 제일 빠르고 -18%면 평지와 같다', () => {
    expect(paceFactor(0)).toBe(1);
    expect(paceFactor(0.05)).toBeCloseTo(1.17, 1);
    expect(paceFactor(0.1)).toBeGreaterThan(1.4);
    expect(paceFactor(-0.09)).toBeCloseTo(0.88, 2);
    expect(paceFactor(-0.18)).toBeCloseTo(1, 2);
    for (let g = 0; g < 0.24; g += 0.01) expect(paceFactor(g + 0.01)).toBeGreaterThan(paceFactor(g));
  });

  it('내리막이어도 목표보다 빨리 뛰라고는 하지 않는다', () => {
    for (const g of [-0.02, -0.05, -0.1, -0.2]) {
      expect(paceBand(360, g).slow).toBe(360);
      expect(paceBand(360, g).fast).toBeLessThanOrEqual(360);
    }
  });
});

describe('경사 재기', () => {
  const measure = (grade: number, noise: number, source: AltSource) => {
    const m = new GradeMeter();
    const gs: number[] = [];
    for (const s of hillRun(600, (d) => d * grade, () => 330, { noise, source })) { m.push(s.d, s.alt, source); if (s.d > 200) gs.push(m.grade); }
    return gs;
  };
  it('기압계는 5% 언덕을 1%p 안으로 잰다', () => {
    for (const g of measure(0.05, 0.2, 'baro')) expect(Math.abs(g - 0.05)).toBeLessThan(0.01);
  });
  it('평지에서 GPS 고도가 ±3m 흔들려도 언덕으로 착각하지 않는다', () => {
    expect(Math.max(...measure(0, 3, 'gps').map(Math.abs))).toBeLessThan(0.03);
  });
  it('고도가 툭 튀거나(20m) 측정 방법이 바뀌면 처음부터 다시 잰다', () => {
    const m = new GradeMeter();
    for (let d = 0; d <= 200; d += 3) m.push(d, d > 100 ? 20 : 0, 'baro');
    expect(m.grade).toBe(0);
    m.push(203, 500, 'gps');
    expect(m.grade).toBe(0);
  });
});

describe('고도 잇기', () => {
  it('기압계가 끊기면 GPS로 넘어가되 높이가 튀지 않는다', () => {
    const a = new AltitudeTrack();
    a.onBaro(0, 0);
    expect(a.at(50, 0)).toEqual({ alt: 50, source: 'baro' });
    a.onBaro(4, 1000);
    expect(a.at(47, 1000)!.alt).toBe(54);
    expect(a.at(61, 9000)).toEqual({ alt: 54, source: 'gps' });
    expect(a.at(63, 10_000)!.alt).toBe(56);
    expect(new AltitudeTrack().at(null, 0)).toBeNull();
  });
  it('기압 1hPa는 약 8m', () => {
    expect(altitudeFromPressure(1012.25) - altitudeFromPressure(1013.25)).toBeCloseTo(8.3, 0);
  });
  it('작은 흔들림은 빼고 오르막과 내리막을 따로 더한다', () => {
    expect(climb([10, 11, 9, 10, 20, undefined, 19, 5], 3)).toEqual({ gainM: 10, lossM: 15 });
  });
});

describe('언덕에서 코치', () => {
  it('5% 오르막에서 힘을 맞춰 느려지면 느리다고 하지 않는다 (경사를 끄면 한다)', () => {
    const samples = hillRun(1500, hill(0.05), (d) => (on(d) ? 360 * 1.15 : 360));
    expect(nags(play(flatPlan(1500), samples).cues, 'too_slow')).toBe(0);
    expect(nags(play(flatPlan(1500), samples, false).cues, 'too_slow')).toBeGreaterThan(3);
  });

  it('오르막에서도 너무 느리면 알려 주고, 평지 페이스로 밀어붙이면 늦추라고 한다', () => {
    expect(nags(play(flatPlan(1500), hillRun(1500, hill(0.06), (d) => (on(d) ? 560 : 360))).cues, 'too_slow')).toBeGreaterThan(0);
    expect(nags(play(flatPlan(1500), hillRun(1500, hill(0.08), () => 360)).cues, 'too_fast')).toBeGreaterThan(0);
  });

  it('내리막에서 자연스럽게 빨라지는 건 안 말린다', () => {
    const samples = hillRun(1500, hill(-0.06), (d) => (on(d) ? 360 * 0.92 : 360));
    expect(nags(play(flatPlan(1500), samples).cues, 'too_fast')).toBe(0);
    expect(nags(play(flatPlan(1500), samples, false).cues, 'too_fast')).toBeGreaterThan(0);
  });

  it('오르막 시작과 끝, 내리막 시작에 한 번씩 말하고, 오르막엔 늦춘 목표를 알려 준다', () => {
    const kinds = (g: number) => play(flatPlan(1500), hillRun(1500, hill(g), (d) => (on(d) ? 360 * paceFactor(g) : 360))).cues.filter((c) => c.type === 'hill');
    const up = kinds(0.05);
    expect(up.map((c) => c.data!.kind)).toEqual(['hill_up', 'hill_top']);
    expect(up[0]!.text).toMatch(/목표 6분 \d+초\.$/);
    expect(up[1]!.text).toMatch(/목표 6분\.$/);
    expect(kinds(-0.05).map((c) => c.data!.kind)).toEqual(['hill_down']);
    expect(kinds(0)).toEqual([]);
  });

  it('잔잔한 오르내림이 이어져도 언덕 안내는 1분에 한 번을 안 넘는다', () => {
    const cues = play(flatPlan(4000), hillRun(4000, (d) => 6 * Math.sin(d / 40), () => 360)).cues.filter((c) => c.type === 'hill' && c.data!.kind !== 'hill_top');
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.t - cues[i - 1]!.t).toBeGreaterThanOrEqual(60);
  });

  it('결과: 언덕에서 느려진 만큼은 점수를 안 깎고, 체력도 낮게 보지 않는다', () => {
    const plan = flatPlan(1500, 300, { kind: 'work' });
    const samples = hillRun(1500, (d) => d * 0.05, () => 300 * 1.16);
    const a = play(plan, samples).coach, b = play(plan, samples, false).coach;
    expect(a.report().compliance).toBeGreaterThan(90);
    expect(b.report().compliance).toBeLessThan(50);
    expect(a.report().segments[0]!.hillTargetPace).toBeGreaterThan(330);
    const rec = (c: LiveCoach) => vdotSample({ ...c.toRunRecord({ id: 'x', startedAt: NOW, effort: 4 }), type: 'interval' }, PROFILE)!.vdot;
    expect(rec(a)).toBeGreaterThan(rec(b));
  });

  it('고도가 없으면 예전과 똑같다', () => {
    const samples = hillRun(1500, hill(0.05), (d) => (on(d) ? 420 : 360)).map(({ t, d }) => ({ t, d }));
    const strip = (x: ReturnType<typeof play>) => [x.cues.map((c) => c.text), x.coach.report(), x.coach.toRunRecord({ id: 'x', startedAt: NOW })];
    expect(strip(play(flatPlan(1500), samples))).toEqual(strip(play(flatPlan(1500), samples, false)));
  });

  it('일시정지한 사이 고도가 바뀌어도 언덕으로 안 본다', () => {
    const coach = new LiveCoach(flatPlan(3000));
    const s = hillRun(1000, () => 0, () => 360, { noise: 0 });
    s.slice(0, 200).forEach((x) => coach.push(x));
    coach.breakTrack();
    const cues = s.slice(200).flatMap((x) => coach.push({ ...x, alt: 3.5 }));
    expect(cues.filter((c) => c.type === 'hill')).toEqual([]);
    expect(coach.state().grade).toBe(0);
  });
});
