import { getLang, tr } from './lang';
import { getRandomBytes } from 'expo-crypto';
import { inLang, type FriendMove, type FriendStats } from '@mirun/pace-engine';

/**
 * 서버(apps/friend-relay)와 이야기하는 곳: 링크로 들어온 사람의 조종, 친구 추가.
 * 로그인 대신 이 폰이 만든 (코드, 비밀 키) 한 쌍이 나다. 코드는 링크에 들어가고, 키는 폰에만 저장한다.
 *
 * 서버 주소는 빌드할 때 EXPO_PUBLIC_FRIEND_URL로 넣는다 (예: https://mirun-friend.<계정>.workers.dev).
 * 없으면 친구 기능을 숨긴다.
 */
export const FRIEND_URL = (process.env.EXPO_PUBLIC_FRIEND_URL ?? '').replace(/\/+$/, '');
export const friendEnabled = () => /^https?:\/\//.test(FRIEND_URL);

export interface FriendId { code: string; key: string }

// ── 아래 타입은 서버 protocol.ts와 같은 모양
export interface FriendInfo {
  code: string;
  name: string;
  status: 'sent' | 'got' | 'ok';
  /** 지금 뛰는 중 */
  running: boolean;
  /** 링크를 열고 뛰어서 페이스를 바꿀 수 있는지 */
  open: boolean;
  /** 고른 아이콘. 안 골랐으면 빈 글자 */
  icon: string;
  /** null이면 안 보여 주기로 한 친구 */
  stats: FriendStats | null;
  /** 친구가 된 때 */
  since?: number;
}
export interface MeInfo {
  code: string;
  name: string;
  friends: FriendInfo[];
  /** 내 친구 링크·QR에 들어가는 값. 이걸 가져온 사람은 수락 없이 바로 친구 */
  invite: string;
  /** 방해 링크 끝에 붙는 값. 한 번도 새로 안 만들었으면 빈 글자 */
  live: string;
  /** 친구의 친구에게 나를 추천할지 */
  suggest: boolean;
}
/** 친구의 친구 */
export interface Suggestion { code: string; name: string; via: string[]; mutual: number }

export interface RunnerState {
  status: 'running' | 'paused' | 'finished';
  gearName: string;
  emoji: string;
  targetPace: number;
  currentPace: number | null;
  distanceM: number;
  elapsedS: number;
  no: Record<FriendMove, string | null>;
  gapS: number;
  /** 러너가 쓰는 거리 단위 (없으면 km) */
  unit?: 'km' | 'mi';
  /** 방금 코치나 전 애인이 한 말 */
  line?: { who: 'coach' | 'exf' | 'exm'; text: string };
}

/** 지금 보고 있는 사람. id는 app-코드 또는 web-무작위 값, 웹에서 온 이름은 직접 적은 것 */
export interface Watcher { id: string; name: string; friend: boolean; blocked: boolean }

type ToRunner =
  | { t: 'ack' }
  | { t: 'press'; reqId: string; move: FriendMove; name: string }
  | { t: 'crew'; watching: number; only?: boolean; who?: Watcher[] };

export interface LiveInfo {
  name: string;
  state: RunnerState | null;
  online: boolean;
  watching: number;
  last: { name: string; move: FriendMove; me: boolean } | null;
  blocked: boolean;
}
type ToGuest =
  | ({ t: 'live' } & LiveInfo)
  | { t: 'event'; name: string; move: FriendMove; ok: boolean; text: string }
  | { t: 'say'; text: string };

// ── 요청

