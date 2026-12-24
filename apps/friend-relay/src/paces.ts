import type { FriendMove } from './protocol';

/**
 * 버튼 여섯 개. 앱 쪽 같은 목록: packages/pace-engine/src/friend-pace.ts
 * (packages/pace-engine/test/friend.test.ts가 둘이 같은지 본다)
 */
export const PACES: ReadonlyArray<{ move: FriendMove; pace: number; emoji: string; name: string; about: string; appOnly: boolean }> = [
  { move: 'p3', pace: 180, emoji: '💀', name: '인간 포기', about: '욕먹을 각오 하고 누르세요', appOnly: true },
  { move: 'p4', pace: 240, emoji: '🤪', name: '눈 돌아감', about: '말 걸면 숨소리로 대답해요', appOnly: false },
  { move: 'p5', pace: 300, emoji: '🔥', name: '진심 모드', about: '멋있는 척, 딱 30초짜리', appOnly: false },
  { move: 'p6', pace: 360, emoji: '😳', name: '정신 차림', about: '힘든데 안 힘든 척하는 속도', appOnly: false },
  { move: 'p7', pace: 420, emoji: '😌', name: '아직 멀쩡', about: '노래도 해요. 더 괴롭혀요', appOnly: false },
  { move: 'p12', pace: 720, emoji: '🐢', name: '거북이 새끼', about: '진짜 아기 거북이요. 욕 아님', appOnly: false },
];
