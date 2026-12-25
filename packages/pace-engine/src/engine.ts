import { planChaos, type ChaosContext } from './chaos';
import { planChase } from './chase';
import { LiveCoach, type CoachOptions } from './coach';
import { estimateFitness } from './fitness';
import type { ExVoice } from './lines';
import { computeLoad } from './load';
import { planToday } from './planner';
import { planFree, planInterval, planTheme, type IntervalSetup } from './themes';
import type { Effort, Plan, PlanContext, Profile, RunRecord } from './types';
import { predictRaceTime } from './vdot';

/**
 * 앱에서 쓰는 진입점. 상태(기록 목록)는 앱이 저장하고, 엔진은 매번 계산만 한다.
 *
 * const engine = createPaceEngine(profile, runs);
 * const plan = engine.plan({ now: Date.now(), weekday: new Date().getDay() });
 * const coach = engine.coach(plan);  // GPS 콜백마다 coach.push({t, d, hr})
 * const record = engine.complete(coach, { id, startedAt, effort });
 */
export function createPaceEngine(profile: Profile, runs: RunRecord[] = []) {
  let history = [...runs];
  return {
    get runs() { return history as readonly RunRecord[]; },
    fitness: (now = Date.now()) => estimateFitness(history, profile, { now }),
    load: (now = Date.now()) => computeLoad(history, now),
    plan: (ctx: Partial<PlanContext> = {}): Plan => planToday(history, profile, { now: Date.now(), ...ctx }),
    /** 미친 페이스 룰렛: 한 러닝 안에서 페이스가 계속 바뀌는 플랜 */
    chaos: (ctx: Partial<ChaosContext> = {}): Plan => planChaos(history, profile, { now: Date.now(), ...ctx }),
    /** AI 추천의 테마 런 (themes.ts) */
    theme: (id: string, ctx: Partial<PlanContext> = {}): Plan | null => planTheme(history, profile, { now: Date.now(), ...ctx }, id),
    /** 인터벌런: 거리, 쉬는 시간, 횟수, 페이스를 직접 */
    interval: (setup: IntervalSetup, ctx: Partial<PlanContext> = {}): Plan => planInterval(history, profile, { now: Date.now(), ...ctx }, setup),
    /** 전 애인 뛰어옴: 2분쯤마다 확 튀는 랜덤 (chase.ts) */
    chase: (who: ExVoice, ctx: Partial<PlanContext> & { seed: number }): Plan => planChase(history, profile, { now: Date.now(), ...ctx }, who),
    /** 그냥 뛰기. pace(초/km)가 null이면 페이스도 안 정한다 */
    free: (pace: number | null, ctx: Partial<PlanContext> = {}): Plan => planFree(history, profile, { now: Date.now(), ...ctx }, pace),
    coach: (plan: Plan, opts: Omit<CoachOptions, 'profile'> = {}) => new LiveCoach(plan, { ...opts, profile }),
    /** 러닝을 끝내고 기록에 추가. effort를 안 주면 추정값 사용 */
    complete(coach: LiveCoach, meta: { id: string; startedAt: number; effort?: Effort; temperatureC?: number; elevationGainM?: number; elevationLossM?: number }) {
      const rec = coach.toRunRecord(meta);
      history = [...history, rec];
      return { record: rec, report: coach.report() };
    },
    /** 사용자가 나중에 힘듦을 고친 경우 */
    setEffort(id: string, effort: Effort) {
      history = history.map((r) => (r.id === id ? { ...r, effort } : r));
    },
    /** 현재 체력으로 예상 기록(초) */
    predict: (distanceM: number, now = Date.now()) => predictRaceTime(estimateFitness(history, profile, { now }).vdot, distanceM),
  };
}

export type PaceEngine = ReturnType<typeof createPaceEngine>;
