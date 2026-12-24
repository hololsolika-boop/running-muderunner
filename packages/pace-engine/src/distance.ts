/**
 * GPS 점으로 달린 거리를 잰다.
 *
 * 점과 점 사이를 그대로 더하면 GPS가 좌우로 흔들린 지그재그까지 거리로 들어가서 실제보다 길게 나온다. 그래서
 * 1) 기기 속도가 있으면 속도 × 시간으로 잰다. 기기 속도는 위성 전파의 도플러로 재서, 위치가 몇 m 밀려도 거의 안 흔들린다.
 * 2) 기기 속도가 없으면 위치를 부드럽게 이어(칼만 필터) 그 길이를 잰다.
 * 3) 신호가 끊겼다 돌아오면 그 사이는 직선으로 잇는다.
 * 4) 기기 속도가 고장 난 폰(뛰는데 0이라고 하는 등)은 20초 동안 실제로 옮겨 간 거리와 견줘 알아채고, 빠진 만큼 채운 뒤 위치로 잰다.
 */
export interface DistanceFix {
  lat: number;
  lng: number;
  /** epoch ms */
  ts: number;
  /** 정확도(m) */
  acc?: number | null;
  /** 기기가 잰 속도(m/s). 모르면 null이나 음수 */
  speed?: number | null;
}

export const DISTANCE_RULES = {
  /** 이보다 빠르면 달리기가 아니라 GPS 튐 (m/s) */
  maxSpeed: 11,
  /** 이보다 느리면 서 있는 것 (m/s). 서 있는 동안의 흔들림을 거리로 안 센다 */
  stillSpeed: 0.4,
  /** 기기 속도가 1초에 이보다 많이 바뀌면 잘못 잰 값 (m/s²) */
  maxAccel: 4,
  /** 기기 속도가 잠깐 빠지면 이만큼은 마지막 속도로 이어 간다(초) */
  holdS: 3,
  /** 점 사이가 이보다 벌어지면 신호가 끊긴 것으로 보고 직선으로 잇는다(초) */
  gapS: 10,
  /** 기기 속도를 믿어도 되는지 이만큼씩 위치와 견준다(초) */
  checkS: 20,
} as const;
const D = DISTANCE_RULES;
/** 칼만 필터: 달리는 속도가 바뀌는 정도 (m²/s³) */
const ACCEL_NOISE = 0.2;

interface Seen { ts: number; x: number; y: number; acc: number; bySpeed: number; added: number }

export class DistanceMeter {
  private origin: { lat: number; lng: number } | null = null;
  private last: Seen | null = null;
  private speed: { v: number; ts: number } | null = null;
  private smooth: Smoother | null = null;
  private win: Seen[] = [];
  private trust = true;

  /** 일시정지: 멈춘 동안 옮겨 간 거리는 안 센다 */
  breakTrack(): void { this.last = null; this.speed = null; this.smooth = null; this.win = []; }

  /** 점 하나를 넣으면 앞 점부터 달린 거리(m)를 준다. 줄어드는 일은 없다 */
  push(f: DistanceFix): number {
    const last = this.last;
    if (last && f.ts <= last.ts) return 0;
    const acc = Math.max(1, f.acc ?? 10);
    const { x, y } = this.toMeters(f);
    if (!last) { this.begin(f, x, y, acc); return 0; }

    const dt = (f.ts - last.ts) / 1000;
    const moved = Math.hypot(x - last.x, y - last.y);
    if (dt > D.gapS) {
      this.begin(f, x, y, acc);
      return moved / dt <= D.maxSpeed && moved > acc ? moved : 0;
    }

    const jumped = moved > D.maxSpeed * dt + acc;
    const bySpeed = this.speedStep(f, dt);
    const byPlace = this.placeStep(x, y, acc, dt, jumped);
    if (jumped) this.win = []; // 튄 자리와는 견주지 않는다
    const seen: Seen = { ts: f.ts, x, y, acc, bySpeed: bySpeed ?? 0, added: this.trust && bySpeed !== null ? bySpeed : byPlace };
    this.last = seen;
    this.win.push(seen);
    if (bySpeed !== null) seen.added += this.check();
    return seen.added;
  }

  private begin(f: DistanceFix, x: number, y: number, acc: number) {
    this.last = { ts: f.ts, x, y, acc, bySpeed: 0, added: 0 };
    this.win = [this.last];
    this.smooth = new Smoother(x, y, acc);
    const v = valid(f.speed);
    this.speed = v === null ? null : { v, ts: f.ts };
  }

