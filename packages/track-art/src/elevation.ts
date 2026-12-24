/** 기록 화면의 고도 그래프용: 트랙 → 거리별 고도 */

export interface ElevationPoint { d: number; alt: number }
interface AltPoint { lat: number; lng: number; alt?: number }

/**
 * 거리(m)마다 고르게 나눈 고도. 칸마다 평균을 내서 잔떨림을 던다.
 * 일시정지로 끊긴 사이의 거리는 안 센다. 고도가 거의 없거나 너무 짧으면 null
 */
export function elevationProfile(track: AltPoint[][], bins = 60): ElevationPoint[] | null {
  const pts: ElevationPoint[] = [];
  let d = 0;
  for (const seg of track) {
    seg.forEach((p, i) => {
      if (i) d += meters(seg[i - 1]!, p);
      if (p.alt !== undefined) pts.push({ d, alt: p.alt });
    });
  }
  if (d < 200 || pts.length < 10) return null;
  const sum = Array.from({ length: bins }, () => ({ d: 0, alt: 0, n: 0 }));
  for (const p of pts) {
    const b = sum[Math.min(bins - 1, Math.floor((p.d / d) * bins))]!;
    b.d += p.d; b.alt += p.alt; b.n++;
  }
  const out = sum.filter((b) => b.n).map((b) => ({ d: b.d / b.n, alt: b.alt / b.n }));
  return out.length >= 5 ? out : null;
}

function meters(a: AltPoint, b: AltPoint): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return 6_371_000 * Math.hypot(x, (b.lat - a.lat) * rad);
}
