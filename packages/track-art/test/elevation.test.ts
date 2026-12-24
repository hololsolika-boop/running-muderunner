import { describe, expect, it } from 'vitest';

import { elevationProfile } from '../src/elevation';

/** 북쪽으로 2m씩 가는 트랙 */
const line = (n: number, alt?: (i: number) => number, from = 0) => Array.from({ length: n }, (_, i) => ({ lat: 37.5 + ((from + i) * 2) / 111_195, lng: 127, alt: alt?.(i) }));

describe('고도 그래프', () => {
  it('거리별 고도를 순서대로 주고, 언덕 높이를 살린다', () => {
    const p = elevationProfile([line(501, (i) => 20 + i * 0.1)])!;
    expect(p).toHaveLength(60);
    expect(p[0]!.alt).toBeCloseTo(20.4, 0);
    expect(p[59]!.alt).toBeCloseTo(69.6, 0);
    expect(p[59]!.d).toBeGreaterThan(980);
    expect(p.every((x, i) => !i || x.d > p[i - 1]!.d)).toBe(true);
  });

  it('일시정지 사이에 이동한 거리는 빼고, 고도가 없거나 짧으면 null', () => {
    const p = elevationProfile([line(201, () => 10), line(201, () => 10, 5000)])!;
    expect(p[p.length - 1]!.d).toBeLessThan(805);
    expect(elevationProfile([line(500)])).toBeNull();
    expect(elevationProfile([line(50, () => 1)])).toBeNull();
  });
});
