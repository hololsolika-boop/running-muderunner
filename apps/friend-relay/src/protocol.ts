/**
 * 앱 ↔ 친구 서버. 모두 JSON.
 * 앱 쪽 같은 정의: apps/mobile/src/lib/friend.ts
 */
export type FriendMove = 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p12';

/** sent = 내가 신청함, got = 신청 받음, ok = 친구 */
export type FriendStatus = 'sent' | 'got' | 'ok';

/**
 * 친구에게 보여 주는 기록 요약. 앱이 계산해서 보낸다. 경로, 위치, 뛴 시각은 없다.
 * 앱 쪽 같은 모양과 설명: packages/pace-engine/src/friend-stats.ts
 */
export interface FriendStats {
  runs: number;
  totalM: number;
  week: string;
  weekM: number;
  month: string;
  monthM: number;
  longestM: number;
  bestPace: number | null;
  score: number | null;
  lastRun: string | null;
}

/** 이름 말고 친구 화면에 보이는 것 */
export interface FriendProfile {
  /** 앱에 있는 아이콘 이름. 안 골랐으면 빈 글자 */
  icon: string;
  /** null이면 안 보여 주기로 한 것 */
  stats: FriendStats | null;
}

export interface FriendInfo extends FriendProfile {
  code: string;
  name: string;
  status: FriendStatus;
  /** 친구가 지금 뛰는 중인지. 링크를 열었거나, 친구에게 알리기를 켜고 뛰는 중 */
  running: boolean;
  /** 링크를 열어 둬서 페이스를 바꿀 수 있는지 */
  open: boolean;
  /** 친구가 된 때. 이 값을 남기기 전에 친구가 됐으면 없다 */
  since?: number;
}

export interface MeInfo {
  code: string;
  name: string;
  friends: FriendInfo[];
  /** 내 친구 링크·QR에 들어가는 값. 이걸 가져온 사람은 수락 없이 바로 친구 */
  invite: string;
  /** 방해 링크 끝에 붙는 값. 링크를 새로 만들면 바뀌고 예전 주소는 안 열린다. 한 번도 안 바꿨으면 빈 글자 */
  live: string;
  /** 친구의 친구에게 나를 추천할지 */
  suggest: boolean;
}

/** 친구의 친구 */
export interface Suggestion {
  code: string;
  name: string;
  /** 같이 아는 친구 이름 (최대 2명) */
  via: string[];
  /** 같이 아는 친구 수 */
  mutual: number;
}

export type Speaker = 'coach' | 'exf' | 'exm';

/** 이번 러닝에서 페이스를 많이 바꾼 순서 */
export interface Rank { at: number; name: string; n: number; me: boolean }

/** 러너가 보내는 지금 상태 (친구 화면에 그대로 보여줌). 좌표, 경로, 동네 이름 같은 위치는 보내지 않는다 */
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
  /** 방금 누가 바꿔서 아무도 못 바꾸는 남은 초 */
  gapS: number;
  /** 러너가 쓰는 거리 단위 (없으면 km) */
  unit?: 'km' | 'mi';
  /** 방금 코치나 전 애인이 한 말. 욕 모드에서는 앱이 안 보낸다 */
  line?: { who: Speaker; text: string };
}

export type RunnerMsg =
  | { t: 'state'; state: RunnerState }
  | { t: 'result'; reqId: string; ok: boolean; text: string }
  /** 더 못 누르게 막기. 친구가 아닌 앱 이용자는 다음 러닝에도 막힌다 */
  | { t: 'block'; id: string }
  /** 모르는 사람 다 내보내기(true), 다시 받기(false). 이번 러닝 동안만 */
  | { t: 'only'; on: boolean }
  | { t: 'end' };

export type GuestMsg = { t: 'press'; move: FriendMove };

/** 지금 보고 있는 사람. id는 app-코드 또는 web-무작위 값, 웹에서 온 이름은 직접 적은 것 */
export interface Watcher { id: string; name: string; friend: boolean; blocked: boolean }

export type ToRunner =
  /** 상태를 잘 받았다는 답 */
  | { t: 'ack' }
  | { t: 'press'; reqId: string; move: FriendMove; name: string }
  /** only = 모르는 사람을 다 내보내서 친구만 보는 중 */
  | { t: 'crew'; watching: number; only: boolean; who: Watcher[] };

export type ToGuest =
  | {
    t: 'live'; name: string; state: RunnerState | null; online: boolean; watching: number;
    /** 마지막으로 페이스를 바꾼 사람 */
    last: { name: string; move: FriendMove; me: boolean } | null;
    /** 러너가 나를 막음 */
    blocked: boolean;
    /** 위에서 세 명. 내가 그 밖이면 나까지 */
    top?: Rank[];
  }
  /** me = 내가 누른 것 */
  | { t: 'event'; name: string; move: FriendMove; ok: boolean; text: string; me?: boolean }
  /** 러닝이 끝남. 그때 보고 있던 사람에게 한 번만 보내고 서버에는 안 남긴다. fastS = 내가 눌러서 5분보다 빠르게 뛴 시간(초) */
  | { t: 'done'; distanceM: number; elapsedS: number; unit: 'km' | 'mi'; presses: number; top: Rank[]; mine: { n: number; fastS: number } }
  | { t: 'say'; text: string };
