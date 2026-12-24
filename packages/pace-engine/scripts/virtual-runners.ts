import { makeRng } from '../src/chaos';
import { LiveCoach } from '../src/coach';
import { PaceCorrector } from '../src/corrector';
import { createPaceEngine } from '../src/engine';
import type { Goal, Level, PaceScore, Plan, SessionType } from '../src/types';
import { PaceScorer, type RawParts } from '../src/score';
import { clamp } from '../src/util';

/**
 * 점수 난이도를 맞추는 데 쓰는 가상 러너. 진짜 기록이 아니라 가정이다.
 * 실제 러너 기록이 쌓이면 PaceScore.miss 분포를 보고 곡선을 다시 맞춘다.
 *
 * 러너마다: 페이스 감각(조절력), 습관(원래 빠르게/느리게), 초반 오버페이스와 후반 처짐, 반응 속도,
 * 코치 말을 얼마나 듣는지, 숨 고르듯 천천히 흔들리는 폭, GPS 오차, 신호등 정지.
 * 20명 중 1명은 코치를 무시하고 자기 페이스로만 뛴다.
 */
export interface VirtualRun { score: PaceScore | null; type: SessionType; skill: number; plan: Plan; raw: RawParts | null }

const LEVELS: Level[] = ['beginner', 'beginner', 'intermediate', 'intermediate', 'advanced'];
const GOALS: Goal[] = ['health', '5k', '10k', 'half'];
const TYPES: SessionType[] = ['easy', 'easy', 'recovery', 'long', 'tempo', 'interval', 'progression'];
const NOW = Date.UTC(2026, 11, 16, 9);

/** full이면 LiveCoach를 통째로 돌린다 (느리지만 앱과 똑같은 길). 아니면 채점기만 */
export function virtualRun(n: number, full = false): VirtualRun {
  const rnd = makeRng(n * 7919 + 13);
  for (let i = 0; i < 5; i++) rnd();
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;

  const engine = createPaceEngine({ level: pick(LEVELS), goal: pick(GOALS), daysPerWeek: 3 });
  const plan = rnd() < 0.5 ? engine.chaos({ now: NOW, seed: 1 + Math.floor(rnd() * 1e6) }) : engine.plan({ now: NOW, forceType: pick(TYPES) });

  const skill = Math.exp(0.45 * gauss()); // 1 = 보통, 작을수록 잘 맞춤
  const deaf = rnd() < 0.05;
  const own = plan.fitness.easyPace * (1 + 0.08 * gauss());
  const bias = 0.025 * skill * gauss() - 0.01;
  const early = 0.04 * skill * Math.abs(gauss());
  const fade = 0.04 * skill * Math.max(0, gauss());
  const slow = 0.035 * skill, quick = 0.015 * skill;
  const lag = clamp(5 * skill * Math.exp(0.3 * gauss()), 2, 25);
  const listen = clamp(0.6 + 0.25 * gauss(), 0.05, 1);
  const gps = 0.4 + 0.5 * rnd(); // 위치 오차(m), 천천히 변하는 부분은 빼고
  const stopAt = rnd() < 0.12 ? 300 + rnd() * 900 : Infinity;
  const stopS = 10 + rnd() * 35;
  const quitAt = rnd() < 0.08 ? 0.3 + 0.65 * rnd() : 1;

  const bounds: number[] = [];
  let acc = 0;
  for (const s of plan.segments) bounds.push((acc += s.distanceM));
  const coach = full ? new LiveCoach(plan) : null;
  const scorer = new PaceScorer(), corr = new PaceCorrector();
  let t = 0, d = 0, i = 0, ar = 0, fast = 0, fix = 0, seen = 0, shown = 0, nerr = 0;
  let pace = plan.segments[0]!.pace * 0.95;
  while (d < plan.totalDistanceM * quitAt && t < 4 * 3600) {
    const seg = plan.segments[i]!;
    t++;
    // 천천히 흔들림(1분쯤)과 빠른 흔들림(5초쯤)
    ar = ar * 0.983 + gauss() * slow * 0.183;
    fast = fast * 0.8 + gauss() * quick * 0.6;
    const p = d / plan.totalDistanceM;
    const off = bias - early * Math.exp(-p * 6) + fade * p * p + ar + fast + fix;
    // 코치가 목표를 늦춰 주면 러너도 그 목표를 본다
    const target = coach?.state().targetPace ?? seg.pace;
    const want = (deaf ? own : target) * Math.exp(off);
    pace += (want - pace) / lag;
    const stopped = t >= stopAt && t < stopAt + stopS;
    if (!stopped) d += 1000 / pace;
    nerr = nerr * 0.9 + gauss() * gps * 0.44;
    seen = Math.max(seen, d + (stopped ? 0 : nerr));
    if (coach) { if (seen > 0) coach.push({ t, d: seen }); }
    else scorer.push({ t, d: seen, seg: i, pace: seg.pace, band: { fast: seg.pace, slow: seg.pace }, tolerance: seg.tolerance, free: seg.kind === 'jog', lax: seg.kind === 'warmup' || seg.kind === 'cooldown' || seg.gear === 'crawl' });
    // 코치가 말하면 듣는 만큼 고친다
    shown = shown ? shown + (pace - shown) / 6 : pace;
    const lax = seg.kind === 'warmup' || seg.kind === 'cooldown' || seg.gear === 'crawl';
    const c = corr.update(t, shown, target, seg.tolerance, { slow: !lax });
    if (c && c.kind !== 'back') fix -= listen * 0.5 * Math.log(shown / target);
    while (i < bounds.length - 1 && d >= bounds[i]!) { i++; corr.reset(); fix *= 0.5; }
  }
  return { score: coach ? coach.score() : scorer.result(quitAt), type: plan.type, skill, plan, raw: scorer.raw() };
}
