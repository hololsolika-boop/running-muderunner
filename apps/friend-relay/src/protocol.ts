/**
 * 앱 ↔ 친구 서버. 모두 JSON.
 * 앱 쪽 같은 정의: apps/mobile/src/lib/friend.ts
 */
export type FriendMove = 'boar' | 'police' | 'mercy' | 'faster' | 'slower';

/** 친구에게 준 조종 권한. watch = 구경만(기본), once = 한 번의 러닝만, always = 계속 */
export type Grant = 'watch' | 'once' | 'always';

/** sent = 내가 신청함, got = 신청 받음, ok = 친구 */
export type FriendStatus = 'sent' | 'got' | 'ok';

export interface FriendInfo {
  code: string;
  name: string;
  status: FriendStatus;
  /** 내가 이 친구에게 준 권한 */
  grant: Grant;
  /** 이 친구가 나에게 준 권한 */
  theirGrant: Grant;
  /** 친구가 지금 러닝을 열어 뒀는지 */
  running: boolean;
}

export interface MeInfo { code: string; name: string; friends: FriendInfo[] }

/** 러너가 보내는 지금 상태 (친구 화면에 그대로 보여줌). 위치는 없다 */
export interface RunnerState {
  status: 'running' | 'paused' | 'finished';
  gearName: string;
  emoji: string;
  targetPace: number;
  currentPace: number | null;
  distanceM: number;
  elapsedS: number;
  /** 버튼마다 못 누르는 이유(한 줄). null이면 누를 수 있음 */
  no: Record<FriendMove, string | null>;
}

export type RunnerMsg =
  | { t: 'state'; state: RunnerState }
  | { t: 'result'; reqId: string; ok: boolean; text: string }
  /** 운전대 뺏기. 그 친구는 이번 러닝에서 다시 못 잡는다 */
  | { t: 'kick' }
  /** 조르는 친구에게 이번 러닝만 허락 */
  | { t: 'allow'; code: string }
  | { t: 'end' };

export type WatcherMsg = { t: 'take' } | { t: 'drop' } | { t: 'ask' } | { t: 'press'; move: FriendMove };

export type ToRunner =
  | { t: 'press'; reqId: string; move: FriendMove; name: string }
  | { t: 'crew'; watching: number; driver: string | null; waiting: number }
  | { t: 'ask'; code: string; name: string };

export type ToWatcher =
  | {
    t: 'live'; name: string; state: RunnerState | null; online: boolean; watching: number; grant: Grant;
    /** 운전대를 잡은 사람. leftS = 다음 사람에게 넘어가기까지 보장된 초 */
    driver: { name: string; me: boolean; leftS: number } | null;
    /** 내 차례까지 앞에 있는 사람 수(1 = 다음). 줄을 안 섰으면 0 */
    turn: number;
    /** 러너가 운전대를 뺏어서 이번 러닝엔 못 잡음 */
    kicked: boolean;
  }
  | { t: 'event'; name: string; move: FriendMove; ok: boolean; text: string }
  | { t: 'say'; text: string };
