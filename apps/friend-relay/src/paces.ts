import type { FriendMove } from './protocol';

/**
 * 버튼 여섯 개. 앱 쪽 같은 목록: packages/pace-engine/src/friend-pace.ts
 * (packages/pace-engine/test/friend.test.ts가 둘이 같은지 본다)
 */
export const PACES: ReadonlyArray<{ move: FriendMove; pace: number; emoji: string; name: string; about: string; appOnly: boolean }> = [
  { move: 'p3', pace: 180, emoji: '💀', name: '인간 포기', about: '급똥인데 화장실이 1km 앞', appOnly: true },
  { move: 'p4', pace: 240, emoji: '🤪', name: '눈 돌아감', about: '막차 문 닫히는 소리 들림', appOnly: false },
  { move: 'p5', pace: 300, emoji: '🔥', name: '진심 모드', about: '가스불 켜고 나온 거 생각남', appOnly: false },
  { move: 'p6', pace: 360, emoji: '😳', name: '정신 차림', about: '짝사랑이 보고 있어서 못 걸음', appOnly: false },
  { move: 'p7', pace: 420, emoji: '😌', name: '아직 멀쩡', about: '횡단보도에서 차한테 미안해서 뛰는 척', appOnly: false },
  { move: 'p12', pace: 720, emoji: '🐢', name: '거북이 새끼', about: '월요일 아침 출근길 발걸음', appOnly: false },
];
