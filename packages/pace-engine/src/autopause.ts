/** 신호등처럼 멈춰 서면 알아채고, 다시 움직이면 알아채는 감지기. GPS 점만 넣으면 된다 */
export interface StopFix {
  lat: number;
  lng: number;
  /** epoch ms */
  ts: number;
  /** 정확도(m) */
  acc?: number | null;
  /** 기기가 잰 속도(m/s). 모르면 null이나 음수 */
  speed?: number | null;
}

export const STOP_RULES = {
  /** 이만큼은 움직인 뒤부터 멈춤을 본다 (출발 전에 서 있거나 실내에서 멋대로 멈추지 않게) */
  armM: 15,
  /** 기기 속도가 있을 때 / 없을 때, 이만큼 가만히 있어야 멈춘 걸로 본다(초) */
  holdS: 6,
  holdNoSpeedS: 10,
  /** 그 사이 이 반경 안에만 있어야 한다. 제일 느린 걷기도 이보다는 멀리 간다 */
  radiusM: 6,
  /** 이보다 느리면 서 있는 것 */
  stillSpeed: 0.5,
  /** 이보다 빠르면 다시 움직인 것 */
  goSpeed: 1.2,
  goM: 3,
  /** 속도를 몰라도 멈춘 곳에서 이만큼 벗어나면 다시 움직인 것 */
  goFarM: 10,
  /** 점 사이가 이보다 벌어지면 신호가 끊긴 것이라 멈췄다고 하지 않는다(초) */
  maxGapS: 4,
} as const;

function dist(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.hypot(x, (b.lat - a.lat) * rad) * 6_371_000;
}
const speedOf = (f: StopFix): number | null => (f.speed != null && f.speed >= 0 ? f.speed : null);

export class StopDetector {
  private win: StopFix[] = [];
  private origin: StopFix | null = null;
  private armed = false;
  private anchor: { lat: number; lng: number } | null = null;
  private goCount = 0;

  /** 직접 일시정지했다가 다시 시작할 때: 다시 움직이기 전까지는 멈춤을 안 본다 */
  reset(): void { this.win = []; this.origin = null; this.armed = false; this.anchor = null; this.goCount = 0; }

  /** 아직 멈춤으로 정하진 않았지만 2초 넘게 서 있는 중인지 (느리다고 잔소리하지 않는 데 쓴다) */
  get still(): boolean {
    const last = this.win[this.win.length - 1];
    if (!this.armed || !last) return false;
    let since = last.ts;
    for (let i = this.win.length - 1; i >= 0; i--) {
      const v = speedOf(this.win[i]!);
      if (v === null || v >= STOP_RULES.stillSpeed) break;
      since = this.win[i]!.ts;
    }
    return last.ts - since >= 2000;
  }

  push(f: StopFix): 'stop' | 'go' | null {
    const v = speedOf(f);
    if (this.anchor) {
      const away = dist(this.anchor, f);
      const moving = (v !== null && v >= STOP_RULES.goSpeed && away >= STOP_RULES.goM) || away > Math.max(STOP_RULES.goFarM, f.acc ?? 0);
      this.goCount = moving ? this.goCount + 1 : 0;
      if (this.goCount < 2) return null;
      this.anchor = null; this.goCount = 0; this.win = [f];
      return 'go';
    }
    const prev = this.win[this.win.length - 1];
    if (prev && f.ts <= prev.ts) return null;
    if (prev && f.ts - prev.ts > STOP_RULES.maxGapS * 1000) this.win = [];
    this.win.push(f);
    this.origin ??= f;
    if (!this.armed) this.armed = dist(this.origin, f) >= STOP_RULES.armM;
    if (!this.armed) return null;

    const holdMs = (this.win.every((p) => speedOf(p) !== null) ? STOP_RULES.holdS : STOP_RULES.holdNoSpeedS) * 1000;
    // 딱 holdMs를 채우는 점까지만 남긴다
    while (this.win.length > 1 && f.ts - this.win[1]!.ts >= holdMs) this.win.shift();
    if (f.ts - this.win[0]!.ts < holdMs) return null;
    const still = this.win.every((p) => (speedOf(p) ?? 0) < STOP_RULES.stillSpeed && dist(p, f) <= STOP_RULES.radiusM);
    if (!still) return null;
    const n = this.win.length;
    this.anchor = { lat: this.win.reduce((a, p) => a + p.lat, 0) / n, lng: this.win.reduce((a, p) => a + p.lng, 0) / n };
    this.win = [];
    return 'stop';
  }
}
