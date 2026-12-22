import { DurableObject } from 'cloudflare:workers';

import { friendPage } from './page';
import type { FriendMove, FriendMsg, RunnerMsg, RunnerState, ToFriend, ToRunner } from './protocol';

/**
 * 친구 조종 모드 중계 서버.
 *
 * 방 하나 = 러닝 하나 = Durable Object 하나. 러너 앱과 친구 브라우저가 같은 방에 WebSocket으로 붙는다.
 * 서버는 판단을 안 한다: 친구 버튼은 러너 앱에 전달만 하고, 받아줄지는 앱의 페이스 엔진(안전 규칙)이 정한다.
 * 서버는 남용만 막는다: 친구 한 명당 8초에 한 번, 방당 친구 50명, 이름 8글자.
 *
 * GET  /r/:room                       친구용 웹 페이지 (앱 없이 링크로 참여)
 * GET  /api/rooms/:room/runner?key=K  러너 WebSocket. 처음 붙은 key가 그 방의 주인
 * GET  /api/rooms/:room/friend?name=N 친구 WebSocket
 */
export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

const ROOM_RE = /^[a-z0-9]{8,16}$/;
const PRESS_GAP_MS = 8000;
const MAX_FRIENDS = 50;
/** 마지막 활동 뒤 이만큼 지나면 방 데이터 삭제 */
const ROOM_TTL_MS = 12 * 3600_000;
const MOVES: FriendMove[] = ['boar', 'police', 'mercy'];

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const page = url.pathname.match(/^\/r\/([a-z0-9]+)\/?$/);
    if (page) {
      if (!ROOM_RE.test(page[1]!)) return new Response('없는 방이에요.', { status: 404 });
      return new Response(friendPage(page[1]!), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:",
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
        },
      });
    }
    const api = url.pathname.match(/^\/api\/rooms\/([a-z0-9]+)\/(runner|friend)$/);
    if (api) {
      if (!ROOM_RE.test(api[1]!)) return new Response('bad room', { status: 400 });
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('websocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(api[1]!)).fetch(req);
    }
    if (url.pathname === '/') return new Response('미친런닝 친구 조종 서버', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

interface Attachment {
  role: 'runner' | 'friend';
  id: string;
  name: string;
  lastPress: number;
}

export class Room extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const role = url.pathname.endsWith('/runner') ? 'runner' : 'friend';
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    if (role === 'runner') {
      const key = url.searchParams.get('key') ?? '';
      if (key.length < 16 || key.length > 128) return new Response('bad key', { status: 403 });
      const hash = await sha256(key);
      const owner = await this.ctx.storage.get<string>('owner');
      if (owner && owner !== hash) return new Response('not your room', { status: 403 });
      if (!owner) await this.ctx.storage.put('owner', hash);
      // 앱이 다시 붙으면 예전 연결은 닫는다
      for (const old of this.ctx.getWebSockets('runner')) old.close(4000, 'replaced');
      await this.ctx.storage.put('ended', false);
      this.ctx.acceptWebSocket(server, ['runner']);
      server.serializeAttachment({ role, id: 'runner', name: '', lastPress: 0 } satisfies Attachment);
      this.toFriends({ t: 'online', online: true });
      this.sendFriendsToRunner();
    } else {
      if (this.ctx.getWebSockets('friend').length >= MAX_FRIENDS) return new Response('room full', { status: 429 });
      const name = cleanName(url.searchParams.get('name'));
      this.ctx.acceptWebSocket(server, ['friend']);
      server.serializeAttachment({ role, id: crypto.randomUUID(), name, lastPress: 0 } satisfies Attachment);
      const state = (await this.ctx.storage.get<RunnerState>('state')) ?? null;
      const ended = (await this.ctx.storage.get<boolean>('ended')) ?? false;
      this.send(server, { t: 'hello', state, online: this.runner() !== null, friends: this.ctx.getWebSockets('friend').length, ended });
      this.toFriends({ t: 'friends', count: this.ctx.getWebSockets('friend').length });
      this.sendFriendsToRunner();
    }
    await this.touch();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let msg: unknown;
    try { msg = JSON.parse(raw); } catch { return; }
    const me = ws.deserializeAttachment() as Attachment;
    if (me.role === 'runner') await this.fromRunner(msg as RunnerMsg);
    else this.fromFriend(ws, me, msg as FriendMsg);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const me = ws.deserializeAttachment() as Attachment | null;
    if (me?.role === 'runner') {
      if (!this.ctx.getWebSockets('runner').some((w) => w !== ws)) this.toFriends({ t: 'online', online: false });
    } else {
      const count = this.ctx.getWebSockets('friend').filter((w) => w !== ws).length;
      this.toFriends({ t: 'friends', count }, ws);
      this.sendFriendsToRunner(ws);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const last = (await this.ctx.storage.get<number>('lastActive')) ?? 0;
    if (Date.now() - last >= ROOM_TTL_MS && this.ctx.getWebSockets().length === 0) {
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  private async fromRunner(msg: RunnerMsg) {
    if (msg?.t === 'state' && msg.state && typeof msg.state === 'object') {
      const state = sanitizeState(msg.state);
      await this.ctx.storage.put('state', state);
      this.toFriends({ t: 'state', state });
    } else if (msg?.t === 'result' && typeof msg.reqId === 'string') {
      const text = String(msg.text ?? '').slice(0, 200);
      for (const w of this.ctx.getWebSockets('friend')) {
        const a = w.deserializeAttachment() as Attachment;
        if (msg.reqId.startsWith(`${a.id}:`)) {
          this.send(w, { t: 'result', ok: !!msg.ok, text });
          if (msg.ok) {
            const move = msg.reqId.split(':')[1] as FriendMove;
            this.toFriends({ t: 'event', name: a.name, move: MOVES.includes(move) ? move : 'boar', text });
          }
        }
      }
    } else if (msg?.t === 'end') {
      await this.ctx.storage.put('ended', true);
      this.toFriends({ t: 'end' });
    }
    await this.touch();
  }

  private fromFriend(ws: WebSocket, me: Attachment, msg: FriendMsg) {
    if (msg?.t !== 'press' || !MOVES.includes(msg.move)) return;
    const now = Date.now();
    if (now - me.lastPress < PRESS_GAP_MS) {
      this.send(ws, { t: 'result', ok: false, text: '손가락 좀 쉬어요. 몇 초 뒤에 다시.' });
      return;
    }
    const runner = this.runner();
    if (!runner) {
      this.send(ws, { t: 'result', ok: false, text: '러너 폰이 잠깐 연결이 끊겼어요. 조금 뒤에 다시 눌러요.' });
      return;
    }
    me.lastPress = now;
    ws.serializeAttachment(me);
    this.send(runner, { t: 'press', reqId: `${me.id}:${msg.move}:${now}`, move: msg.move, name: me.name });
  }

  private runner(): WebSocket | null {
    return this.ctx.getWebSockets('runner')[0] ?? null;
  }

  private sendFriendsToRunner(except?: WebSocket) {
    const runner = this.runner();
    if (!runner) return;
    const friends = this.ctx.getWebSockets('friend').filter((w) => w !== except);
    const names = friends.map((w) => (w.deserializeAttachment() as Attachment).name).slice(0, 20);
    this.send(runner, { t: 'friends', count: friends.length, names });
  }

  private toFriends(msg: ToFriend, except?: WebSocket) {
    for (const w of this.ctx.getWebSockets('friend')) if (w !== except) this.send(w, msg);
  }

  private send(ws: WebSocket, msg: ToFriend | ToRunner) {
    try { ws.send(JSON.stringify(msg)); } catch { /* 이미 닫힘 */ }
  }

  private async touch() {
    await this.ctx.storage.put('lastActive', Date.now());
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }
}

/** 앱의 cleanFriendName과 같은 규칙 */
export function cleanName(raw: string | null | undefined): string {
  const s = Array.from(String(raw ?? '').replace(/[\u0000-\u001f{}<>\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8).join('').trim();
  return s || '익명의 친구';
}

const str = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const reason = (v: unknown) => (v == null ? null : str(v, 80));

function sanitizeState(s: RunnerState): RunnerState {
  return {
    runner: str(s.runner, 12) || '러너',
    status: s.status === 'paused' || s.status === 'finished' ? s.status : 'running',
    gear: s.gear ? str(s.gear, 12) : undefined,
    gearName: str(s.gearName, 40),
    emoji: str(s.emoji, 8),
    targetPace: num(s.targetPace),
    currentPace: s.currentPace == null ? null : num(s.currentPace),
    distanceM: num(s.distanceM),
    elapsedS: num(s.elapsedS),
    attack: reason(s.attack),
    mercy: reason(s.mercy),
    attacksLeft: num(s.attacksLeft),
    mercyLeft: num(s.mercyLeft),
    waitS: num(s.waitS),
    bpm: s.bpm == null ? undefined : num(s.bpm),
  };
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
