import { virtualRun } from './virtual-runners';

/**
 * 점수 분포 보기: npm run calibrate-score -- [러너 수=30000] [시작 번호=0] [full]
 * full은 LiveCoach까지 통째로 돌려서 10배쯤 느리다.
 */
const [count = 30_000, from = 0] = process.argv.slice(2).map(Number).filter(Number.isFinite);
const full = process.argv.includes('full');
const runs = Array.from({ length: count }, (_, i) => virtualRun(from + i, full)).filter((r) => r.score);
const totals = runs.map((r) => r.score!.total);
const share = (xs: number[], min: number) => `${((xs.filter((x) => x >= min).length / xs.length) * 100).toFixed(2)}%`;

console.log(`가상 러닝 ${runs.length}번. 이 점수 이상인 비율`);
for (const s of [100, 99, 98, 97, 95, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0.01]) console.log(String(s).padStart(5), share(totals, s));
console.log('\n러닝 종류별 (100점 / 95점 / 80점 이상)');
for (const type of [...new Set(runs.map((r) => r.type))].sort()) {
  const xs = runs.filter((r) => r.type === type).map((r) => r.score!.total);
  console.log(type.padEnd(12), share(xs, 100), share(xs, 95), share(xs, 80), `(${xs.length}번)`);
}
const miss = runs.map((r) => r.score!.miss).sort((a, b) => a - b);
console.log('\nmiss 분위수', [0.001, 0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99].map((q) => `${q}: ${miss[Math.floor(q * miss.length)]!.toFixed(3)}`).join('  '));
