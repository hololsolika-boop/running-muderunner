import { describe, expect, it } from 'vitest';

import { projectMeters, routeArt, routeBox, simplify, smoothPath, type LatLng } from '../src/route';

/** 서울 여의도 근처를 기준으로 미터 단위 오프셋 → 위경도 */
const LAT0 = 37.5285;
const LNG0 = 126.9326;
const at = (eastM: number, northM: number): LatLng => ({
  lat: LAT0 + northM / 111_195,
  lng: LNG0 + eastM / (111_195 * Math.cos((LAT0 * Math.PI) / 180)),
});

function loop(radius: number, n = 120): LatLng[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return at(Math.cos(a) * radius, Math.sin(a) * radius);
  });
}

const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('projectMeters', () => {
  it('위경도를 미터로 펴고 북쪽이 위(y가 작음)가 되게 한다', () => {
    const [seg] = projectMeters([[at(0, 0), at(1000, 0), at(1000, 500)]]);
    const [a, b, c] = seg!;
    expect(b!.x - a!.x).toBeCloseTo(1000, -1);
    expect(c!.y).toBeLessThan(b!.y);
    expect(b!.y - c!.y).toBeCloseTo(500, -1);
  });

  it('이상한 좌표는 버린다', () => {
    const [seg] = projectMeters([[at(0, 0), { lat: NaN, lng: 1 }, { lat: 200, lng: 0 }, at(10, 10)]]);
    expect(seg).toHaveLength(2);
  });
});

describe('simplify', () => {
  it('직선 위 잔떨림 점은 지우고 꺾이는 점은 남긴다', () => {
    const pts = [
      { x: 0, y: 0 }, { x: 10, y: 0.3 }, { x: 20, y: -0.2 }, { x: 30, y: 0 },
      { x: 30, y: 30 },
    ];
    const out = simplify(pts, 1);
    expect(out).toEqual([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }]);
  });
});

describe('smoothPath', () => {
  it('처음 점에서 시작해 마지막 점에서 끝난다', () => {
    const d = smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }]);
    expect(d.startsWith('M0 0')).toBe(true);
    expect(d.endsWith('L20 10')).toBe(true);
    expect(d).toContain('Q');
  });
});

describe('routeArt', () => {
  it('점이 모자라면 null (러닝머신 등)', () => {
    expect(routeArt([], { width: 300, height: 300 })).toBeNull();
    expect(routeArt([[at(0, 0)]], { width: 300, height: 300 })).toBeNull();
  });

  it('모든 좌표가 여백 안쪽 상자에 들어간다', () => {
    const track = [[at(0, 0), at(3000, 200), at(2500, 1800), at(-400, 900)]];
    const art = routeArt(track, { width: 300, height: 200, padding: 20 })!;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const d of art.paths) {
      const n = nums(d);
      for (let i = 0; i < n.length; i += 2) { xs.push(n[i]!); ys.push(n[i + 1]!); }
    }
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(19.9);
    expect(Math.max(...xs)).toBeLessThanOrEqual(280.1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(19.9);
    expect(Math.max(...ys)).toBeLessThanOrEqual(180.1);
  });

  it('가로세로 비율을 지킨다: 동서로 긴 코스는 납작하게 그려진다', () => {
    const art = routeArt([[at(0, 0), at(4000, 0), at(4000, 1000)]], { width: 400, height: 400, padding: 0 })!;
    const n = nums(art.paths[0]!);
    const xs = n.filter((_, i) => i % 2 === 0);
    const ys = n.filter((_, i) => i % 2 === 1);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBeCloseTo(400, 0);
    expect(w / h).toBeCloseTo(4, 0);
  });

  it('트랙마다 다른 모양이 나온다', () => {
    const a = routeArt([loop(800)], { width: 300, height: 300 })!;
    const b = routeArt([[at(0, 0), at(2000, 0), at(2000, 2000), at(0, 2000)]], { width: 300, height: 300 })!;
    const c = routeArt([[at(0, 0), at(500, 1500), at(1000, 0), at(1500, 1500)]], { width: 300, height: 300 })!;
    expect(new Set([a.paths[0], b.paths[0], c.paths[0]]).size).toBe(3);
  });

  it('한 바퀴 돌아오면 loop, 편도면 아님', () => {
    expect(routeArt([loop(800)], { width: 300, height: 300 })!.loop).toBe(true);
    expect(routeArt([[at(0, 0), at(3000, 0)]], { width: 300, height: 300 })!.loop).toBe(false);
  });

  it('일시정지로 끊긴 구간은 따로 그리고 사이를 점선으로 잇는다', () => {
    const art = routeArt([[at(0, 0), at(1000, 0)], [at(1100, 50), at(1100, 1000)]], { width: 300, height: 300 })!;
    expect(art.paths).toHaveLength(2);
    expect(art.gaps).toHaveLength(1);
  });

  it('제자리 몇 걸음은 화면 가득 확대하지 않는다', () => {
    const art = routeArt([[at(0, 0), at(5, 3), at(2, 6)]], { width: 300, height: 300, padding: 0, minSpanM: 60 })!;
    const n = nums(art.paths[0]!);
    const xs = n.filter((_, i) => i % 2 === 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(40);
  });

  it('GPS 점이 수천 개여도 경로 문자열은 적당한 크기로 줄어든다', () => {
    const noisy = loop(1000, 4000).map((p, i) => ({ lat: p.lat + ((i * 7919) % 11 - 5) * 1e-6, lng: p.lng }));
    const art = routeArt([noisy], { width: 300, height: 300 })!;
    expect(art.paths[0]!.length).toBeLessThan(6000);
  });
});

describe('routeBox', () => {
  it('세로로 긴 코스는 상자를 높게, 가로로 긴 코스는 낮게', () => {
    expect(routeBox([[at(0, 0), at(500, 3000)]], 300, 160, 340)).toBe(340);
    expect(routeBox([[at(0, 0), at(3000, 500)]], 300, 160, 340)).toBe(160);
    expect(routeBox([], 300, 160, 340)).toBe(160);
  });
});
