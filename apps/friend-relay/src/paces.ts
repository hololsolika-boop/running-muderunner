import type { FriendMove } from './protocol';

/**
 * 버튼 여섯 개. 앱 쪽 같은 목록: packages/pace-engine/src/friend-pace.ts
 * (packages/pace-engine/test/friend.test.ts가 둘이 같은지 본다)
 */
export const PACES: ReadonlyArray<{ move: FriendMove; pace: number; emoji: string; name: string; about: string; appOnly: boolean }> = [
  { move: 'p3', pace: 180, emoji: '💀', name: '인간 포기', about: '우사인 볼트의 딱 절반 속도', appOnly: true },
  { move: 'p4', pace: 240, emoji: '🤪', name: '눈 돌아감', about: '따릉이랑 나란히 달리는 속도', appOnly: false },
  { move: 'p5', pace: 300, emoji: '🔥', name: '진심 모드', about: '러닝머신 12. 옆 사람이 쳐다봄', appOnly: false },
  { move: 'p6', pace: 360, emoji: '😳', name: '정신 차림', about: '1시간에 10km. 자랑해도 됨', appOnly: false },
  { move: 'p7', pace: 420, emoji: '😌', name: '아직 멀쩡', about: '걷기보다 두 배 빠름. 아직 살 만함', appOnly: false },
  { move: 'p12', pace: 720, emoji: '🐢', name: '거북이 새끼', about: '그냥 걷는 속도. 유모차가 추월함', appOnly: false },
];
