import { getRandomBytes } from 'expo-crypto';
import type { CrowdMove } from '@mirun/pace-engine';

/**
 * 친구 조종 모드: 중계 서버(apps/friend-relay)에 러너로 붙는다.
 * 친구가 누른 버튼을 받아서 엔진에 넘기고(받아줄지는 엔진의 안전 규칙이 정함), 결과와 지금 상태를 돌려준다.
 *
 * 서버 주소는 빌드할 때 EXPO_PUBLIC_FRIEND_URL로 넣는다 (예: https://mirun-friend.<계정>.workers.dev).
 * 없으면 친구 조종 버튼을 숨긴다.
 *
 * 방은 두 종류: 러닝마다 새로 만드는 친구 방(/r/…)과, 인스타에 걸어 두는 안 바뀌는 구경꾼 방(/live/…, 투표로 하나만 온다).
 */
export const FRIEND_URL = (process.env.EXPO_PUBLIC_FRIEND_URL ?? '').replace(/\/+$/, '');
export const friendEnabled = () => /^https?:\/\//.test(FRIEND_URL);

/** 서버 protocol.ts의 RunnerState와 같은 모양 */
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
  attack: string | null;
  mercy: string | null;
  faster: string | null;
  slower: string | null;
  attacksLeft: number;
  mercyLeft: number;
  waitS: number;
  bpm?: number;
}

type Incoming =
  | { t: 'press'; reqId: string; move: CrowdMove; name: string }
  | { t: 'friends'; count: number; names: string[] };

export interface FriendRoomInfo {
  link: string;
  online: boolean;
  count: number;
  names: string[];
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
function randomId(len: number): string {
  const bytes = getRandomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** 인스타에 걸어 두는 내 링크. key가 있어야 러너로 붙을 수 있어서 이 폰에만 저장한다 */
export interface CrowdLink { room: string; key: string }

export const crowdUrl = (link: CrowdLink) => `${FRIEND_URL}/live/${link.room}`;

/** 새 링크를 만들고 서버에 내 것으로 등록한다. 등록 안 된 링크를 올리면 남이 가로챌 수 있어서, 실패하면 링크를 안 준다 */
export async function createCrowdLink(): Promise<CrowdLink> {
  const link = { room: randomId(12), key: randomId(32) };
  const res = await fetch(`${FRIEND_URL}/api/rooms/${link.room}/claim`, { method: 'POST', body: link.key });
  if (!res.ok) throw new Error(`서버가 링크를 못 만들었어요 (${res.status})`);
  return link;
}

export class FriendRoom {
  private readonly room: string;
  private readonly key: string;
  private ws: WebSocket | null = null;
  private retry = 0;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastState = '';
  private lastSentAt = 0;
  info: FriendRoomInfo;

  constructor(
    private onPress: (move: CrowdMove, name: string) => { ok: boolean; text: string },
    private onChange: () => void,
    private crowd?: CrowdLink,
  ) {
    this.room = crowd?.room ?? randomId(10);
    this.key = crowd?.key ?? randomId(32);
    this.info = { link: crowd ? crowdUrl(crowd) : `${FRIEND_URL}/r/${this.room}`, online: false, count: 0, names: [] };
  }

  open(): void {
    this.closed = false;
    this.connect();
  }

  /** 상태 보내기. 바뀐 게 없으면 5초에 한 번만 */
  sendState(state: RunnerState): void {
    const json = JSON.stringify({ t: 'state', state });
    const now = Date.now();
    const due = json !== this.lastState ? now - this.lastSentAt >= 900 : now - this.lastSentAt >= 5000;
    if (!due) return;
    if (this.send(json)) { this.lastState = json; this.lastSentAt = now; }
  }

  end(): void {
    this.send(JSON.stringify({ t: 'end' }));
    this.close();
  }

  close(): void {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
  }

  private connect() {
    if (this.closed) return;
    const url = `${FRIEND_URL.replace(/^http/, 'ws')}/api/rooms/${this.room}/runner?key=${this.key}${this.crowd ? '&mode=crowd' : ''}`;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.info = { ...this.info, online: true };
      this.lastState = '';
      this.onChange();
    };
    ws.onmessage = (ev) => {
      let m: Incoming;
      try { m = JSON.parse(String(ev.data)) as Incoming; } catch { return; }
      if (m.t === 'press') {
        const r = this.onPress(m.move, m.name);
        this.send(JSON.stringify({ t: 'result', reqId: m.reqId, ok: r.ok, text: r.text }));
      } else if (m.t === 'friends') {
        this.info = { ...this.info, count: m.count, names: m.names };
        this.onChange();
      }
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.info = { ...this.info, online: false };
      this.onChange();
      if (this.closed) return;
      // 터널·지하차도에서 끊겨도 다시 붙는다
      this.retry = Math.min(this.retry + 1, 5);
      this.retryTimer = setTimeout(() => this.connect(), 1000 * 2 ** this.retry);
    };
  }

  private send(json: string): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    try { this.ws.send(json); return true; } catch { return false; }
  }
}
