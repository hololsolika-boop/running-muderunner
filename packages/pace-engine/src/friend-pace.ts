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
  /** 러닝을 몰라도 어떤 속도인지 바로 떠오르는 상황 한 줄 */
  about: string;
  /** 앱을 깐 사람만 누를 수 있다. 막는 건 친구 서버가 한다 */
  appOnly: boolean;
}

const pick = (move: FriendMove, gear: Gear, about: string, appOnly = false): FriendPace => {
  const { pace, emoji, name } = GEAR_INFO[gear];
  return { move, gear, pace, emoji, name, about, appOnly };
};

export const FRIEND_PACES: readonly FriendPace[] = [
  pick('p3', 'sprint', '급똥인데 화장실이 1km 앞', true),
  pick('p4', 'fast', '막차 문 닫히는 소리 들림'),
  pick('p5', 'tempo', '가스불 켜고 나온 거 생각남'),
  pick('p6', 'cruise', '짝사랑이 보고 있어서 못 걸음'),
  pick('p7', 'easy', '횡단보도에서 차한테 미안해서 뛰는 척'),
  pick('p12', 'crawl', '월요일 아침 출근길 발걸음'),
];

export const friendPace = (move: FriendMove): FriendPace | undefined => FRIEND_PACES.find((p) => p.move === move);

/** 화면에 보여 줄 지금 구간 이름 */
export function segmentTitle(s: Pick<PlanSegment, 'gear' | 'label'>): { emoji: string; name: string } {
  return s.gear ? GEAR_INFO[s.gear] : { emoji: '', name: s.label };
}
