import { DurableObject } from 'cloudflare:workers';

import { invitePage } from './page';
import type { FriendInfo, FriendMove, FriendStatus, Grant, MeInfo, RunnerMsg, RunnerState, ToRunner, ToWatcher, WatcherMsg } from './protocol';

/**
 * 친구 서버: 친구 추가, 조종 권한, 러닝 중 조종 중계.
 *
 * 사람 하나 = Durable Object 하나. 로그인 대신 앱이 만든 (친구 코드, 비밀 키) 한 쌍이 그 사람이다.
 * 코드는 남에게 알려 주는 것이고, 비밀 키는 폰 밖으로 안 나온다 (서버에는 해시만 둔다).
 *
 * 조종 규칙
 * - 서로 수락한 친구만 러닝을 볼 수 있고, 권한을 받은 친구만 조종할 수 있다. 처음엔 구경만.
 * - 운전대는 하나. 한 번에 한 명만 조종한다. 3분은 보장되고, 그 뒤엔 기다리는 사람이 있으면 넘어간다.
 * - 버튼을 받아줄지는 러너 앱의 페이스 엔진(안전 규칙)이 마지막에 정한다.
 *
 * GET    /add/:code                 인스타 등에 올리는 친구 추가 링크 (웹 페이지)
 * 아래는 전부 Authorization: Bearer <코드>.<비밀 키>
 * PUT    /api/me                    {name} 등록 또는 이름 바꾸기
 * GET    /api/me                    내 정보와 친구 목록
 * DELETE /api/me                    전부 지우기
 * POST   /api/friends/:code         친구 신청. 상대가 이미 신청했으면 바로 친구
 * DELETE /api/friends/:code         거절·취소·끊기. 그 사람이 다시 신청해도 나에겐 안 보인다 (내가 신청하면 풀림)
 * PUT    /api/friends/:code/grant   {grant}
 * 아래 둘은 WebSocket이라 ?me=<코드>&key=<비밀 키>
 * GET    /api/run?run=ID            러너
 * GET    /api/watch/:code           친구
 */
export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  /** 시험할 때만 운전대 보장 시간을 줄인다 */
  TURN_MS?: string;
}

