import { describe, expect, it } from 'vitest';
import { DistanceMeter, type DistanceFix } from '../src';
import { rng } from './helpers';

const M = 1 / 111_195; // 위도 1m
const LNG = M / Math.cos((37.5 * Math.PI) / 180); // 북위 37.5도에서 경도 1m

interface Opts { sec: number; v?: number; speed?: 'ok' | 'none' | 'zero'; noiseM?: number; at?: (s: number) => [x: number, y: number]; seed?: number }

/** 1초마다 한 점. noiseM: 위치가 매초 흔들리는 폭(m) */
function fixes({ sec, v = 3, speed = 'ok', noiseM = 0, at = (s) => [0, s], seed = 7 }: Opts): DistanceFix[] {
  const r = rng(seed);
  const j = () => (r() * 2 - 1) * noiseM;
  return Array.from({ length: sec + 1 }, (_, t) => {
    const [x, y] = at(t * v);
    return { lat: 37.5 + (y + j()) * M, lng: 127 + (x + j()) * LNG, ts: t * 1000, acc: 8, speed: speed === 'ok' ? v : speed === 'zero' ? 0 : -1 };
  });
}
const total = (fs: DistanceFix[], m = new DistanceMeter()) => fs.reduce((a, f) => a + m.push(f), 0);
/** 실제와 몇 % 다른지 */
const off = (got: number, real: number) => Math.abs(got / real - 1) * 100;

/** 400m 트랙 한 바퀴 */
const lap = (s: number): [number, number] => {
  const R = 36.5, S = 200 - Math.PI * R, u = s % 400, half = u % 200;
  const [x, y] = half < S ? [half, -R] : [S + R * Math.sin((half - S) / R), -R * Math.cos((half - S) / R)];
  return u < 200 ? [x, y] : [S - x, -y];
};

describe('거리 재기', () => {
  it('GPS가 좌우로 흔들려도 5km가 5km로 나온다', () => {
    const fs = fixes({ sec: 1667, noiseM: 3 });
    expect(off(total(fs), 5001)).toBeLessThan(0.5);
  });
  it('기기 속도가 없어도 흔들림을 거의 안 센다', () => {
    const fs = fixes({ sec: 1667, noiseM: 3, speed: 'none' });
    expect(off(total(fs), 5001)).toBeLessThan(2);
    const m = (a: DistanceFix, b: DistanceFix) => Math.hypot((b.lat - a.lat) / M, (b.lng - a.lng) / LNG);
    const raw = fs.slice(1).reduce((a, f, i) => a + m(fs[i]!, f), 0);
    expect(off(raw, 5001)).toBeGreaterThan(20); // 점 사이를 그냥 더하면 이만큼 틀린다
  });
  it('트랙 열 바퀴를 돌아도 4km', () => {
    for (const speed of ['ok', 'none'] as const) {
      expect(off(total(fixes({ sec: 1334, at: lap, noiseM: 2, speed })), 4002)).toBeLessThan(2);
    }
  });
  it('걷기처럼 느려도 맞는다', () => {
    expect(off(total(fixes({ sec: 1000, v: 1.2, noiseM: 3 })), 1200)).toBeLessThan(1);
  });
  it('서 있으면 안 늘어난다', () => {
    expect(total(fixes({ sec: 300, v: 0, noiseM: 3 }))).toBe(0);
    expect(total(fixes({ sec: 300, v: 0, noiseM: 1, speed: 'none' }))).toBeLessThan(10);
  });
  it('뛰는데 속도를 0이라고 하는 폰도 거리가 나온다', () => {
    expect(off(total(fixes({ sec: 600, speed: 'zero', noiseM: 2 })), 1800)).toBeLessThan(2);
  });
  it('위치가 60m 튀었다 돌아와도 안 늘어난다', () => {
    for (const speed of ['ok', 'none'] as const) {
      const fs = fixes({ sec: 600, speed });
      for (let i = 300; i < 308; i++) fs[i]!.lng += 60 * LNG;
      expect(off(total(fs), 1800)).toBeLessThan(1.5);
    }
  });
  it('기기 속도가 잠깐 튀거나 빠져도 괜찮다', () => {
    const fs = fixes({ sec: 600 });
    fs[100]!.speed = 10; fs[200]!.speed = -1; fs[201]!.speed = null; fs[300]!.speed = 40;
    expect(off(total(fs), 1800)).toBeLessThan(0.5);
  });
  it('터널에서 신호가 끊기면 그 사이를 직선으로 잇는다', () => {
    const fs = fixes({ sec: 600 }).filter((_, t) => t < 200 || t > 240);
    expect(off(total(fs), 1800)).toBeLessThan(0.5);
  });
  it('끊겼다가 말도 안 되게 먼 곳에서 잡히면 안 센다', () => {
    const m = new DistanceMeter();
    m.push({ lat: 37.5, lng: 127, ts: 0, acc: 5, speed: 3 });
    expect(m.push({ lat: 37.51, lng: 127, ts: 20_000, acc: 5, speed: 3 })).toBe(0);
  });
  it('일시정지한 동안 옮겨 간 거리는 안 센다', () => {
    const m = new DistanceMeter();
    const fs = fixes({ sec: 300 });
    const a = total(fs.slice(0, 101), m);
    m.breakTrack();
    expect(a + total(fs.slice(200), m)).toBeCloseTo(600, 0);
  });
  it('같은 점이 또 오거나 옛날 점이 늦게 와도 그대로', () => {
    const m = new DistanceMeter();
    const fs = fixes({ sec: 10 });
    total(fs, m);
    expect(m.push(fs[10]!)).toBe(0);
    expect(m.push(fs[5]!)).toBe(0);
  });
});
