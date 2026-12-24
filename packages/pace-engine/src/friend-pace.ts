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
  /** 러닝을 모르는 사람도 어떤 속도인지 알게 하는 한 줄 */
  about: string;
  /** 앱을 깐 사람만 누를 수 있다. 막는 건 친구 서버가 한다 */
  appOnly: boolean;
}

const pick = (move: FriendMove, gear: Gear, about: string, appOnly = false): FriendPace => {
  const { pace, emoji, name } = GEAR_INFO[gear];
  return { move, gear, pace, emoji, name, about, appOnly };
};

export const FRIEND_PACES: readonly FriendPace[] = [
  pick('p3', 'sprint', '욕먹을 각오 하고 누르세요', true),
  pick('p4', 'fast', '말 걸면 숨소리로 대답해요'),
  pick('p5', 'tempo', '멋있는 척, 딱 30초짜리'),
  pick('p6', 'cruise', '힘든데 안 힘든 척하는 속도'),
  pick('p7', 'easy', '노래도 해요. 더 괴롭혀요'),
  pick('p12', 'crawl', '진짜 아기 거북이요. 욕 아님'),
];

export const friendPace = (move: FriendMove): FriendPace | undefined => FRIEND_PACES.find((p) => p.move === move);

/** 화면에 보여 줄 지금 구간 이름 */
export function segmentTitle(s: Pick<PlanSegment, 'gear' | 'label'>): { emoji: string; name: string } {
  return s.gear ? GEAR_INFO[s.gear] : { emoji: '', name: s.label };
}