const CODE = '[a-z2-9]{8}';
const CODE_RE = new RegExp(`^${CODE}$`);
const KEY_RE = /^[a-z0-9]{32,64}$/;
const MAX_FRIENDS = 50;
const MAX_REFUSED = 300;
const PRESS_GAP_MS = 2000;
const ASK_GAP_MS = 60_000;
const TURN_MS = 3 * 60_000;
/** 운전대 잡은 친구의 연결이 끊기면 이만큼 기다렸다가 놓은 걸로 본다 */
const GONE_MS = 20_000;
/** '끝내기' 없이 사라진 러닝(앱 꺼짐)은 이만큼 뒤에 끝난 걸로 본다 */
const STALE_MS = 10 * 60_000;
const MOVES: FriendMove[] = ['boar', 'police', 'mercy', 'faster', 'slower'];
const GRANTS: Grant[] = ['watch', 'once', 'always'];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (status: number, error: string) => json({ error }, status);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/$/, '') || '/';
    const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (path === '/') return new Response('미친런닝 친구 서버', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    const add = path.match(new RegExp(`^/add/(${CODE})$`));
    if (add) {
      const who = await room(add[1]!).card();
      return new Response(invitePage(add[1]!, who), {
        status: who === null ? 404 : 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:",
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
        },
      });
    }
    if (!path.startsWith('/api/')) return new Response('not found', { status: 404 });

    const socket = path === '/api/run' || path.startsWith('/api/watch/');
    if (socket && req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return fail(426, 'websocket only');
    const auth = (req.headers.get('authorization') ?? '').match(/^Bearer ([a-z0-9]+)\.([a-z0-9]+)$/);
    const code = socket ? url.searchParams.get('me') ?? '' : auth?.[1] ?? '';
    const key = socket ? url.searchParams.get('key') ?? '' : auth?.[2] ?? '';
    if (!CODE_RE.test(code) || !KEY_RE.test(key)) return fail(401, '다시 등록해 주세요.');
    const hash = await sha256(key);
    const me = room(code);

    if (path === '/api/me' && req.method === 'PUT') {
      const name = cleanName((await body(req)).name);
      if (!name) return fail(400, '이름을 적어 주세요.');
      return (await me.register(code, hash, name)) ? json({ ok: true }) : fail(409, '이미 쓰는 코드예요.');
    }
    const mine = await me.whoami(hash);
    if (!mine) return fail(401, '다시 등록해 주세요.');

    if (path === '/api/me' && req.method === 'GET') {
      const rows = await me.friendRows();
      const friends = await Promise.all(rows.map(async (f): Promise<FriendInfo> => {
        const p = await room(f.code).peek(code);
        return { code: f.code, status: f.status, grant: f.grant, name: p?.name ?? f.name, theirGrant: p?.grant ?? 'watch', running: f.status === 'ok' && !!p?.running };
      }));
      return json({ code, name: mine, friends } satisfies MeInfo);
    }
    if (path === '/api/me' && req.method === 'DELETE') {
      await Promise.all((await me.friendRows()).map((f) => room(f.code).forget(code)));
      await me.wipe();
      return json({ ok: true });
    }

    const friend = path.match(new RegExp(`^/api/friends/(${CODE})(/grant)?$`));
    if (friend) {
      const other = friend[1]!;
      if (friend[2]) {
        const grant = (await body(req)).grant as Grant;
        if (req.method !== 'PUT' || !GRANTS.includes(grant)) return fail(400, '없는 권한이에요.');
        return (await me.setGrant(other, grant)) ? json({ ok: true }) : fail(404, '친구가 아니에요.');
      }
      if (req.method === 'DELETE') {
        await Promise.all([me.refuse(other), room(other).forget(code)]);
        return json({ ok: true });
      }
      if (req.method !== 'POST') return fail(405, 'POST or DELETE');
      if (other === code) return fail(400, '내 코드예요. 친구 코드를 넣어 주세요.');
      const name = await room(other).card();
      if (name === null) return fail(404, '없는 친구 코드예요.');
      const mineNow = await me.outgoing(other, name);
      if (mineNow === 'full') return fail(409, `친구는 ${MAX_FRIENDS}명까지예요.`);
      const theirs = await room(other).incoming(code, mine);
      if (theirs === 'full') { await me.forget(other); return fail(409, '상대방의 친구 목록이 꽉 찼어요.'); }
      if (theirs === 'ok') await me.accepted(other);
      return json({ status: theirs === 'ok' ? 'ok' : 'sent', name });
    }

    if (path === '/api/run') return me.fetch(req);
    const watch = path.match(new RegExp(`^/api/watch/(${CODE})$`));
    if (watch) {
      // 여기서 본인 확인이 끝난 코드만 넘긴다. 밖에서 같은 이름의 헤더를 넣어도 덮어쓴다
      const headers = new Headers(req.headers);
      headers.set('x-mirun-friend', code);
      headers.set('x-mirun-name', encodeURIComponent(mine));
      return room(watch[1]!).fetch(new Request(req, { headers }));
    }
    return fail(404, 'not found');
  },
} satisfies ExportedHandler<Env>;

interface Friend { name: string; status: FriendStatus; grant: Grant; grantedAt: number }
interface Attachment { role: 'runner' | 'friend'; code: string; name: string; lastPress: number; lastAsk: number }
/** 이번 러닝의 운전대. 러닝이 끝나면 지운다 */
interface Wheel {
  driver: string | null;
  since: number;
  /** 잡은 친구의 연결이 끊긴 시각 */
  goneAt: number | null;
  queue: string[];
  kicked: string[];
}
const freshWheel = (): Wheel => ({ driver: null, since: 0, goneAt: null, queue: [], kicked: [] });

export class Room extends DurableObject<Env> {
  private get kv() { return this.ctx.storage; }

  // ── 사람과 친구 (Worker가 부르는 함수들)

