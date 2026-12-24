import { getRandomBytes } from 'expo-crypto';
import type { FriendMove } from '@mirun/pace-engine';

/**
 * 친구 서버(apps/friend-relay)와 이야기하는 곳: 친구 추가, 조종 권한, 러닝 중 조종.
 * 로그인 대신 이 폰이 만든 (친구 코드, 비밀 키) 한 쌍이 나다. 키는 폰에만 저장한다.
 *
 * 서버 주소는 빌드할 때 EXPO_PUBLIC_FRIEND_URL로 넣는다 (예: https://mirun-friend.<계정>.workers.dev).
 * 없으면 친구 기능을 숨긴다.
 */
export const FRIEND_URL = (process.env.EXPO_PUBLIC_FRIEND_URL ?? '').replace(/\/+$/, '');
export const friendEnabled = () => /^https?:\/\//.test(FRIEND_URL);

export interface FriendId { code: string; key: string }

// ── 아래 타입은 서버 protocol.ts와 같은 모양
export type Grant = 'watch' | 'once' | 'always';
export interface FriendInfo {
  code: string;
  name: string;
  status: 'sent' | 'got' | 'ok';
  grant: Grant;
  theirGrant: Grant;
  running: boolean;
}
export interface MeInfo { code: string; name: string; friends: FriendInfo[] }

export interface RunnerState {
  status: 'running' | 'paused' | 'finished';
  gearName: string;
  emoji: string;
  targetPace: number;
  currentPace: number | null;
  distanceM: number;
  elapsedS: number;
  no: Record<FriendMove, string | null>;
}

type ToRunner =
  | { t: 'press'; reqId: string; move: FriendMove; name: string }
  | { t: 'crew'; watching: number; driver: string | null; waiting: number }
  | { t: 'ask'; code: string; name: string };

export interface LiveInfo {
  name: string;
  state: RunnerState | null;
  online: boolean;
  watching: number;
  grant: Grant;
  driver: { name: string; me: boolean; leftS: number } | null;
  turn: number;
  kicked: boolean;
}
type ToWatcher =
  | ({ t: 'live' } & LiveInfo)
  | { t: 'event'; name: string; move: FriendMove; ok: boolean; text: string }
  | { t: 'say'; text: string };

// ── 요청

/** 헷갈리는 글자(l, o, 0, 1)를 뺀 32자. 32는 256을 나누어떨어뜨려서 고르게 뽑힌다 */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const randomId = (len: number) => Array.from(getRandomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join('');

export const inviteUrl = (code: string) => `${FRIEND_URL}/add/${code}`;

/** 붙여넣은 초대 링크나 코드에서 코드만 꺼낸다 */
export function parseCode(text: string): string | null {
  const s = text.trim().toLowerCase();
  return s.match(/\/add\/([a-z2-9]{8})(?![a-z0-9])/)?.[1] ?? s.replace(/[\s-]/g, '').match(/^[a-z2-9]{8}$/)?.[0] ?? null;
}

class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function call<T>(id: FriendId, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${FRIEND_URL}/api${path}`, {
      method, headers: { authorization: `Bearer ${id.code}.${id.key}` }, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('인터넷 연결을 확인해 주세요.');
  }
  const out = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, out.error ?? `서버 오류 (${res.status})`);
  return out;
}

/** 처음 한 번: 내 코드를 만들어 서버에 등록한다 */
export async function register(name: string): Promise<FriendId> {
  for (let i = 0; ; i++) {
    const id = { code: randomId(8), key: randomId(32) };
    try {
      await rename(id, name);
      return id;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409) || i >= 3) throw e; // 409 = 코드가 겹침
    }
  }
}
export const rename = (id: FriendId, name: string) => call(id, 'PUT', '/me', { name });
export const loadMe = (id: FriendId) => call<MeInfo>(id, 'GET', '/me');
export const deleteMe = (id: FriendId) => call(id, 'DELETE', '/me');
export const addFriend = (id: FriendId, code: string) => call<{ status: 'ok' | 'sent'; name: string }>(id, 'POST', `/friends/${code}`);
export const removeFriend = (id: FriendId, code: string) => call(id, 'DELETE', `/friends/${code}`);
export const setGrant = (id: FriendId, code: string, grant: Grant) => call(id, 'PUT', `/friends/${code}/grant`, { grant });

// ── 러닝 중 연결

/** 끊기면 저절로 다시 붙는 WebSocket. 터널·지하차도·화면 꺼짐 뒤에도 이어진다 */
class Link<In> {
  private ws: WebSocket | null = null;
  private retry = 0;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private id: FriendId, private path: string, private on: { message: (m: In) => void; status: (online: boolean) => void }) {}

  open(): void {
    if (this.closed) return;
    const url = `${FRIEND_URL.replace(/^http/, 'ws')}/api${this.path}${this.path.includes('?') ? '&' : '?'}me=${this.id.code}&key=${this.id.key}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => { this.retry = 0; this.on.status(true); };
    ws.onmessage = (ev) => {
      let m: In;
      try { m = JSON.parse(String(ev.data)) as In; } catch { return; }
      this.on.message(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closed) return;
      this.on.status(false);
      this.retry = Math.min(this.retry + 1, 5);
      this.timer = setTimeout(() => this.open(), 1000 * 2 ** this.retry);
    };
  }

  send(msg: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    try { this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); return true; } catch { return false; }
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }
}