  /** 속도 × 시간. 속도를 모르면 null */
  private speedStep(f: DistanceFix, dt: number): number | null {
    const prev = this.speed;
    let v = valid(f.speed);
    if (v !== null && prev && Math.abs(v - prev.v) > D.maxAccel * Math.max(1, (f.ts - prev.ts) / 1000)) v = null;
    if (v !== null) {
      this.speed = { v, ts: f.ts };
      return ((moving(prev?.v ?? v) + moving(v)) / 2) * dt;
    }
    return prev && f.ts - prev.ts <= D.holdS * 1000 ? moving(prev.v) * dt : null;
  }

  /** 위치를 부드럽게 이은 길이 */
  private placeStep(x: number, y: number, acc: number, dt: number, jumped: boolean): number {
    if (jumped) { // 튄 만큼은 거리로 안 세고, 새 자리에서 다시 잇는다
      this.smooth = new Smoother(x, y, acc, this.smooth!);
      return 0;
    }
    return Math.min(moving(this.smooth!.push(x, y, acc, dt)), D.maxSpeed) * dt;
  }

  /** 기기 속도로 잰 거리가 실제로 옮겨 간 거리의 반도 안 되면 못 믿는다. 돌려주는 값은 그동안 빠뜨린 거리 */
  private check(): number {
    const now = this.last!;
    while (this.win.length > 1 && now.ts - this.win[1]!.ts >= D.checkS * 1000) this.win.shift();
    const from = this.win[0]!;
    if (now.ts - from.ts < D.checkS * 1000) return 0;
    const moved = Math.hypot(now.x - from.x, now.y - from.y);
    const slack = Math.max(from.acc, now.acc);
    if (moved < 20 + slack) return 0;
    const sum = (k: 'bySpeed' | 'added') => this.win.slice(1).reduce((a, s) => a + s[k], 0);
    const bySpeed = sum('bySpeed');
    if (!this.trust) { this.trust = bySpeed >= moved * 0.8; return 0; }
    if (bySpeed >= (moved - slack) / 2) return 0;
    this.trust = false;
    return Math.max(0, moved - sum('added'));
  }

  /** 첫 점을 원점으로 한 미터 평면 (한 번 달리는 범위에선 이 근사의 오차가 안 보인다) */
  private toMeters(f: DistanceFix): { x: number; y: number } {
    this.origin ??= { lat: f.lat, lng: f.lng };
    const rad = Math.PI / 180, k = rad * 6_371_000;
    return { x: (f.lng - this.origin.lng) * k * Math.cos(this.origin.lat * rad), y: (f.lat - this.origin.lat) * k };
  }
}

const valid = (v: number | null | undefined): number | null => (v != null && v >= 0 && v <= D.maxSpeed ? v : null);
const moving = (v: number): number => (v < D.stillSpeed ? 0 : v);

/** 등속 칼만 필터. 가로세로의 불확실함이 같아서 분산은 한 벌만 둔다 */
class Smoother {
  private vx: number;
  private vy: number;
  private p: [pos: number, cross: number, vel: number];

  /** before: 튀기 전 필터. 달리던 속도는 이어받는다 */
  constructor(private x: number, private y: number, acc: number, before?: Smoother) {
    this.vx = before?.vx ?? 0;
    this.vy = before?.vy ?? 0;
    this.p = [noise(acc), 0, before?.p[2] ?? 9];
  }

  /** 점 하나를 넣고, 부드럽게 이은 지금 속력(m/s)을 준다 */
  push(x: number, y: number, acc: number, dt: number): number {
    let [a, b, c] = this.p;
    this.x += this.vx * dt; this.y += this.vy * dt;
    a += 2 * dt * b + dt * dt * c + (ACCEL_NOISE * dt ** 3) / 3;
    b += dt * c + (ACCEL_NOISE * dt * dt) / 2;
    c += ACCEL_NOISE * dt;
    const s = a + noise(acc), kp = a / s, kv = b / s;
    const ex = x - this.x, ey = y - this.y;
    this.x += kp * ex; this.y += kp * ey;
    this.vx += kv * ex; this.vy += kv * ey;
    this.p = [(1 - kp) * a, (1 - kp) * b, c - kv * b];
    return Math.hypot(this.vx, this.vy);
  }
}

/** 이웃한 점끼리의 흔들림은 폰이 알려 주는 정확도보다 작다 (오차가 천천히 같이 밀려서) */
const noise = (acc: number): number => Math.max(1, acc / 3) ** 2;