  /** 등록하거나 이름을 바꾼다. 다른 사람이 쓰는 코드면 false */
  async register(code: string, hash: string, name: string): Promise<boolean> {
    const owner = await this.kv.get<string>('owner');
    if (owner && owner !== hash) return false;
    await this.kv.put({ owner: hash, code, name });
    return true;
  }

  async whoami(hash: string): Promise<string | null> {
    if ((await this.kv.get<string>('owner')) !== hash) return null;
    return (await this.kv.get<string>('name')) ?? null;
  }

  /** 코드를 아는 사람에게 보이는 것: 이름뿐 */
  async card(): Promise<string | null> {
    return (await this.kv.get<string>('name')) ?? null;
  }

  async friendRows(): Promise<Array<{ code: string } & Friend>> {
    return Object.entries(await this.friends()).map(([code, f]) => ({ code, ...f }));
  }

  async peek(by: string): Promise<{ name: string; grant: Grant; running: boolean } | null> {
    const name = await this.card();
    const f = (await this.friends())[by];
    if (name === null || !f) return null;
    return { name, grant: f.grant, running: f.status === 'ok' && (await this.liveState()) !== null };
  }

  async outgoing(code: string, name: string): Promise<'ok' | 'sent' | 'full'> {
    const all = await this.friends();
    if (all[code]?.status === 'ok') return 'ok';
    if (!all[code] && Object.keys(all).length >= MAX_FRIENDS) return 'full';
    const refused = (await this.kv.get<string[]>('refused')) ?? [];
    if (refused.includes(code)) await this.kv.put('refused', refused.filter((c) => c !== code));
    // 상대가 먼저 신청해 둔 상태였으면 got을 지우지 않는다. 상대 쪽 답을 보고 accepted가 바꾼다
    if (!all[code]) await this.saveFriend(code, { name, status: 'sent', grant: 'watch', grantedAt: 0 });
    return 'sent';
  }

  async incoming(code: string, name: string): Promise<'ok' | 'got' | 'full'> {
    const all = await this.friends();
    const f = all[code];
    if (f && f.status !== 'got') {
      await this.saveFriend(code, { ...f, name, status: 'ok' });
      return 'ok';
    }
    // 거절한 사람이 또 신청하면 조용히 무시한다 (거절당했다는 것도 알리지 않는다)
    if (((await this.kv.get<string[]>('refused')) ?? []).includes(code)) return 'got';
    if (!f && Object.keys(all).length >= MAX_FRIENDS) return 'full';
    await this.saveFriend(code, { name, status: 'got', grant: 'watch', grantedAt: 0 });
    return 'got';
  }

  async accepted(code: string): Promise<void> {
    const f = (await this.friends())[code];
    if (f) await this.saveFriend(code, { ...f, status: 'ok' });
  }

  async setGrant(code: string, grant: Grant): Promise<boolean> {
    const f = (await this.friends())[code];
    if (f?.status !== 'ok') return false;
    await this.saveFriend(code, { ...f, grant, grantedAt: Date.now() });
    const wheel = await this.wheel();
    if (grant === 'watch') this.release(wheel, code);
    else wheel.kicked = wheel.kicked.filter((c) => c !== code);
    await this.settle(wheel);
    await this.sendLive();
    return true;
  }

  /** 상대가 나를 지웠다 */
  async forget(code: string): Promise<void> {
    const all = await this.friends();
    if (!all[code]) return;
    delete all[code];
    await this.kv.put('friends', all);
    for (const w of this.sockets(code)) w.close(4001, 'not friends');
    const wheel = await this.wheel();
    this.release(wheel, code);
    await this.settle(wheel);
  }

  /** 내가 지웠다. 다시 신청해도 안 보이게 기억한다 */
  async refuse(code: string): Promise<void> {
    await this.forget(code);
    const refused = ((await this.kv.get<string[]>('refused')) ?? []).filter((c) => c !== code);
    await this.kv.put('refused', [...refused, code].slice(-MAX_REFUSED));
  }