/** 헷갈리는 글자(l, o, 0, 1)를 뺀 32자. 32는 256을 나누어떨어뜨려서 고르게 뽑힌다 */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const randomId = (len: number) => Array.from(getRandomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join('');

/** 누구나 들어와서 내 페이스를 바꾸는 링크. link는 새로 만들 때마다 바뀌는 값 (settings.liveLink) */
export const liveUrl = (code: string, link = '') => `${FRIEND_URL}/live/${code}${link && `/${link}`}${tr('', '?lang=en')}`;

/** 친구 링크. QR에도 이 주소가 들어간다. 연 사람은 수락 없이 바로 친구가 된다 */
export const addUrl = (code: string, invite: string) => `${FRIEND_URL}/add/${code}/${invite}${tr('', '?lang=en')}`;

/** 친구로 추가할 사람. invite가 있으면 바로 친구, 없으면 신청 */
export interface FriendLink { code: string; invite?: string }

/** QR, 붙여넣은 글(카톡 메시지째로도), 직접 쓴 코드에서 친구를 찾는다 */
export function parseFriendLink(text: string): FriendLink | null {
  const s = text.trim().toLowerCase();
  const add = s.match(/\/add\/([a-z2-9]{8})(?:\/|\?t=)([a-f0-9]{12})(?![a-z0-9])/);
  if (add) return { code: add[1]!, invite: add[2]! };
  const code = s.match(/\/(?:live|add)\/([a-z2-9]{8})(?![a-z0-9])/)?.[1] ?? s.replace(/[\s-]/g, '').match(/^[a-z2-9]{8}$/)?.[0];
  return code ? { code } : null;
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
    throw new Error(tr('인터넷 연결을 확인해 주세요.', "Check your internet connection."));
  }
  const out = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, (out.error && inLang(out.error, getLang())) ?? tr(`서버 오류 (${res.status})`, `Server error (${res.status})`));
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
export const setProfile = (id: FriendId, profile: { icon: string; stats: FriendStats | null }) => call(id, 'PUT', '/me/profile', profile);
export const setRunning = (id: FriendId, on: boolean) => call(id, 'PUT', '/me/running', { on });
export const loadMe = (id: FriendId) => call<MeInfo>(id, 'GET', '/me');
export const deleteMe = (id: FriendId) => call(id, 'DELETE', '/me');
export const addFriend = (id: FriendId, to: FriendLink) => call<{ status: 'ok' | 'sent'; name: string }>(id, 'POST', `/friends/${to.code}`, { invite: to.invite });
export const lookUp = (id: FriendId, code: string) => call<{ name: string; status: FriendInfo['status'] | null }>(id, 'GET', `/friends/${code}`);
export const loadSuggestions = async (id: FriendId) => (await call<{ people: Suggestion[] }>(id, 'GET', '/suggest')).people;
export const hideSuggestion = (id: FriendId, code: string) => call(id, 'DELETE', `/suggest/${code}`);
export const setSuggest = (id: FriendId, on: boolean) => call(id, 'PUT', '/me/suggest', { on });
export const newInvite = (id: FriendId) => call<{ invite: string }>(id, 'POST', '/me/invite');
/** 방해 링크를 새로 만든다. 예전 주소는 바로 안 열린다 */
export const newLive = (id: FriendId) => call<{ live: string }>(id, 'POST', '/me/live');
export type ReportReason = 'name' | 'threat' | 'other';
/** 신고할 사람. id는 서버가 붙인 값: app-코드(앱 이용자) 또는 web-무작위 값(웹으로 들어온 사람) */
export interface Reported { id: string; name: string }
export const report = (id: FriendId, who: Reported, reason: ReportReason) => call(id, 'POST', '/report', { target: who.id, name: who.name, reason });
export const removeFriend = (id: FriendId, code: string) => call(id, 'DELETE', `/friends/${code}`);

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
    ws.onopen = () => { if (this.ws !== ws) return; this.retry = 0; this.on.status(true); };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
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

  /** 열려 있어 보여도 죽은 연결(와이파이에서 LTE로 바뀜, 앱이 멈췄다 깨어남)을 버리고 바로 새로 붙는다 */
  reconnect(): void {
    if (this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    const old = this.ws;
    this.ws = null; // 예전 연결이 닫혀도 onclose가 또 붙지 않게 먼저 비운다
    try { old?.close(); } catch { /* 이미 닫힘 */ }
    this.on.status(false);
    this.open();
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }
}

/**
 * 링크와 상관없이 친구에게 '뛰는 중'으로 보이게 한다. 뛰었다는 것 말고는 아무것도 안 보낸다.
 * 앱이 갑자기 꺼지면 서버가 10분 뒤에 알아서 끈다.
 */
export class Presence {
  private sentAt = 0;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private id: FriendId) {}

  /** 뛰는 동안 자주 불러도 된다. 3분에 한 번만 보낸다 */
  keep(): void {
    const now = Date.now();
    if (now - this.sentAt < 3 * 60_000) return;
    this.sentAt = now;
    this.send(true);
  }

  end(): void { if (this.sentAt) this.send(false); }

  // 끝났다는 소식이 앞서 보낸 것보다 먼저 도착하지 않게 차례대로
  private send(on: boolean) { this.queue = this.queue.then(() => setRunning(this.id, on)).catch(() => undefined); }
}

/** 이만큼 답이나 소식이 없으면 연결이 죽은 걸로 본다 */
const QUIET_MS = 15_000;

/** 러닝 화면에 보여 줄 링크 상황 */
export interface CrewInfo {
  online: boolean;
  watching: number;
  /** 모르는 사람을 다 내보내서 친구만 보는 중. 서버가 됐다고 알려 줘야 켜진다 */
  only: boolean;
  /** 보고 있는 사람 (최대 50명, 친구 먼저) */
  who: Watcher[];
  /** 마지막으로 페이스를 바꾼 사람 */
  last: { id: string; name: string; move: FriendMove } | null;
}

/** 러너 쪽. 들어온 사람이 누른 버튼을 엔진에 넘기고(받아줄지는 엔진의 안전 규칙이 정함) 결과와 지금 상태를 돌려준다 */
export class RunRoom {
  info: CrewInfo = { online: false, watching: 0, only: false, who: [], last: null };
  private link: Link<ToRunner>;
  private lastState = '';
  /** 바뀌면 바로 알려야 하는 것들 */
  private lastStatus = '';
  private lastRun = '';
  private lastSentAt = 0;
  /** 답을 못 받은 가장 오래된 상태를 보낸 때. 다 받았으면 0 */
  private waitingFrom = 0;
  /** 답을 해 주는 서버인지. 예전 서버는 답이 없어서 기다리면 안 된다 */
  private acks = false;

