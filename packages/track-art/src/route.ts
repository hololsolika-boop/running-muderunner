/**
 * 실제 GPS 트랙을 스티커용 SVG 경로로 바꾼다.
 *
 * - 북쪽이 위인 진짜 모양 그대로 (돌리거나 늘리지 않음). 그래서 트랙마다 모양이 다르다.
 * - 위도에 따라 경도 1도의 길이가 달라서, 미터 단위로 펴서(등장방형 투영) 가로세로 비율을 지킨다.
 *   러닝 한 번(수 km) 범위에선 이 근사의 오차가 눈에 안 보인다.
 * - GPS 잔떨림은 Douglas–Peucker로 덜어내고, 꺾이는 점은 2차 곡선으로 부드럽게 잇는다.
 * - 일시정지로 끊긴 구간은 각각 따로 그리고, 끊긴 사이는 점선으로 잇는다.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Pt {
  x: number;
  y: number;
}

export interface RouteArt {
  width: number;
  height: number;
  /** 구간마다 SVG path d */
  paths: string[];
  /** 일시정지로 끊긴 사이를 잇는 점선용 path d */
  gaps: string[];
  start: Pt;
  end: Pt;
  /** 실제 크기(미터) */
  extentM: { w: number; h: number };
  /** 출발점과 도착점이 가까워서 한 바퀴 돈 모양인지 */
  loop: boolean;
}

export interface RouteArtOptions {
  width: number;
  height: number;
  /** 선 두께와 끝 점이 잘리지 않게 남길 여백(px) */
  padding?: number;
  /** 잔떨림 제거 강도: 전체 크기 대비 비율 */
  simplify?: number;
  /** 이보다 작은 트랙(m)은 이 크기로 보고 그린다. 제자리 몇 걸음이 화면 가득 차지 않게 */
  minSpanM?: number;
}

const R = 6_371_000;
const RAD = Math.PI / 180;

/** 위경도 → 미터 평면 (x: 동쪽, y: 남쪽이 +, SVG 좌표와 같은 방향) */
export function projectMeters(track: LatLng[][]): Pt[][] {
  const all = track.flat().filter(valid);
  if (all.length === 0) return [];
  const lat0 = all.reduce((s, p) => s + p.lat, 0) / all.length;
  const lng0 = all.reduce((s, p) => s + p.lng, 0) / all.length;
  const kx = Math.cos(lat0 * RAD) * R * RAD;
  const ky = R * RAD;
  return track.map((seg) => seg.filter(valid).map((p) => ({ x: (p.lng - lng0) * kx, y: -(p.lat - lat0) * ky })));
}

function valid(p: LatLng): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

/** Douglas–Peucker. 처음과 끝 점은 항상 남긴다 */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 2 || eps <= 0) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1;
    let bestD = eps;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i]!, pts[a]!, pts[b]!);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const xy = (p: Pt) => `${r1(p.x)} ${r1(p.y)}`;

/** 점들을 지나는 부드러운 SVG path. 꺾이는 점마다 앞뒤 중점 사이를 2차 곡선으로 잇는다 */
export function smoothPath(pts: Pt[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${xy(pts[0]!)}`;
  if (pts.length === 2) return `M${xy(pts[0]!)}L${xy(pts[1]!)}`;
  const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  let d = `M${xy(pts[0]!)}L${xy(mid(pts[0]!, pts[1]!))}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${xy(pts[i]!)} ${xy(mid(pts[i]!, pts[i + 1]!))}`;
  d += `L${xy(pts.at(-1)!)}`;
  return d;
}

/** 트랙을 width×height 상자 안에 비율 그대로 맞춰 그린 결과. 그릴 게 없으면(점 2개 미만) null */
export function routeArt(track: LatLng[][], opts: RouteArtOptions): RouteArt | null {
  const { width, height } = opts;
  const pad = opts.padding ?? 16;
  const minSpan = opts.minSpanM ?? 60;
  const segs = projectMeters(track).map(dedupe).filter((s) => s.length >= 2);
  if (segs.length === 0) return null;

  const all = segs.flat();
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const w = maxX - minX;
  const h = maxY - minY;
  const span = Math.max(w, h);

  const eps = Math.max(span, minSpan) * (opts.simplify ?? 0.004);
  const simple = segs.map((s) => simplify(s, eps));

  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  let scale = Math.min(innerW / Math.max(w, 1e-6), innerH / Math.max(h, 1e-6));
  scale = Math.min(scale, Math.min(innerW, innerH) / minSpan);
  const ox = width / 2 - ((minX + maxX) / 2) * scale;
  const oy = height / 2 - ((minY + maxY) / 2) * scale;
  const fit = (p: Pt): Pt => ({ x: p.x * scale + ox, y: p.y * scale + oy });
  const drawn = simple.map((s) => s.map(fit));

  const gaps: string[] = [];
  for (let i = 1; i < drawn.length; i++) {
    const a = drawn[i - 1]!.at(-1)!;
    const b = drawn[i]![0]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) > 1) gaps.push(`M${xy(a)}L${xy(b)}`);
  }

  const first = all[0]!;
  const last = all.at(-1)!;
  const closeM = Math.hypot(first.x - last.x, first.y - last.y);

  return {
    width,
    height,
    paths: drawn.map(smoothPath),
    gaps,
    start: round(drawn[0]![0]!),
    end: round(drawn.at(-1)!.at(-1)!),
    extentM: { w: Math.round(w), h: Math.round(h) },
    loop: span >= minSpan && closeM < Math.max(80, span * 0.12),
  };
}

function round(p: Pt): Pt {
  return { x: r1(p.x), y: r1(p.y) };
}

/** 같은 자리 연속 점 제거 (정지 중 GPS 점 무더기) */
function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q = out.at(-1);
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= 0.5) out.push(p);
  }
  return out;
}

/** 스티커 상자 비율을 트랙 모양에 맞춰 고른다: 가로로 긴 코스는 납작하게, 세로로 긴 코스는 길쭉하게 */
export function routeBox(track: LatLng[][], width: number, minH: number, maxH: number): number {
  const all = projectMeters(track).flat();
  if (all.length < 2) return minH;
  const w = Math.max(...all.map((p) => p.x)) - Math.min(...all.map((p) => p.x));
  const h = Math.max(...all.map((p) => p.y)) - Math.min(...all.map((p) => p.y));
  if (w <= 0) return maxH;
  return Math.round(Math.max(minH, Math.min(maxH, width * (h / w))));
}