  async wipe(): Promise<void> {
    for (const w of this.ctx.getWebSockets()) w.close(4001, 'deleted');
    await this.kv.deleteAll();
  }

  /** 예전 버전(러닝마다 방 하나)이 걸어 둔 알람. 주인 이름이 없는 방은 지운다 */
  async alarm(): Promise<void> {
    if ((await this.card()) === null) await this.kv.deleteAll();
  }

  // ── 러닝 중계

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (url.pathname === '/api/run') {
      await this.startRun((url.searchParams.get('run') ?? '').slice(0, 40));
      // 앱이 다시 붙으면 예전 연결은 닫는다
      for (const old of this.ctx.getWebSockets('runner')) old.close(4000, 'replaced');
      this.ctx.acceptWebSocket(server, ['runner']);
      server.serializeAttachment({ role: 'runner', code: '', name: '', lastPress: 0, lastAsk: 0 } satisfies Attachment);
      this.lastCrew = '';
      await this.sendLive();
      await this.sendCrew();
    } else {
      const code = req.headers.get('x-mirun-friend') ?? '';
      if ((await this.friends())[code]?.status !== 'ok') return fail(403, '친구만 볼 수 있어요.');
      // 한 사람은 한 화면만
      for (const old of this.sockets(code)) old.close(4000, 'replaced');
      this.ctx.acceptWebSocket(server, ['friend', code]);
      const name = decodeURIComponent(req.headers.get('x-mirun-name') ?? '');
      server.serializeAttachment({ role: 'friend', code, name, lastPress: 0, lastAsk: 0 } satisfies Attachment);
      await this.sendLive();
      await this.sendCrew();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let msg: unknown;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const me = ws.deserializeAttachment() as Attachment;
    if (me.role === 'runner') await this.fromRunner(msg as RunnerMsg);
    else await this.fromFriend(ws, me, msg as WatcherMsg);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.sendLive(ws);
    await this.sendCrew(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  /** 새 러닝이면 지난 러닝의 운전대와 다 쓴 '한 번만' 권한을 치운다. 끊겼다 다시 붙은 거면 그대로 둔다 */
  private async startRun(id: string) {
    if ((await this.kv.get<string>('run')) === id) return;
    await this.clearRun();
    await this.kv.put('run', id);
  }

  private async clearRun() {
    const startedAt = await this.kv.get<number>('startedAt');
    if (startedAt !== undefined) {
      const lastAt = (await this.kv.get<number>('stateAt')) ?? startedAt;
      const all = await this.friends();
      // 지난 러닝이 끝난 뒤에 준 것은 다음 러닝용이라 남긴다
      for (const f of Object.values(all)) if (f.grant === 'once' && f.grantedAt <= lastAt) f.grant = 'watch';
      await this.kv.put('friends', all);
    }
    await this.kv.delete(['state', 'stateAt', 'startedAt', 'wheel', 'run']);
  }

  private async fromRunner(msg: RunnerMsg) {
    if (msg.t === 'state' && msg.state && typeof msg.state === 'object') {
      const now = Date.now();
      if ((await this.kv.get('startedAt')) === undefined) await this.kv.put('startedAt', now);
      await this.kv.put({ state: sanitizeState(msg.state), stateAt: now });
      // 타이머 대신 1초마다 오는 러너 상태에 맞춰 차례를 넘긴다
      await this.settle(await this.wheel());
      await this.sendLive();
      await this.sendCrew();
    } else if (msg.t === 'result' && typeof msg.reqId === 'string') {
      const [code, move] = msg.reqId.split(':');
      const name = (await this.friends())[code ?? '']?.name;
      if (!name || !MOVES.includes(move as FriendMove)) return;
      const out: ToWatcher = { t: 'event', name, move: move as FriendMove, ok: !!msg.ok, text: str(msg.text, 200) };
      // 성공은 모두에게, 거절은 누른 사람에게만
      for (const w of msg.ok ? this.sockets() : this.sockets(code)) this.send(w, out);
    } else if (msg.t === 'kick') {
      const wheel = await this.wheel();
      const code = wheel.driver;
      if (!code) return;
      wheel.kicked.push(code);
      this.release(wheel, code);
      await this.settle(wheel);
      await this.sendLive();
      await this.sendCrew();
    } else if (msg.t === 'allow') {
      const f = (await this.friends())[str(msg.code, 8)];
      if (f?.grant === 'watch') await this.setGrant(msg.code, 'once');
    } else if (msg.t === 'end') {
      await this.kv.put('stateAt', Date.now());
      await this.clearRun();
      await this.sendLive();
    }
  }

  private async fromFriend(ws: WebSocket, me: Attachment, msg: WatcherMsg) {
    const say = (text: string) => this.send(ws, { t: 'say', text });
    const now = Date.now();
    const runner = this.runner();
    const state = await this.liveState();
    const f = (await this.friends())[me.code];
    if (!f || f.status !== 'ok') return;
    if (!runner || !state) return say('러너 폰이 잠깐 연결이 끊겼어요. 조금 뒤에 다시 눌러요.');
    const wheel = await this.wheel();

    if (msg.t === 'ask') {
      if (f.grant !== 'watch') return;
      if (now - me.lastAsk < ASK_GAP_MS) return say('방금 졸랐어요. 1분 뒤에 다시.');
      me.lastAsk = now;
      ws.serializeAttachment(me);
      this.send(runner, { t: 'ask', code: me.code, name: me.name });
      return say('졸랐어요. 러너가 허락하면 운전대가 열려요.');
    }
    if (msg.t === 'drop') this.release(wheel, me.code);
    else if (msg.t === 'take') {
      if (f.grant === 'watch') return say('아직 조종 권한이 없어요.');
      if (wheel.kicked.includes(me.code)) return say('러너가 운전대를 뺏었어요. 다음 러닝에 다시.');
      if (wheel.driver !== me.code && !wheel.queue.includes(me.code)) wheel.queue.push(me.code);
    } else if (msg.t === 'press') {
      if (!MOVES.includes(msg.move)) return;
      if (wheel.driver !== me.code) return say('운전대를 잡은 사람만 누를 수 있어요.');
      if (now - me.lastPress < PRESS_GAP_MS) return;
      if (state.no[msg.move]) return say(state.no[msg.move]!);
      me.lastPress = now;
      ws.serializeAttachment(me);
      this.send(runner, { t: 'press', reqId: `${me.code}:${msg.move}:${now}`, move: msg.move, name: me.name });
      return;
    } else return;
    await this.settle(wheel);
    await this.sendLive();
    await this.sendCrew();
  }

  // ── 운전대

  private async wheel(): Promise<Wheel> {
    return (await this.kv.get<Wheel>('wheel')) ?? freshWheel();
  }

  private release(wheel: Wheel, code: string) {
    if (wheel.driver === code) { wheel.driver = null; wheel.goneAt = null; }
    wheel.queue = wheel.queue.filter((c) => c !== code);
  }

  /** 떠난 사람을 빼고, 비었거나 시간이 다 됐으면 다음 사람에게 넘긴 뒤 저장한다 */
  private async settle(wheel: Wheel) {
    const before = JSON.stringify(await this.wheel());
    const now = Date.now();
    wheel.queue = wheel.queue.filter((c) => this.sockets(c).length > 0);
    if (wheel.driver) {
      if (this.sockets(wheel.driver).length) wheel.goneAt = null;
      else if (wheel.goneAt === null) wheel.goneAt = now;
      else if (now - wheel.goneAt > GONE_MS) this.release(wheel, wheel.driver);
    }
    if (wheel.queue.length && (!wheel.driver || now - wheel.since >= this.turnMs())) {
      wheel.driver = wheel.queue.shift()!;
      wheel.since = now;
      wheel.goneAt = null;
    }
    if (JSON.stringify(wheel) !== before) await this.kv.put('wheel', wheel);
  }

  private turnMs() { return Number(this.env.TURN_MS) || TURN_MS; }

  // ── 보내기

  private async sendLive(gone?: WebSocket) {
    const to = this.sockets().filter((w) => w !== gone);
    if (!to.length) return;
    const [state, wheel, friends, name] = [await this.liveState(), await this.wheel(), await this.friends(), (await this.card()) ?? ''];
    const online = this.runner(gone) !== null;
    const leftS = Math.max(0, Math.ceil((wheel.since + this.turnMs() - Date.now()) / 1000));
    for (const w of to) {
      const { code } = w.deserializeAttachment() as Attachment;
      this.send(w, {
        t: 'live', name, state, online, watching: to.length, grant: friends[code]?.grant ?? 'watch',
        driver: wheel.driver ? { name: friends[wheel.driver]?.name ?? '', me: wheel.driver === code, leftS } : null,
        turn: wheel.queue.indexOf(code) + 1,
        kicked: wheel.kicked.includes(code),
      });
    }
  }

  private lastCrew = '';
  private async sendCrew(gone?: WebSocket) {
    const runner = this.runner(gone);
    if (!runner) { this.lastCrew = ''; return; }
    const wheel = await this.wheel();
    const msg: ToRunner = {
      t: 'crew', watching: this.sockets().filter((w) => w !== gone).length, waiting: wheel.queue.length,
      driver: wheel.driver ? (await this.friends())[wheel.driver]?.name ?? null : null,
    };
    // 1초마다 불리므로 바뀐 때만
    const now = JSON.stringify(msg);
    if (now === this.lastCrew) return;
    this.lastCrew = now;
    this.send(runner, msg);
  }

  private runner(except?: WebSocket): WebSocket | null {
    // 앱이 다시 붙은 직후엔 닫히는 중인 예전 연결이 같이 잡힌다
    return this.ctx.getWebSockets('runner').find((w) => w !== except && w.readyState === WebSocket.OPEN) ?? null;
  }

  private sockets(code?: string): WebSocket[] {
    return this.ctx.getWebSockets(code ?? 'friend').filter((w) => w.readyState === WebSocket.OPEN);
  }

  /** 지금 열려 있는 러닝. 러너가 말없이 사라진 지 오래면 없는 걸로 본다 */
  private async liveState(): Promise<RunnerState | null> {
    const state = await this.kv.get<RunnerState>('state');
    if (!state) return null;
    const at = (await this.kv.get<number>('stateAt')) ?? 0;
    return this.runner() || Date.now() - at < STALE_MS ? state : null;
  }

  private async friends(): Promise<Record<string, Friend>> {
    return (await this.kv.get<Record<string, Friend>>('friends')) ?? {};
  }

  private async saveFriend(code: string, f: Friend) {
    await this.kv.put('friends', { ...(await this.friends()), [code]: f });
  }

  private send(ws: WebSocket, msg: ToWatcher | ToRunner) {
    try { ws.send(JSON.stringify(msg)); } catch { /* 이미 닫힘 */ }
  }
}

/** 앱의 cleanFriendName과 같은 규칙. 코치가 소리 내어 읽으므로 짧게 */
export function cleanName(raw: unknown): string {
  return Array.from(String(raw ?? '').replace(/[\u0000-\u001f{}<>\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8).join('').trim();
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse((await req.text()).slice(0, 2000));
    return v && typeof v === 'object' ? v as Record<string, unknown> : {};
  } catch { return {}; }
}

const str = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function sanitizeState(s: RunnerState): RunnerState {
  const no = (s.no ?? {}) as Partial<RunnerState['no']>;
  return {
    status: s.status === 'paused' || s.status === 'finished' ? s.status : 'running',
    gearName: str(s.gearName, 40),
    emoji: str(s.emoji, 8),
    targetPace: num(s.targetPace),
    currentPace: s.currentPace == null ? null : num(s.currentPace),
    distanceM: num(s.distanceM),
    elapsedS: num(s.elapsedS),
    no: Object.fromEntries(MOVES.map((m) => [m, no[m] === null ? null : str(no[m] ?? '지금은 못 눌러요.', 80)])) as RunnerState['no'],
  };
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
