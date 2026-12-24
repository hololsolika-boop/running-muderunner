/** 출발하거나 다시 뛰기 시작한 직후, 60m를 다 모으기 전에도 화면에 보여 줄 페이스. 코치의 판단에는 쓰지 않는다 */
export interface QuickFix {
  lat: number;
  lng: number;
  /** epoch ms */
  ts: number;
  /** 기기가 잰 속도(m/s). 모르면 null이나 음수 */
  speed?: number | null;
}

export const QUICK_RULES = {
  /** 기기 속도는 이만큼을 평균한다(초) */
  speedS: 4,
  /** 기기 속도가 없으면 이 시간, 이 거리는 움직여야 계산한다. 창은 최대 maxS초 */
  minS: 5,
  minM: 12,
  maxS: 10,
  /** 이보다 느리면 서 있는 것, 빠르면 GPS가 튄 것 (m/s) */
  minSpeed: 0.7,
  maxSpeed: 11,
} as const;

export class QuickPace {
  private win: QuickFix[] = [];

  push(f: QuickFix): void {
    const last = this.win[this.win.length - 1];
    if (last && f.ts <= last.ts) return;
    this.win.push(f);
    while (f.ts - this.win[0]!.ts > QUICK_RULES.maxS * 1000) this.win.shift();
  }

  /** 초/km. 서 있거나 아직 모르면 null */
  pace(): number | null {
    const last = this.win[this.win.length - 1];
    if (!last) return null;
    const recent = this.win.filter((f) => last.ts - f.ts < QUICK_RULES.speedS * 1000);
    if (recent.length >= 2 && recent.every((f) => f.speed != null && f.speed >= 0)) {
      // 서 있던 순간이 섞이면 실제보다 느리게 나오므로, 마지막으로 움직이기 시작한 뒤만 평균한다
      const still = recent.map((f) => f.speed! < QUICK_RULES.minSpeed).lastIndexOf(true);
      const moving = recent.slice(still + 1).map((f) => f.speed!);
      return moving.length >= 2 ? toPace(moving.reduce((x, v) => x + v, 0) / moving.length) : null;
    }
    // 앞쪽의 서 있던 점은 뺀다
    let i = 0;
    while (i < this.win.length - 1 && (dist(this.win[i]!, this.win[i + 1]!) * 1000) / (this.win[i + 1]!.ts - this.win[i]!.ts) < QUICK_RULES.minSpeed) i++;
    const first = this.win[i]!;
    const dt = (last.ts - first.ts) / 1000, dd = dist(first, last);
    return dt >= QUICK_RULES.minS && dd >= QUICK_RULES.minM ? toPace(dd / dt) : null;
  }
}

function toPace(v: number): number | null {
  return v >= QUICK_RULES.minSpeed && v <= QUICK_RULES.maxSpeed ? 1000 / v : null;
}

function dist(a: QuickFix, b: QuickFix): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.hypot(x, (b.lat - a.lat) * rad) * 6_371_000;
}
