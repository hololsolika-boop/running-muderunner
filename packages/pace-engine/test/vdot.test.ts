import { describe, expect, it } from 'vitest';
import { intensityOfPace, paceAtIntensity, predictRaceTime, vdotFromRace } from '../src/vdot';
import { zonesFromVdot } from '../src/fitness';

// 기준값: Daniels' Running Formula VDOT 표
describe('VDOT 공식', () => {
  it('5km 20:00 ≈ VDOT 50, 10km 50:03 ≈ VDOT 40', () => {
    expect(vdotFromRace(5000, 1200)).toBeCloseTo(49.8, 0);
    expect(vdotFromRace(10000, 3003)).toBeCloseTo(40, 0);
  });

  it('VDOT 40의 풀코스 예상은 약 3시간 49분', () => {
    expect(predictRaceTime(40, 42195) / 60).toBeGreaterThan(226);
    expect(predictRaceTime(40, 42195) / 60).toBeLessThan(232);
  });

  it('예상 기록과 VDOT 계산은 서로 역함수', () => {
    for (const v of [30, 42, 60]) for (const d of [5000, 21097]) {
      expect(vdotFromRace(d, predictRaceTime(v, d))).toBeCloseTo(v, 2);
    }
  });

  it('VDOT 50 존이 Daniels 표와 맞음 (T 4\'15", I 3\'55", E 5\'07"~5\'38")', () => {
    const z = zonesFromVdot(50);
    expect(Math.abs((z.threshold[0] + z.threshold[1]) / 2 - 255)).toBeLessThan(6);
    expect(Math.abs((z.interval[0] + z.interval[1]) / 2 - 235)).toBeLessThan(6);
    expect(Math.abs(z.easy[0] - 307)).toBeLessThan(8);
    expect(Math.abs(z.easy[1] - 338)).toBeLessThan(8);
  });

  it('강도↔페이스 변환이 일관됨', () => {
    const p = paceAtIntensity(45, 0.75);
    expect(intensityOfPace(45, p)).toBeCloseTo(0.75, 4);
  });
});
