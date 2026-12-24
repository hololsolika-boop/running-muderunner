import { DurableObject } from 'cloudflare:workers';

import { crowdPage } from './crowd-page';
import { friendPage } from './page';
import type { CrowdMove, CrowdMsg, FriendMove, FriendMsg, Round, RunnerMsg, RunnerState, ToCrowd, ToFriend, ToRunner } from './protocol';

/**
 * 친구 조종 모드 중계 서버.
 *
 * 방 하나 = 러닝 하나 = Durable Object 하나. 러너 앱과 친구 브라우저가 같은 방에 WebSocket으로 붙는다.
 * 서버는 판단을 안 한다: 친구 버튼은 러너 앱에 전달만 하고, 받아줄지는 앱의 페이스 엔진(안전 규칙)이 정한다.
 * 서버는 남용만 막는다: 친구 한 명당 8초에 한 번, 방당 친구 50명, 이름 8글자.
 *
 * 방은 두 종류다.
 * - friend: 러닝마다 새로 생기는 방. 친구가 이름을 넣고 버튼을 누르면 바로 러너에게 간다.
 * - crowd: 인스타 프로필·스토리에 걸어 두는, 주소가 안 바뀌는 방. 누가 들어올지 모르니 이름을 안 받고, 투표로 하나만 러너에게 간다.
 *   러너가 앱에서 연 동안에만 달리는 중으로 보이고, 끝나면 마지막 상태를 지운다.
 *
 * GET  /r/:room                       친구용 웹 페이지 (앱 없이 링크로 참여)
 * GET  /live/:room                    구경꾼용 웹 페이지
 * POST /api/rooms/:room/claim         crowd 방 주인 등록 (본문 = key). 링크를 올리기 전에 해 둬야 남이 못 가져간다
 * GET  /api/rooms/:room/runner?key=K  러너 WebSocket. 처음 붙은 key가 그 방의 주인. crowd 방은 &mode=crowd
 * GET  /api/rooms/:room/friend?name=N 친구 WebSocket
 * GET  /api/rooms/:room/crowd?v=ID    구경꾼 WebSocket. v = 브라우저마다 하나인 무작위 값 (한 사람 한 표)
 */
export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  /** 시험할 때만 투표 시간을 줄인다 */
  VOTE_MS?: string;
}