  constructor(id: FriendId, runId: string, onPress: (move: FriendMove, name: string, who: string) => { ok: boolean; text: string }, private onChange: () => void) {
    this.link = new Link<ToRunner>(id, `/run?run=${runId}`, {
      status: (online) => { this.lastState = ''; this.lastRun = ''; this.waitingFrom = 0; this.set({ online }); },
      message: (m) => {
        if (m.t === 'ack') { this.acks = true; this.waitingFrom = 0; } else if (m.t === 'press') {
          const who = m.reqId.split(':')[0]!;
          const r = onPress(m.move, m.name, who);
          this.link.send({ t: 'result', reqId: m.reqId, ok: r.ok, text: r.text });
          if (r.ok) this.set({ last: { id: who, name: m.name, move: m.move } });
        } else if (m.t === 'crew') { if (m.watching > this.info.watching) this.lastSentAt = 0; this.set({ watching: m.watching, only: m.only === true, who: m.who ?? [] }); }
      },
    });
    this.link.open();
  }

  /**
   * 상태 보내기. 매초 보내면 폰의 통신 칩이 러닝 내내 못 쉬어서 배터리를 많이 쓴다.
   * - 멈춤, 목표가 바뀜, 버튼이 열리거나 잠김: 바로
   * - 누가 보고 있으면 2초에 한 번, 아무도 없으면 8초에 한 번 (서버는 15초 조용하면 끊긴 걸로 본다)
   */
  sendState(state: RunnerState): void {
    const json = JSON.stringify({ t: 'state', state });
    const now = Date.now();
    if (this.acks && this.waitingFrom && now - this.waitingFrom > QUIET_MS) {
      this.waitingFrom = 0;
      this.link.reconnect();
      return; // 붙으면 다음 차례에 지금 상태를 보낸다
    }
    const status = [state.status, ...(this.info.watching ? [state.gearName, state.targetPace, ...Object.values(state.no).map((x) => (x ? 1 : 0))] : [])].join();
    const every = this.info.watching && json !== this.lastState ? 1900 : 7900;
    if (now - this.lastSentAt < (status !== this.lastStatus ? 900 : every) && state.status === this.lastRun) return;
    if (this.link.send(json)) { this.lastState = json; this.lastStatus = status; this.lastRun = state.status; this.lastSentAt = now; this.waitingFrom ||= now; }
  }

  /** 모르는 사람을 다 내보내거나 다시 받는다. 연결이 끊겨서 못 보냈으면 false */
  friendsOnly(on: boolean): boolean { return this.link.send({ t: 'only', on }); }

  /** 마지막으로 바꾼 사람을 막는다 (친구와 웹은 이번 러닝만). 막은 사람을 돌려준다 (연결이 끊겨서 못 막았으면 null) */
  blockLast(): Reported | null {
    return this.info.last && this.block(this.info.last);
  }

  block(who: Reported): Reported | null {
    if (!this.link.send({ t: 'block', id: who.id })) return null;
    if (this.info.last?.id === who.id) this.set({ last: null });
    return { id: who.id, name: who.name };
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

/** 러너의 폰이 다른 언어로 보낸 기어 이름과 못 누르는 이유를 내 언어로 */
function mine(l: LiveInfo): LiveInfo {
  const s = l.state, lang = getLang();
  if (!s) return l;
  const no = Object.fromEntries(Object.entries(s.no).map(([k, v]) => [k, v && inLang(v, lang)])) as RunnerState['no'];
  return { ...l, state: { ...s, gearName: inLang(s.gearName, lang), no } };
}

/** 친구 쪽. 달리는 친구를 보고 조종한다. via(방해 링크 값)는 친구가 아닌데 방해 링크에서 앱으로 넘어왔을 때만 */
export function watchFriend(id: FriendId, code: string, via: string, on: {
  live: (l: LiveInfo) => void; event: (e: { name: string; ok: boolean; text: string }) => void; say: (text: string) => void; status: (online: boolean) => void;
}) {
  let heard = Date.now(), running = false;
  const link = new Link<ToGuest>(id, `/watch/${code}?t=${via}`, {
    status: on.status,
    message: (m) => { heard = Date.now(); if (m.t === 'live') { running = !!m.state; on.live(mine(m)); } else if (m.t === 'event') on.event({ ...m, text: inLang(m.text, getLang()) }); else if (m.t === 'say') on.say(inLang(m.text, getLang())); },
  });
  link.open();
  // 뛰는 중이면 늦어도 5초마다 소식이 온다. 오래 조용하면 연결이 죽은 것이다
  const timer = setInterval(() => {
    if (!running || Date.now() - heard < QUIET_MS) return;
    heard = Date.now();
    link.reconnect();
  }, 3000);
  return {
    press: (move: FriendMove) => link.send({ t: 'press', move }),
    close: () => { clearInterval(timer); link.close(); },
  };
}
