/**
 * 앱(러너) ↔ 중계 서버 ↔ 친구 웹 페이지 메시지. 모두 JSON 한 줄.
 * 앱 쪽 같은 정의: apps/mobile/src/lib/friend.ts
 */
export type FriendMove = 'boar' | 'police' | 'mercy';
/** 인스타 링크 구경꾼이 투표로 고르는 것. faster/slower = 지금 기어의 목표를 10초쯤 옮기기 */
export type CrowdMove = FriendMove | 'faster' | 'slower';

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
  /** 예전 앱은 안 보낸다 (그러면 못 누름) */
  faster?: string | null;
  slower?: string | null;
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
  | { t: 'press'; reqId: string; move: CrowdMove; name: string }
  | { t: 'friends'; count: number; names: string[] };

export type ToFriend =
  | { t: 'hello'; state: RunnerState | null; online: boolean; friends: number; ended: boolean }
  | { t: 'state'; state: RunnerState }
  | { t: 'online'; online: boolean }
  | { t: 'friends'; count: number }
  | { t: 'result'; ok: boolean; text: string }
  | { t: 'event'; name: string; move: FriendMove; text: string }
  | { t: 'end' };

/** 진행 중인 투표. 첫 표가 들어오면 시작하고 VOTE_MS 뒤에 제일 많은 쪽 하나만 러너에게 간다 */
export interface Round {
  /** 남은 시간(ms) */
  leftMs: number;
  counts: Partial<Record<CrowdMove, number>>;
}

export type CrowdMsg = { t: 'vote'; move: CrowdMove };

/** 구경꾼은 수백 명일 수 있어서, 러너 상태가 올 때(1초에 한 번쯤) live 하나에 모아서 보낸다 */
export type ToCrowd =
  | { t: 'live'; state: RunnerState | null; online: boolean; watching: number; ended: boolean; round: Round | null; mine: CrowdMove | null }
  | { t: 'decided'; move: CrowdMove; votes: number; total: number; ok: boolean; text: string }
  | { t: 'no'; text: string };
