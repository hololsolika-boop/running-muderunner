/** 페이스 계산기를 바꿨을 때 돌려 본다: npx tsx packages/pace-engine/scripts/bench-pace.ts
 * 오차 = 실제 속도와의 차이(6분 페이스로 환산한 초), 도달 = 새 페이스를 맞게 보여 주기까지, 바뀜 = 고르게 뛸 때 화면 숫자가 1분에 바뀐 횟수 */
import { DistanceMeter } from '../src/distance';
import { PaceMeter, SteadyPace } from '../src/pace-meter';
import { makeRng } from '../src/chaos';

/** 가상 GPS: 실제 속도(1초쯤 늦게 따라감) + 도플러 떨림(이어지는 것과 매초 튀는 것) + 위치 오차 */
function gps(speed: (t: number) => number, secs: number, seed: number, noise: number, dev: boolean, soft = false) {
  const r = makeRng(seed); for (let i = 0; i < 9; i++) r();
  const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let y = 0, v = speed(0), ar = 0, px = 0, py = 0, sm = v;
  const out: { t: number; v: number; fix }[] = [];
  for (let t = 0; t <= secs; t++) {
    v += (speed(t) - v) / 2.5; // 사람이 속도를 바꾸는 데 걸리는 시간
    const real = v * (1 + 0.02 * Math.sin(t / 9));
    y += real;
    sm += (real - sm) * (soft ? 0.45 : 0.7);
    ar = ar * (soft ? 0.88 : 0.75) + g() * noise * 0.5; px = px * 0.95 + g() * 0.6; py = py * 0.95 + g() * 0.6;
    out.push({ t, v: real, fix: { lat: 37.5 + (y + py) / 111195, lng: 127 + px / 88200, ts: t * 1000 + r() * 80, acc: 6, speed: dev ? Math.max(0, sm + ar + (soft ? 0 : g() * noise * 0.7)) : -1 } });
  }
  return out;
}
const P = (s: number) => 1000 / s;
type M = { push(t: number, d: number): void; pace(): number | null };
const scen: [string, (t: number) => number][] = [
  ['고르게 6분', () => P(360)], ['고르게 4분', () => P(240)],
  ['6분→5분20초', (t) => P(t < 120 ? 360 : 320)], ['6분→3분', (t) => P(t < 120 ? 360 : 180)], ['4분→12분', (t) => P(t < 120 ? 240 : 720)], ['5분40초→5분', (t) => P(t < 120 ? 340 : 300)],
  ['서서히 7분→5분', (t) => P(420 - 120 * Math.min(1, Math.max(0, (t - 100) / 90)))],
];
const mk: [string, () => M, (p) => any][] = [['지금', () => new PaceMeter(), () => new SteadyPace()]];
for (const [dev, noise, soft] of [[true, 0.12, false], [true, 0.3, false], [true, 0.15, true], [true, 0.3, true], [false, 0, false]] as const) {
  console.log(`\n== ${dev ? `기기 속도, 떨림 ${noise}${soft ? ', 폰이 이미 다듬은 값 (아이폰)' : ''}` : '기기 속도 없음'}`);
  for (const [name, f] of scen) console.log(name.padEnd(12), mk.map(([n, make, disp]) => {
    let e = 0, k = 0, lag = 0, ch = 0, mins = 0; const N = 30;
    for (let s = 1; s <= N; s++) {
      const m = make(), dm = new DistanceMeter(), sh = disp(0); let d = 0, prev = null, hit = -1, held = 0; const goal = P(f(300));
      for (const x of gps(f, 300, s * 131 + 5000, noise, dev, soft)) {
        d += dm.push(x.fix); m.push(x.t, d); const p = m.pace(); const q = sh.update(p);
        if (p === null || x.t < 30) continue;
        e += (p - P(x.v)) ** 2 / (P(x.v) / 360) ** 2; k++;
        if (x.t > 60 && x.t < 100) { if (prev !== null && q !== prev) ch++; mins += 1 / 60; }
        prev = q;
        if (x.t > 120 && hit < 0) { held = Math.abs(p - goal) < goal * 0.045 ? held + 1 : 0; if (held >= 2) hit = x.t - 121; }
      }
      lag += hit < 0 ? 180 : hit;
    }
    return `${n}: 오차 ${Math.sqrt(e / k).toFixed(1)}초 도달 ${(lag / N).toFixed(0)}초 바뀜 ${(ch / mins).toFixed(1)}/분`;
  }).join(' | '));
}
