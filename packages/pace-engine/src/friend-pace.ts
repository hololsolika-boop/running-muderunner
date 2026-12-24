import { GEAR_INFO } from './chaos';
import type { FriendMove, Gear, PlanSegment } from './types';

/**
 * 링크로 들어온 사람이 고르는 페이스 여섯 개. 이름은 룰렛 기어와 같지만, 페이스는 누구에게나 같다.
 * 웹 페이지는 엔진을 안 불러와서 같은 목록이 apps/friend-relay/src/paces.ts에도 있다 (test/friend.test.ts가 같은지 본다).
 */
export interface FriendPace {
  move: FriendMove;
  /** 초/km */
  pace: number;
  tolerance: number;
  emoji: string;
  name: string;
  /** 러닝을 모르는 사람도 어떤 속도인지 알게 하는 한 줄 */
  about: string;
}

const title = (g: Gear) => ({ emoji: GEAR_INFO[g].emoji, name: GEAR_INFO[g].name });

export const FRIEND_PACES: readonly FriendPace[] = [
  { move: 'p3', pace: 180, tolerance: 12, ...title('sprint'), about: '욕먹을 각오 하고 누르세요' },
  { move: 'p4', pace: 240, tolerance: 8, ...title('fast'), about: '말 걸면 숨소리로 대답해요' },
  { move: 'p5', pace: 300, tolerance: 10, ...title('tempo'), about: '멋있는 척, 딱 30초짜리' },
  { move: 'p6', pace: 360, tolerance: 15, ...title('cruise'), about: '힘든데 안 힘든 척하는 속도' },
  { move: 'p7', pace: 420, tolerance: 20, ...title('easy'), about: '노래도 해요. 더 괴롭혀요' },
  { move: 'p12', pace: 720, tolerance: 90, ...title('crawl'), about: '비둘기가 걸어서 추월해요' },
];

export const friendPace = (move: FriendMove): FriendPace | undefined => FRIEND_PACES.find((p) => p.move === move);

/** 화면에 보여 줄 지금 구간 이름. 친구가 바꾼 구간은 친구가 고른 이름, 룰렛은 기어 이름 */
export function segmentTitle(s: Pick<PlanSegment, 'gear' | 'move' | 'label'>): { emoji: string; name: string } {
  const p = s.move && friendPace(s.move);
  if (p) return { emoji: p.emoji, name: p.name };
  return s.gear ? GEAR_INFO[s.gear] : { emoji: '', name: s.label };
}
