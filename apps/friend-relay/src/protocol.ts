/**
 * 앱(러너) ↔ 중계 서버 ↔ 친구 웹 페이지 메시지. 모두 JSON 한 줄.
 * 앱 쪽 같은 정의: apps/mobile/src/lib/friend.ts
 */
export type FriendMove = 'boar' | 'police' | 'mercy';

/** 러너가 보내는 지금 상태 (친구 화면에 그대로 보여줌) */
export interface RunnerState {
  runner: string;
  status: 'running' | 'paused' | 'finished';
  gear?: string;
  gearName: string;
  emoji: string;
  targetPace: number;
  currentPace: number | null;
  distanceM: number;
  elapsedS: number;
  /** 친구 버튼 상태: null이면 누를 수 있음, 문자열이면 못 누르는 이유(한 줄) */
  attack: string | null;
  mercy: string | null;
  attacksLeft: number;
  mercyLeft: number;
  waitS: number;
  bpm?: number;
}

export type RunnerMsg =
  | { t: 'state'; state: RunnerState }
  | { t: 'result'; reqId: string; ok: boolean; text: string }
  | { t: 'end' };

export type FriendMsg = { t: 'press'; move: FriendMove };

export type ToRunner =
  | { t: 'press'; reqId: string; move: FriendMove; name: string }
  | { t: 'friends'; count: number; names: string[] };

export type ToFriend =
  | { t: 'hello'; state: RunnerState | null; online: boolean; friends: number; ended: boolean }
  | { t: 'state'; state: RunnerState }
  | { t: 'online'; online: boolean }
  | { t: 'friends'; count: number }
  | { t: 'result'; ok: boolean; text: string }
  | { t: 'event'; name: string; move: FriendMove; text: string }
  | { t: 'end' };