const ROOM_RE = /^[a-z0-9]{8,16}$/;
const PRESS_GAP_MS = 8000;
const MAX_FRIENDS = 50;
/** 마지막 활동 뒤 이만큼 지나면 방 데이터 삭제 */
const ROOM_TTL_MS = 12 * 3600_000;
const MOVES: FriendMove[] = ['boar', 'police', 'mercy'];
/** 동점이면 앞에 있는(러너에게 더 편한) 쪽이 이긴다 */
const CROWD_MOVES: CrowdMove[] = ['mercy', 'slower', 'faster', 'police', 'boar'];
const MAX_CROWD = 500;
const VOTE_MS = 20_000;
/** crowd 방에서 러너가 '끝내기' 없이 사라지면(앱 꺼짐) 이만큼 뒤엔 안 뛰는 중으로 보여준다 */
const STALE_MS = 10 * 60_000;
const VOTE_GAP_MS = 500;
/** 같은 인터넷 주소에서 한 투표에 넣을 수 있는 표. 통신사는 여러 사람이 주소를 같이 써서 넉넉하게 둔다 */
const VOTES_PER_IP = 30;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const page = url.pathname.match(/^\/(r|live)\/([a-z0-9]+)\/?$/);
    if (page) {
      if (!ROOM_RE.test(page[2]!)) return new Response('없는 방이에요.', { status: 404 });
      return new Response(page[1] === 'live' ? crowdPage(page[2]!) : friendPage(page[2]!), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:",
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
        },
      });
    }
    const api = url.pathname.match(/^\/api\/rooms\/([a-z0-9]+)\/(runner|friend|crowd|claim)$/);
    if (api) {
      if (!ROOM_RE.test(api[1]!)) return new Response('bad room', { status: 400 });
      if (api[2] === 'claim') {
        if (req.method !== 'POST') return new Response('POST only', { status: 405 });
        return env.ROOMS.get(env.ROOMS.idFromName(api[1]!)).fetch(req);
      }
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('websocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(api[1]!)).fetch(req);
    }
    if (url.pathname === '/') return new Response('미친런닝 친구 조종 서버', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    return new Response('not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

interface Attachment {
  role: 'runner' | 'friend' | 'crowd';
  /** crowd는 브라우저가 만든 무작위 값, 나머지는 서버가 정한 값 */
  id: string;
  name: string;
  lastPress: number;
  ip?: string;
}

type Mode = 'friend' | 'crowd';
interface Vote { move: CrowdMove; ip: string }

export class Room extends DurableObject<Env> {
  /** 진행 중인 투표. 20초짜리라 저장하지 않는다 (서버가 쉬다 깨면 새로 시작) */
  private round: { endsAt: number; votes: Map<string, Vote> } | null = null;
  /** 러너에게 보내고 답을 기다리는 투표 결과 */
  private pending: { reqId: string; move: CrowdMove; votes: number; total: number } | null = null;
  private toldWatching = -1;

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const role = url.pathname.split('/').pop() as 'runner' | 'friend' | 'crowd' | 'claim';
    if (role === 'claim') return (await this.own(await req.text(), 'crowd')) ?? new Response('ok');
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    if (role === 'runner') {
      const mode: Mode = url.searchParams.get('mode') === 'crowd' ? 'crowd' : 'friend';
      const denied = await this.own(url.searchParams.get('key') ?? '', mode);
      if (denied) return denied;
      // 앱이 다시 붙으면 예전 연결은 닫는다
      for (const old of this.ctx.getWebSockets('runner')) old.close(4000, 'replaced');
      await this.ctx.storage.put('ended', false);
      this.ctx.acceptWebSocket(server, ['runner']);
      server.serializeAttachment({ role, id: 'runner', name: '', lastPress: 0 } satisfies Attachment);
      this.toFriends({ t: 'online', online: true });
      if (mode === 'crowd') { this.toldWatching = -1; this.tellWatching(); await this.sendLive(); }
      else this.sendFriendsToRunner();
    } else if (role === 'crowd') {
      if ((await this.ctx.storage.get<Mode>('mode')) !== 'crowd') return new Response('no such link', { status: 404 });
      if (this.ctx.getWebSockets('crowd').length >= MAX_CROWD) return new Response('room full', { status: 429 });
      const v = url.searchParams.get('v') ?? '';
      const me: Attachment = {
        role, id: /^[a-z0-9]{12,40}$/.test(v) ? v : crypto.randomUUID(), name: '', lastPress: 0,
        ip: (await sha256(`${url.pathname}:${req.headers.get('cf-connecting-ip') ?? ''}`)).slice(0, 16),
      };
      this.ctx.acceptWebSocket(server, ['crowd']);
      server.serializeAttachment(me);
      await this.sendLive([server]);
    } else {
      if ((await this.ctx.storage.get<Mode>('mode')) === 'crowd') return new Response('vote only', { status: 403 });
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
    else if (me.role === 'crowd') await this.fromCrowd(ws, me, msg as CrowdMsg);
    else this.fromFriend(ws, me, msg as FriendMsg);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const me = ws.deserializeAttachment() as Attachment | null;
    if (me?.role === 'runner') {
      if (!this.ctx.getWebSockets('runner').some((w) => w !== ws)) {
        this.toFriends({ t: 'online', online: false });
        this.round = null;
        await this.sendLive(undefined, false);
      }
    } else if (me?.role === 'friend') {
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
      // 인스타에 걸어 둔 링크는 주인 정보를 남긴다. 지우면 다른 사람이 그 주소를 차지할 수 있다
      if ((await this.ctx.storage.get<Mode>('mode')) === 'crowd') await this.ctx.storage.delete(['state', 'stateAt', 'lastActive']);
      else await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  private async fromRunner(msg: RunnerMsg) {
    if (msg?.t === 'state' && msg.state && typeof msg.state === 'object') {
      const state = sanitizeState(msg.state);
      await this.ctx.storage.put({ state, stateAt: Date.now() });
      this.toFriends({ t: 'state', state });
      if ((await this.ctx.storage.get<Mode>('mode')) === 'crowd') {
        this.closeRound(state);
        this.tellWatching();
        await this.sendLive();
      }
    } else if (msg?.t === 'result' && typeof msg.reqId === 'string') {
      const text = String(msg.text ?? '').slice(0, 200);
      if (this.pending?.reqId === msg.reqId) {
        const { move, votes, total } = this.pending;
        this.pending = null;
        this.toCrowd({ t: 'decided', move, votes, total, ok: !!msg.ok, text });
      }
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
      if ((await this.ctx.storage.get<Mode>('mode')) === 'crowd') {
        // 링크가 계속 걸려 있으므로 언제 얼마나 뛰었는지 남기지 않는다
        await this.ctx.storage.delete(['state', 'stateAt']);
        this.round = null;
        await this.sendLive();
      }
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

  /** 방 주인 확인. 처음 온 key가 주인이 된다. 안 맞으면 거절 응답을 돌려준다 */
  private async own(key: string, mode: Mode): Promise<Response | null> {
    if (key.length < 16 || key.length > 128) return new Response('bad key', { status: 403 });
    const hash = await sha256(key);
    const owner = await this.ctx.storage.get<string>('owner');
    if (owner && owner !== hash) return new Response('not your room', { status: 403 });
    const now = (await this.ctx.storage.get<Mode>('mode')) ?? (owner ? 'friend' : mode);
    if (now !== mode) return new Response('wrong mode', { status: 403 });
    if (!owner) await this.ctx.storage.put({ owner: hash, mode });
    return null;
  }

  private async fromCrowd(ws: WebSocket, me: Attachment, msg: CrowdMsg) {
    if (msg?.t !== 'vote' || !CROWD_MOVES.includes(msg.move)) return;
    const now = Date.now();
    if (now - me.lastPress < VOTE_GAP_MS) return;
    me.lastPress = now;
    ws.serializeAttachment(me);
    const no = (text: string) => this.send(ws, { t: 'no', text });
    if (!this.runner()) return no('러너 폰이 잠깐 연결이 끊겼어요. 조금 뒤에 다시 눌러요.');
    const state = await this.ctx.storage.get<RunnerState>('state');
    const why = blocked(state, msg.move);
    if (why) return no(why);
    if (this.pending) return no('방금 투표가 끝났어요. 결과 나오면 다시 눌러요.');
    const ip = me.ip ?? '';
    this.round ??= { endsAt: now + (Number(this.env.VOTE_MS) || VOTE_MS), votes: new Map() };
    const { votes } = this.round;
    if (!votes.has(me.id) && [...votes.values()].filter((v) => v.ip === ip).length >= VOTES_PER_IP) return no('같은 와이파이에서 표가 너무 많이 왔어요. 다음 투표에 눌러요.');
    votes.set(me.id, { move: msg.move, ip });
    await this.sendLive([ws]);
  }

  /** 시간이 다 된 투표를 끝낸다. 타이머 대신 1초마다 오는 러너 상태에 맞춰 부른다 */
  private closeRound(state: RunnerState) {
    if (this.pending && Date.now() - Number(this.pending.reqId.split(':')[2]) > 10_000) this.pending = null;
    if (!this.round || Date.now() < this.round.endsAt) return;
    const counts = tally(this.round.votes);
    const total = this.round.votes.size;
    this.round = null;
    // 투표하는 사이에 못 하게 된 것(기어가 바뀌는 등)은 빼고 고른다
    const open = CROWD_MOVES.filter((m) => counts[m] && !blocked(state, m));
    const runner = this.runner();
    if (!open.length || !runner) {
      const top = CROWD_MOVES.filter((m) => counts[m]).sort((a, b) => counts[b]! - counts[a]!)[0];
      if (top) this.toCrowd({ t: 'decided', move: top, votes: counts[top]!, total, ok: false, text: blocked(state, top) ?? '러너 폰이 잠깐 연결이 끊겼어요.' });
      return;
    }
    const move = open.reduce((a, b) => (counts[b]! > counts[a]! ? b : a));
    const votes = counts[move]!;
    this.pending = { reqId: `crowd:${move}:${Date.now()}`, move, votes, total };
    this.send(runner, { t: 'press', reqId: this.pending.reqId, move, name: `구경꾼 ${votes}명` });
  }

  private async sendLive(to: WebSocket[] = this.ctx.getWebSockets('crowd'), online = this.runner() !== null) {
    if (!to.length) return;
    let state = (await this.ctx.storage.get<RunnerState>('state')) ?? null;
    const ended = (await this.ctx.storage.get<boolean>('ended')) ?? false;
    if (!online && Date.now() - ((await this.ctx.storage.get<number>('stateAt')) ?? 0) > STALE_MS) state = null;
    const round: Round | null = this.round && { leftMs: Math.max(0, this.round.endsAt - Date.now()), counts: tally(this.round.votes) };
    const watching = this.ctx.getWebSockets('crowd').length;
    for (const w of to) {
      const mine = this.round?.votes.get((w.deserializeAttachment() as Attachment).id)?.move ?? null;
      this.send(w, { t: 'live', state, online, watching, ended, round, mine });
    }
  }

  /** 러너에게 구경꾼 수. 들어올 때마다 보내지 않고 바뀌었을 때만 1초에 한 번쯤 */
  private tellWatching() {
    const count = this.ctx.getWebSockets('crowd').length;
    const runner = this.runner();
    if (!runner || count === this.toldWatching) return;
    this.toldWatching = count;
    this.send(runner, { t: 'friends', count, names: [] });
  }

  private toCrowd(msg: ToCrowd) {
    for (const w of this.ctx.getWebSockets('crowd')) this.send(w, msg);
  }

  private runner(): WebSocket | null {
    // 앱이 다시 붙은 직후엔 닫히는 중인 예전 연결이 같이 잡힌다
    return this.ctx.getWebSockets('runner').find((w) => w.readyState === WebSocket.OPEN) ?? null;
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

  private send(ws: WebSocket, msg: ToFriend | ToCrowd | ToRunner) {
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

/** 지금 못 고르는 이유. 고를 수 있으면 null */
function blocked(s: RunnerState | null | undefined, move: CrowdMove): string | null {
  if (!s) return '러너를 기다리는 중이에요.';
  if (s.status !== 'running') return '지금 잠깐 쉬는 중이에요.';
  if (move === 'faster' || move === 'slower') return s[move] === undefined ? '러너 앱을 업데이트해야 쓸 수 있어요.' : s[move];
  return move === 'mercy' ? s.mercy : s.attack;
}

function tally(votes: Map<string, Vote>): Partial<Record<CrowdMove, number>> {
  const out: Partial<Record<CrowdMove, number>> = {};
  for (const { move } of votes.values()) out[move] = (out[move] ?? 0) + 1;
  return out;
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
    faster: s.faster === undefined ? undefined : reason(s.faster),
    slower: s.slower === undefined ? undefined : reason(s.slower),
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
