import { tr } from './lang';
import { GEAR_INFO } from './chaos';
import type { FriendMove, Gear, PlanSegment } from './types';

/**
 * 링크로 들어온 사람이 고르는 페이스 여섯 개. 이름과 페이스는 룰렛 기어(chaos.ts)와 같다.
 * 웹 페이지는 엔진을 안 불러와서 같은 목록이 apps/friend-relay/src/paces.ts에도 있다 (test/friend.test.ts가 같은지 본다).
 */
export interface FriendPace {
  move: FriendMove;
  gear: Gear;
  /** 초/km */
  pace: number;
  emoji: string;
  name: string;
  /** 러닝을 몰라도 어떤 속도인지 바로 알게 실제 속도로 견주는 한 줄 (3분=시속 20km, 4분=15, 5분=12, 6분=10, 7분=8.6, 12분=5) */
  about: string;
  /** 앱을 깐 사람만 누를 수 있다. 막는 건 친구 서버가 한다 */
  appOnly: boolean;
}

const pick = (move: FriendMove, gear: Gear, about: string, appOnly = false): FriendPace => {
  const { pace, emoji, name } = GEAR_INFO[gear];
  return { move, gear, pace, emoji, name, about, appOnly };
};

export const FRIEND_PACES: readonly FriendPace[] = [
  pick('p3', 'sprint', tr('우사인 볼트의 절반 속도', "Half as fast as Usain Bolt"), true),
  pick('p4', 'fast', tr('따릉이랑 나란히 달리는 속도', "Keeping up with a guy on a bike")),
  pick('p5', 'tempo', tr('러닝머신 12. 옆 사람이 쳐다봄', "7.5 on the treadmill. People stare")),
  pick('p6', 'cruise', tr('1시간에 10km. 자랑해도 됨', "A 10K in an hour. Brag about it")),
  pick('p7', 'easy', tr('걷기보다 두 배 빠름. 아직 살 만함', "Twice as fast as walking. Still alive")),
  pick('p12', 'crawl', tr('그냥 걷는 속도. 유모차가 추월함', "Just walking. Strollers pass you")),
];

export const friendPace = (move: FriendMove): FriendPace | undefined => FRIEND_PACES.find((p) => p.move === move);

/** 화면에 보여 줄 지금 구간 이름 */
export function segmentTitle(s: Pick<PlanSegment, 'gear' | 'label'>): { emoji: string; name: string } {
  return s.gear ? GEAR_INFO[s.gear] : { emoji: '', name: s.label };
}