/** 러닝 화면에 보여 줄 친구들 상황 */
export interface CrewInfo {
  online: boolean;
  watching: number;
  /** 운전대를 잡은 친구 이름 */
  driver: string | null;
  waiting: number;
  /** 조종하게 해 달라고 조르는 친구들 */
  asks: { code: string; name: string }[];
}

/** 러너 쪽. 친구가 누른 버튼을 엔진에 넘기고(받아줄지는 엔진의 안전 규칙이 정함) 결과와 지금 상태를 돌려준다 */
export class RunRoom {
  info: CrewInfo = { online: false, watching: 0, driver: null, waiting: 0, asks: [] };
  private link: Link<ToRunner>;
  private lastState = '';
  private lastStatus = '';
  private lastSentAt = 0;

  constructor(id: FriendId, runId: string, onPress: (move: FriendMove, name: string) => { ok: boolean; text: string }, private onChange: () => void) {
    this.link = new Link<ToRunner>(id, `/run?run=${runId}`, {
      status: (online) => { this.lastState = ''; this.set({ online }); },
      message: (m) => {
        if (m.t === 'press') {
          const r = onPress(m.move, m.name);
          this.link.send({ t: 'result', reqId: m.reqId, ok: r.ok, text: r.text });
        } else if (m.t === 'crew') this.set({ watching: m.watching, driver: m.driver, waiting: m.waiting });
        else if (m.t === 'ask') this.set({ asks: [...this.info.asks.filter((a) => a.code !== m.code), { code: m.code, name: m.name }] });
      },
    });
    this.link.open();
  }

  /** 상태 보내기. 1초에 한 번, 바뀐 게 없으면 5초에 한 번. 일시정지는 뒤이어 보낼 기회가 없어서 바로 보낸다 */
  sendState(state: RunnerState): void {
    const json = JSON.stringify({ t: 'state', state });
    const now = Date.now();
    if (state.status === this.lastStatus && now - this.lastSentAt < (json !== this.lastState ? 900 : 5000)) return;
    if (this.link.send(json)) { this.lastState = json; this.lastStatus = state.status; this.lastSentAt = now; }
  }

  kick(): void { this.link.send({ t: 'kick' }); }

  answer(code: string, allow: boolean): void {
    if (allow && !this.link.send({ t: 'allow', code })) return; // 끊겨 있으면 물음을 남겨 둔다
    this.set({ asks: this.info.asks.filter((a) => a.code !== code) });
  }

  end(): void {
    this.link.send({ t: 'end' });
    this.link.close();
  }

  private set(patch: Partial<CrewInfo>) {
    this.info = { ...this.info, ...patch };
    this.onChange();
  }
}

/** 친구 쪽. 달리는 친구를 보고 조종한다 */
export function watchFriend(id: FriendId, code: string, on: {
  live: (l: LiveInfo) => void; event: (e: { name: string; ok: boolean; text: string }) => void; say: (text: string) => void; status: (online: boolean) => void;
}) {
  const link = new Link<ToWatcher>(id, `/watch/${code}`, {
    status: on.status,
    message: (m) => { if (m.t === 'live') on.live(m); else if (m.t === 'event') on.event(m); else if (m.t === 'say') on.say(m.text); },
  });
  link.open();
  return {
    take: () => link.send({ t: 'take' }),
    drop: () => link.send({ t: 'drop' }),
    ask: () => link.send({ t: 'ask' }),
    press: (move: FriendMove) => link.send({ t: 'press', move }),
    close: () => link.close(),
  };
}
