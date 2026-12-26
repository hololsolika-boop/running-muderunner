import { DurableObject } from 'cloudflare:workers';

import { addPage, getPage, livePage, type Who } from './page';
import { PACES } from './paces';
import type { FriendInfo, FriendMove, FriendProfile, FriendStats, FriendStatus, GuestMsg, MeInfo, Rank, RunnerMsg, RunnerState, Suggestion, ToGuest, ToRunner, Watcher } from './protocol';
import { REASONS, REPORT_RULES, reportsPage, type Reason, type Report } from './reports';
import { storeFor } from './store';
import { fakeRun, TEST_CODES, testFriend } from './test-friend';

/**
 * 페이스 바꾸기 서버: 링크로 들어온 사람의 버튼을 러너에게 전하고, 친구 목록을 보관한다.
 *
 * 사람 하나 = Durable Object 하나. 로그인 대신 앱이 만든 (코드, 비밀 키) 한 쌍이 그 사람이다.
 * 코드는 링크에 들어가는 공개된 값이고, 비밀 키는 폰 밖으로 안 나온다 (서버에는 해시만 둔다).
 *
 * 조종 규칙
 * - 러너가 링크를 연 동안에는 앱이 없어도 링크로 들어온 누구나 페이스를 바꿀 수 있다.
 * - 누가 바꾸면 모두가 같은 제한시간을 기다린다. 제한시간과 안전 규칙은 러너 앱의 페이스 엔진이 정하고 여기서는 보여 주기만 한다.
 * - 러너는 장난이 심한 사람을 막을 수 있다. 친구가 아닌 앱 이용자는 다음 러닝에도 막히고, 웹과 친구는 그 러닝 동안만 막힌다.
 * - 러너는 모르는 사람을 다 내보낼 수 있다. 그 러닝이 끝날 때까지 친구에게만 보이고, 새로 들어와도 안 뛰는 중으로 보인다.
 *
 * GET    /live/:code/:t             인스타 등에 올리는 링크 (웹 페이지). 러너가 새로 만들기 전까지 그대로다. 한 번도 안 바꿨으면 :t가 없다
 * GET    /api/live/:code?t=&v=ID&name= 링크로 들어온 사람의 WebSocket. v = 브라우저가 만든 무작위 값
 * GET    /add/:code/:invite         친구 링크. QR에도 이 주소가 들어간다 (웹 페이지)
 * GET    /get                       앱 받기. 폰에 맞는 스토어로 보낸다 (출시 전엔 안내 화면)
 * 아래는 전부 Authorization: Bearer <코드>.<비밀 키>
 * PUT    /api/me                    {name} 등록 또는 이름 바꾸기
 * GET    /api/me                    내 정보와 친구 목록
 * DELETE /api/me                    전부 지우기
 * PUT    /api/me/profile            {icon, stats} 친구에게 보일 아이콘과 기록 요약. stats가 null이면 지운다
 * PUT    /api/me/running            {on} 링크 없이 뛰어도 친구에게 뛰는 중으로 보이기. 10분 안에 다시 안 보내면 꺼진다
 * PUT    /api/me/suggest            {on} 친구의 친구에게 나를 추천할지
 * POST   /api/me/invite             친구 링크를 새로 만든다. 예전 링크와 QR로는 바로 친구가 못 된다
 * POST   /api/me/live               방해 링크를 새로 만든다. 예전 주소로 들어와 있던 사람은 바로 끊긴다
 * GET    /api/friends/:code         이름과 지금 사이 (친구 링크를 열었을 때 확인용)
 * POST   /api/friends/:code         {invite?} 친구 신청. 친구 링크로 왔거나 상대가 이미 신청했으면 바로 친구
 * DELETE /api/friends/:code         거절·취소·끊기. 다시 신청해도 나에겐 안 보이고, 앱에서는 내가 안 뛰는 것처럼 보인다 (내가 신청하면 풀림)
 * GET    /api/suggest               친구의 친구, 같이 아는 친구가 많은 순
 * DELETE /api/suggest/:code         추천에서 숨기기
 * POST   /api/report                {target, name, reason} 신고. target = app-코드 또는 web-무작위 값
 * 아래는 운영자만: Authorization: Bearer <REPORT_KEY>
 * GET    /reports                   신고 보는 화면
 * GET    /api/reports               신고 목록
 * DELETE /api/reports/:id           처리한 신고 지우기
 * POST   /api/reports/:id/ban       신고당한 앱 이용자를 서비스에서 내보내기
 * 아래 둘은 WebSocket이라 ?me=<코드>&key=<비밀 키>
 * GET    /api/run?run=ID            러너
 * GET    /api/watch/:code?t=        앱에서 들어온 사람 (이름이 확인됨)
 */
export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  /** 신고 보는 열쇠 (wrangler secret). 없으면 신고 목록은 아무도 못 연다 */
  REPORT_KEY?: string;
}

const CODE = '[a-z2-9]{8}';
const CODE_RE = new RegExp(`^${CODE}$`);
const KEY_RE = /^[a-z0-9]{32,64}$/;
const INVITE = '[a-f0-9]{12}';
const MAX_FRIENDS = 200;
/** 코드가 공개돼 있어서, 모르는 사람의 신청이 친구 자리를 채우지 못하게 따로 센다 */
const MAX_PENDING = 30;
const MAX_GUESTS = 300;
/** 한 곳(IP)에서 한 러너에게. 같은 통신사나 와이파이를 쓰는 사람은 IP가 같을 수 있어서 넉넉히 둔다 */
const FROM_ONE_PLACE = { guests: 40, asksPerDay: 10 };
const MAX_REFUSED = 300;
/** 러너에게 이름까지 보여 주는 사람 수. 넘으면 몇 명인지만 */
const MAX_WHO = 50;
/** 추천을 만들 때 살펴볼 친구 수와 보여 줄 사람 수 */
const SUGGEST_FROM = 50;
const MAX_SUGGEST = 10;
const PRESS_GAP_MS = 2000;
/** 결과에 '빡세게 뛴 시간'으로 치는 페이스(초/km)와, 한 번 누르면 이어지는 시간(초) */
const HARD = { pace: 300, holdS: 30 };
/** '끝내기' 없이 사라진 러닝(앱 꺼짐)은 이만큼 뒤에 끝난 걸로 본다 */
const STALE_MS = 10 * 60_000;
/** 신고를 모아 두는 방. 사람 코드는 8글자라 겹치지 않는다 */
const REPORTS = 'reports';
const MOVES: FriendMove[] = PACES.map((p) => p.move);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const html = (body: string, status: number) => new Response(body, {
  status,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; font-src 'self'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  },
});
const fail = (status: number, error: string) => json({ error }, status);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/$/, '') || '/';
    const room = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (path === '/') return new Response('미친런닝 친구 서버', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (path === '/get') {
      const store = storeFor(req.headers.get('user-agent') ?? '');
      return store ? new Response(null, { status: 302, headers: { location: store, 'cache-control': 'no-store' } }) : html(getPage(), 200);
    }
    const live = path.match(new RegExp(`^/live/(${CODE})(?:/(${INVITE}))?$`));
    if (live) {
      const fake = testFriend(live[1]!);
      const who = fake?.open ? { name: fake.name, icon: fake.icon } : await room(live[1]!).liveCard(live[2] ?? '');
      return html(livePage(live[1]!, live[2] ?? '', who, url.origin), who === null ? 404 : 200);
    }
    const add = path.match(new RegExp(`^/add/(${CODE})/(${INVITE})$`));
    if (add) {
      const who = await room(add[1]!).addCard(add[2]!);
      return html(addPage(add[1]!, add[2]!, who, url.origin), who === null ? 404 : 200);
    }
    if (path === '/reports') return html(reportsPage(), 200);
    if (path === '/api/reports' || path.startsWith('/api/reports/')) return reports(req, env, path);
    if (!path.startsWith('/api/')) return new Response('not found', { status: 404 });

    const socket = path === '/api/run' || path.startsWith('/api/watch/');
    if ((socket || path.startsWith('/api/live/')) && req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return fail(426, 'websocket only');
    const open = path.match(new RegExp(`^/api/live/(${CODE})$`));
    if (open) {
      const v = url.searchParams.get('v') ?? '';
      if (!/^[a-z0-9]{12,40}$/.test(v)) return fail(400, 'bad id');
      const name = cleanName(url.searchParams.get('name')) || '익명';
      if (testFriend(open[1]!)?.open) return fakeRun(testFriend(open[1]!)!.name, name, true);
      return join(room(open[1]!), req, `web-${v}`, name, url.searchParams.get('t') ?? '');
    }
    const auth = (req.headers.get('authorization') ?? '').match(/^Bearer ([a-z0-9]+)\.([a-z0-9]+)$/);
    const code = socket ? url.searchParams.get('me') ?? '' : auth?.[1] ?? '';
    const key = socket ? url.searchParams.get('key') ?? '' : auth?.[2] ?? '';
    if (!CODE_RE.test(code) || !KEY_RE.test(key)) return fail(401, '다시 등록해 주세요.');
    const hash = await sha256(key);
    const me = room(code);

    if (path === '/api/me' && req.method === 'PUT') {
      if (testFriend(code)) return fail(409, '이미 쓰는 코드예요.');
      const name = cleanName((await body(req)).name);
      if (!name) return fail(400, '이름을 적어 주세요.');
      return (await me.register(code, hash, name)) ? json({ ok: true }) : fail(409, '이미 쓰는 코드예요.');
    }
    const mine = await me.whoami(hash);
    if (!mine) return fail(401, '다시 등록해 주세요.');

    if (path === '/api/me' && req.method === 'GET') {
      const rows = await me.friendRows();
      const friends = await Promise.all(rows.map(async (f): Promise<FriendInfo> => {
        const p = testFriend(f.code) ?? await room(f.code).peek(code);
        return {
          code: f.code, status: f.status, name: p?.name ?? f.name, icon: p?.icon ?? '', running: f.status === 'ok' && !!p?.running, open: f.status === 'ok' && !!p?.open,
          stats: f.status === 'ok' ? p?.stats ?? null : null, ...(f.since ? { since: f.since } : {}),
        };
      }));
      return json({ code, name: mine, friends, ...(await me.sharing()) } satisfies MeInfo);
    }
    if (path === '/api/me' && req.method === 'DELETE') {
      await Promise.all((await me.friendRows()).map((f) => room(f.code).forget(code)));
      await me.wipe();
      return json({ ok: true });
    }
    if (path === '/api/report' && req.method === 'POST') {
      const b = await body(req);
      const target = str(b.target, 60), reason = str(b.reason, 10);
      if (!/^(app-[a-z2-9]{8}|web-[a-z0-9]{12,40})$/.test(target) || !Object.hasOwn(REASONS, reason)) return fail(400, '신고 내용이 이상해요.');
      const ok = await room(REPORTS).addReport({ target, reason: reason as Reason, name: str(b.name, 20) || '이름 없음', by: code });
      return ok ? json({ ok: true }) : fail(429, '오늘 보낼 수 있는 신고를 다 썼어요. 내일 다시 보내 주세요.');
    }

    if (path === '/api/me/profile' && req.method === 'PUT') {
      const b = await body(req);
      await me.setProfile({ icon: cleanIcon(b.icon), stats: cleanStats(b.stats) });
      return json({ ok: true });
    }
    if (path === '/api/me/running' && req.method === 'PUT') {
      await me.setRunning((await body(req)).on === true);
      return json({ ok: true });
    }
    if (path === '/api/me/suggest' && req.method === 'PUT') {
      await me.setSuggest((await body(req)).on === true);
      return json({ ok: true });
    }
    if (path === '/api/me/invite' && req.method === 'POST') return json({ invite: await me.newInvite() });
    if (path === '/api/me/live' && req.method === 'POST') return json({ live: await me.newLive() });

    if (path === '/api/suggest' && req.method === 'GET') return json({ people: await suggest(env, code) });
    const hide = path.match(new RegExp(`^/api/suggest/(${CODE})$`));
    if (hide && req.method === 'DELETE') {
      await me.skip(hide[1]!);
      return json({ ok: true });
    }

    const friend = path.match(new RegExp(`^/api/friends/(${CODE})$`));
    if (friend) {
      const other = friend[1]!;
      if (req.method === 'DELETE') {
        await Promise.all([me.refuse(other), room(other).forget(code)]);
        return json({ ok: true });
      }
      if (req.method !== 'POST' && req.method !== 'GET') return fail(405, 'GET, POST or DELETE');
      if (other === code) return fail(400, '내 링크예요. 친구 링크나 코드를 넣어 주세요.');
      const name = testFriend(other)?.name ?? await room(other).card();
      if (name === null) return fail(404, '없는 친구예요. 링크를 다시 받아 주세요.');
      if (req.method === 'GET') return json({ name, status: (await me.friendRows()).find((f) => f.code === other)?.status ?? null });
      const invite = str((await body(req)).invite, 20);
      const mineNow = await me.outgoing(other, name);
      if (mineNow === 'full') return fail(409, `친구는 ${MAX_FRIENDS}명까지예요.`);
      const theirs = testFriend(other) ? 'ok' : await room(other).incoming(code, mine, invite, await placeOf(req, other));
      if (theirs === 'full') { await me.forget(other); return fail(409, '상대방의 친구 목록이 꽉 찼어요.'); }
      if (theirs === 'many') { await me.forget(other); return fail(429, '이 사람에게 신청이 너무 많이 갔어요. 친구 링크를 받아서 열어 주세요.'); }
      if (theirs === 'ok') await me.accepted(other);
      return json({ status: theirs === 'ok' ? 'ok' : 'sent', name });
    }

    if (path === '/api/run') return me.fetch(req);
    const watch = path.match(new RegExp(`^/api/watch/(${CODE})$`));
    const fake = watch && testFriend(watch[1]!);
    if (fake?.open) return fakeRun(fake.name, mine);
    if (watch) return join(room(watch[1]!), req, `app-${code}`, mine, url.searchParams.get('t') ?? '');
    return fail(404, 'not found');
  },
} satisfies ExportedHandler<Env>;

/** 운영자 화면이 부르는 것들 */
async function reports(req: Request, env: Env, path: string): Promise<Response> {
  const key = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  // 해시끼리 견줘서, 걸린 시간으로 열쇠를 맞춰 볼 수 없게 한다
  const open = !!env.REPORT_KEY && env.REPORT_KEY.length >= REPORT_RULES.minKey && (await sha256(key)) === (await sha256(env.REPORT_KEY));
  if (!open) return fail(401, '열쇠가 달라요.');
  const room = (c: string) => env.ROOMS.get(env.ROOMS.idFromName(c));
  const box = room(REPORTS);
  if (path === '/api/reports' && req.method === 'GET') return json({ reports: (await box.reports()).reverse() });
  const one = path.match(/^\/api\/reports\/([a-f0-9]{16})(\/ban)?$/);
  if (one && !one[2] && req.method === 'DELETE') {
    await box.dropReports('id', one[1]!);
    return json({ ok: true });
  }
  if (one?.[2] && req.method === 'POST') {
    const target = (await box.reports()).find((r) => r.id === one[1])?.target ?? '';
    if (!target.startsWith('app-')) return fail(404, '앱 이용자만 내보낼 수 있어요.');
    const code = target.slice(4);
    await Promise.all((await room(code).friendRows()).map((f) => room(f.code).forget(code)));
    await room(code).ban();
    await box.dropReports('target', target);
    return json({ ok: true });
  }
  return fail(404, 'not found');
}

/** 내 친구들의 친구 중에서, 아직 나와 아무 사이도 아니고 추천을 꺼 두지 않은 사람 */
async function suggest(env: Env, code: string): Promise<Suggestion[]> {
  const room = (c: string) => env.ROOMS.get(env.ROOMS.idFromName(c));
  const [rows, skipped] = await Promise.all([room(code).friendRows(), room(code).skipped()]);
  const known = new Set([code, ...rows.map((f) => f.code), ...skipped]);
  const lists = await Promise.all(rows.filter((f) => f.status === 'ok').slice(0, SUGGEST_FROM).map(async (f) => {
    const fake = testFriend(f.code);
    if (fake) return { name: fake.name, codes: TEST_CODES };
    const l = await room(f.code).friendsFor(code);
    // 가상 친구는 가상 친구를 통해서만 추천한다
    return l && { ...l, codes: l.codes.filter((c) => !testFriend(c)) };
  }));
  const via = new Map<string, string[]>();
  for (const l of lists) for (const c of l?.codes ?? []) if (!known.has(c)) via.set(c, [...(via.get(c) ?? []), l!.name]);
  // 추천을 꺼 둔 사람이 섞여 있을 수 있어 넉넉히 물어본다
  const top = [...via].sort((a, b) => b[1].length - a[1].length).slice(0, MAX_SUGGEST * 3);
  const names = await Promise.all(top.map(([c]) => testFriend(c)?.name ?? room(c).suggestable(code)));
  return top.flatMap(([c, v], i) => (names[i] ? [{ code: c, name: names[i]!, via: v.slice(0, 2), mutual: v.length }] : [])).slice(0, MAX_SUGGEST);
}

/** 확인이 끝난 사람만 러너 방으로 넘긴다. 밖에서 같은 이름의 헤더를 넣어도 덮어쓴다 */
async function join(room: DurableObjectStub<Room>, req: Request, id: string, name: string, link: string): Promise<Response> {
  const headers = new Headers(req.headers);
  headers.set('x-mirun-guest', id);
  headers.set('x-mirun-name', encodeURIComponent(name));
  headers.set('x-mirun-link', /^[a-f0-9]{0,12}$/.test(link) ? link : 'x');
  headers.set('x-mirun-place', await placeOf(req, String(room.id)));
  return room.fetch(new Request(req, { headers }));
}

interface Friend { name: string; status: FriendStatus; since?: number }
/** link = 들어올 때 쓴 방해 링크 값, place = 들어온 곳(IP)을 알아볼 수 없게 바꾼 값 */
interface Attachment { role: 'runner' | 'guest'; id: string; name: string; lastPress: number; link?: string; place?: string }
interface Last { id: string; name: string; move: FriendMove }
/** 이번 러닝에서 누가 몇 번 바꿨는지. 러닝이 끝나면 지운다 */
type Tally = Record<string, { name: string; n: number; fastS: number }>;

export class Room extends DurableObject<Env> {
  private get kv() { return this.ctx.storage; }

  // ── 사람과 친구 (Worker가 부르는 함수들)

  /** 등록하거나 이름을 바꾼다. 다른 사람이 쓰는 코드면 false */
  async register(code: string, hash: string, name: string): Promise<boolean> {
    if (await this.kv.get<boolean>('banned')) return false;
    const owner = await this.kv.get<string>('owner');
    if (owner && owner !== hash) return false;
    await this.kv.put({ owner: hash, code, name });
    return true;
  }

  async whoami(hash: string): Promise<string | null> {
    if ((await this.kv.get<string>('owner')) !== hash) return null;
    return (await this.kv.get<string>('name')) ?? null;
  }

  /** 방해 링크로 온 사람에게 보이는 이름과 아이콘. 예전 링크면 null */
  async liveCard(link: string): Promise<Who | null> {
    return link === await this.liveLink() ? this.face() : null;
  }

  private async face(): Promise<Who | null> {
    const name = await this.card();
    return name === null ? null : { name, icon: (await this.kv.get<FriendProfile>('profile'))?.icon ?? '' };
  }

  /** 친구 링크로 온 사람에게 보이는 것. 예전 친구 링크면 지금 방해 링크는 안 알려 준다 */
  async addCard(invite: string): Promise<(Who & { live: string | null }) | null> {
    const who = await this.face();
    return who && { ...who, live: invite === (await this.kv.get<string>('invite')) ? await this.liveLink() : null };
  }

  private async liveLink(): Promise<string> {
    return (await this.kv.get<string>('live')) ?? '';
  }

  /** 방해 링크를 새로 만들고, 예전 링크로 들어와 있던 사람을 끊는다. 친구는 링크 없이 들어오므로 그대로다 */
  async newLive(): Promise<string> {
    const live = hex(crypto.getRandomValues(new Uint8Array(6)));
    await this.kv.put('live', live);
    for (const w of this.guests()) if ((w.deserializeAttachment() as Attachment).id.startsWith('web-')) w.close(4004, 'new link');
    await this.sendLive();
    await this.sendWatching();
    return live;
  }

  /** 코드를 아는 사람에게 보이는 것: 이름뿐 */
  async card(): Promise<string | null> {
    return (await this.kv.get<string>('name')) ?? null;
  }

  async friendRows(): Promise<Array<{ code: string } & Friend>> {
    return Object.entries(await this.friends()).map(([code, f]) => ({ code, ...f }));
  }

  async setProfile(p: FriendProfile): Promise<void> {
    await this.kv.put('profile', p);
  }

  async setRunning(on: boolean): Promise<void> {
    if (on) await this.kv.put('runningAt', Date.now());
    else await this.kv.delete('runningAt');
  }

  /** by의 친구 목록에 보일 내 모습. 기록은 서로 친구일 때만 */
  async peek(by: string): Promise<({ name: string; running: boolean; open: boolean } & FriendProfile) | null> {
    const name = await this.card();
    const f = (await this.friends())[by];
    if (name === null || !f) return null;
    const p = await this.kv.get<FriendProfile>('profile');
    const ok = f.status === 'ok';
    const open = ok && (await this.liveState()) !== null;
    const running = open || (ok && Date.now() - ((await this.kv.get<number>('runningAt')) ?? 0) < STALE_MS);
    return { name, icon: p?.icon ?? '', stats: ok ? p?.stats ?? null : null, running, open };
  }

  /** 친구 링크 값, 방해 링크 값, 추천 설정 */
  async sharing(): Promise<{ invite: string; live: string; suggest: boolean }> {
    return { live: await this.liveLink(), invite: (await this.kv.get<string>('invite')) ?? await this.newInvite(), suggest: (await this.kv.get<boolean>('suggest')) ?? true };
  }

  async newInvite(): Promise<string> {
    const invite = hex(crypto.getRandomValues(new Uint8Array(6)));
    await this.kv.put('invite', invite);
    return invite;
  }

  async setSuggest(on: boolean): Promise<void> {
    await this.kv.put('suggest', on);
  }

  /** 내 친구에게만 내 친구들을 알려 준다 (추천용) */
  async friendsFor(by: string): Promise<{ name: string; codes: string[] } | null> {
    const [name, all] = [await this.card(), await this.friends()];
    if (name === null || all[by]?.status !== 'ok') return null;
    return { name, codes: Object.keys(all).filter((c) => all[c]!.status === 'ok') };
  }

  /** by에게 추천해도 되면 이름 */
  async suggestable(by: string): Promise<string | null> {
    if ((await this.kv.get<boolean>('suggest')) === false) return null;
    if (((await this.kv.get<string[]>('refused')) ?? []).includes(by)) return null;
    return this.card();
  }

  async skip(code: string): Promise<void> {
    const old = ((await this.kv.get<string[]>('skipped')) ?? []).filter((c) => c !== code);
    await this.kv.put('skipped', [...old, code].slice(-MAX_REFUSED));
  }

  /** 추천에서 빼야 하는 사람: 숨겼거나, 거절했거나, 친구를 끊었거나 */
  async skipped(): Promise<string[]> {
    return [...((await this.kv.get<string[]>('skipped')) ?? []), ...((await this.kv.get<string[]>('refused')) ?? [])];
  }

  async outgoing(code: string, name: string): Promise<'ok' | 'sent' | 'full'> {
    const all = await this.friends();
    if (all[code]?.status === 'ok') return 'ok';
    if (!all[code] && Object.values(all).filter((f) => f.status !== 'got').length >= MAX_FRIENDS) return 'full';
    const refused = (await this.kv.get<string[]>('refused')) ?? [];
    if (refused.includes(code)) await this.kv.put('refused', refused.filter((c) => c !== code));
    // 상대가 먼저 신청해 둔 상태였으면 got을 지우지 않는다. 상대 쪽 답을 보고 accepted가 바꾼다
    if (!all[code]) await this.saveFriend(code, { name, status: 'sent' });
    return 'sent';
  }

  /** invite = 친구 링크에 들어 있던 값. 맞으면 링크를 준 게 수락이므로 바로 친구 */
  async incoming(code: string, name: string, invite = '', place = ''): Promise<'ok' | 'got' | 'full' | 'many'> {
    const all = await this.friends();
    const f = all[code];
    if (f && f.status !== 'got') {
      await this.saveFriend(code, { ...f, name, status: 'ok' });
      return 'ok';
    }
    // 거절한 사람이 또 신청하면 조용히 무시한다 (거절당했다는 것도 알리지 않는다)
    if (((await this.kv.get<string[]>('refused')) ?? []).includes(code)) return 'got';
    if (invite && invite === (await this.kv.get<string>('invite'))) {
      if (Object.values(all).filter((x) => x.status === 'ok').length >= MAX_FRIENDS) return 'full';
      await this.saveFriend(code, { name, status: 'ok' });
      return 'ok';
    }
    if (!f) {
      // 가짜 계정을 여러 개 만들어 신청 칸을 채우지 못하게, 한 곳에서 오는 신청 수를 센다
      const from = Date.now() - 86_400_000;
      const asks = ((await this.kv.get<{ place: string; at: number }[]>('asks')) ?? []).filter((x) => x.at > from);
      if (place && asks.filter((x) => x.place === place).length >= FROM_ONE_PLACE.asksPerDay) return 'many';
      if (place) await this.kv.put('asks', [...asks, { place, at: Date.now() }].slice(-200));
      // 그래도 꽉 찼으면 제일 오래된 신청을 밀어낸다. 진짜 친구의 신청이 막히는 것보다 낫다
      const waiting = Object.keys(all).filter((c) => all[c]!.status === 'got');
      for (const old of waiting.slice(0, Math.max(0, waiting.length - MAX_PENDING + 1))) await this.forget(old);
    }
    await this.saveFriend(code, { name, status: 'got' });
    return 'got';
  }

  async accepted(code: string): Promise<void> {
    const f = (await this.friends())[code];
    if (f) await this.saveFriend(code, { ...f, status: 'ok' });
  }

  /** 상대가 나를 지웠다 */
  async forget(code: string): Promise<void> {
    const all = await this.friends();
    if (!all[code]) return;
    delete all[code];
    await this.kv.put('friends', all);
  }

  /** 내가 지웠다. 다시 신청해도 안 보이게 기억하고, 보고 있었으면 바로 안 보이게 한다 */
  async refuse(code: string): Promise<void> {
    // 끊긴 사람이 새 계정으로 예전 친구 링크를 열어 돌아오지 못하게 한다
    if ((await this.friends())[code]?.status === 'ok') await this.newInvite();
    await this.forget(code);
    const refused = ((await this.kv.get<string[]>('refused')) ?? []).filter((c) => c !== code);
    await this.kv.put('refused', [...refused, code].slice(-MAX_REFUSED));
    await this.sendLive();
    await this.sendWatching();
  }

  async wipe(): Promise<void> {
    for (const w of this.ctx.getWebSockets()) w.close(4001, 'deleted');
    await this.kv.deleteAll();
  }

  /** 서비스에서 내보낸다. 링크, 이름, 친구가 다 지워지고 이 코드로는 다시 등록할 수 없다 */
  async ban(): Promise<void> {
    await this.wipe();
    await this.kv.put('banned', true);
  }

  // ── 신고 (REPORTS 방에서만)

  async reports(): Promise<Report[]> {
    const from = Date.now() - REPORT_RULES.keepMs;
    return ((await this.kv.get<Report[]>('reports')) ?? []).filter((r) => r.at > from);
  }

  /** 하루에 너무 많이 보냈으면 false. 같은 사람을 또 신고하면 한 번만 남긴다 */
  async addReport(r: Omit<Report, 'id' | 'at'>): Promise<boolean> {
    const all = await this.reports();
    const now = Date.now();
    const mine = all.filter((x) => x.by === r.by);
    if (mine.some((x) => x.target === r.target && x.reason === r.reason && x.name === r.name)) return true;
    if (mine.filter((x) => now - x.at < 86_400_000).length >= REPORT_RULES.perDay) return false;
    const id = hex(crypto.getRandomValues(new Uint8Array(8)));
    await this.kv.put('reports', [...all, { ...r, id, at: now }].slice(-REPORT_RULES.max));
    return true;
  }

  async dropReports(by: 'id' | 'target', value: string): Promise<void> {
    await this.kv.put('reports', (await this.reports()).filter((r) => r[by] !== value));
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
      server.serializeAttachment({ role: 'runner', id: '', name: '', lastPress: 0 } satisfies Attachment);
      this.told = '';
    } else {
      if ((await this.card()) === null) return fail(404, '없는 링크예요.');
      const id = req.headers.get('x-mirun-guest') ?? '';
      const link = req.headers.get('x-mirun-link') ?? '', place = req.headers.get('x-mirun-place') ?? '';
      if (id.startsWith('web-') && link !== await this.liveLink()) return fail(404, '없는 링크예요.');
      // 한 사람은 한 화면만
      for (const old of this.guests(id)) old.close(4000, 'replaced');
      if (this.guests().length >= MAX_GUESTS) return fail(429, '사람이 꽉 찼어요.');
      if (place && this.guests().filter((w) => (w.deserializeAttachment() as Attachment).place === place).length >= FROM_ONE_PLACE.guests) return fail(429, '한 곳에서 너무 많이 들어왔어요.');
      this.ctx.acceptWebSocket(server, ['guest', id]);
      server.serializeAttachment({ role: 'guest', id, name: decodeURIComponent(req.headers.get('x-mirun-name') ?? ''), lastPress: 0, link, place } satisfies Attachment);
    }
    await this.sendLive();
    await this.sendWatching();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let msg: unknown;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const me = ws.deserializeAttachment() as Attachment;
    if (me.role === 'runner') await this.fromRunner(msg as RunnerMsg);
    else await this.fromGuest(ws, me, msg as GuestMsg);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.sendLive(ws);
    await this.sendWatching(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  /** 새 러닝이면 지난 러닝의 흔적을 치운다. 끊겼다 다시 붙은 거면 그대로 둔다 */
  private async startRun(id: string) {
    if ((await this.kv.get<string>('run')) === id) return;
    await this.clearRun();
    await this.kv.put('run', id);
  }

  private async clearRun() {
    await this.kv.delete(['state', 'stateAt', 'last', 'blocked', 'only', 'run', 'tally']);
  }

  private async fromRunner(msg: RunnerMsg) {
    if (msg.t === 'state' && msg.state && typeof msg.state === 'object') {
      await this.kv.put({ state: sanitizeState(msg.state), stateAt: Date.now() });
      await this.sendLive();
    } else if (msg.t === 'result' && typeof msg.reqId === 'string') {
      const [id, move] = msg.reqId.split(':') as [string, FriendMove];
      const from = this.guests(id)[0];
      if (!MOVES.includes(move)) return;
      const name = from ? (from.deserializeAttachment() as Attachment).name : '익명';
      const out: ToGuest = { t: 'event', name, move, ok: !!msg.ok, text: str(msg.text, 200) };
      if (msg.ok) {
        const all = await this.tally(), mine = all[id];
        const hard = PACES.some((p) => p.move === move && p.pace <= HARD.pace);
        all[id] = { name, n: (mine?.n ?? 0) + 1, fastS: (mine?.fastS ?? 0) + (hard ? HARD.holdS : 0) };
        await this.kv.put({ last: { id, name, move } satisfies Last, tally: all });
      }
      // 성공은 모두에게, 거절은 누른 사람에게만
      const sees = await this.gate();
      for (const w of msg.ok ? this.guests().filter(sees) : this.guests(id)) this.send(w, { ...out, me: (w.deserializeAttachment() as Attachment).id === id });
    } else if (msg.t === 'block') {
      const id = str(msg.id, 60), code = id.startsWith('app-') ? id.slice(4) : '';
      const blocked = (await this.kv.get<string[]>('blocked')) ?? [];
      await this.kv.put('blocked', [...blocked, id].slice(-100));
      // 막은 사람 이름은 순위에도 안 보인다
      const { [id]: _, ...rest } = await this.tally();
      await this.kv.put('tally', rest);
      // 앱 이용자는 다음 러닝에도 같은 사람인 걸 안다. 친구는 장난일 수 있어 이번만 막고, 아주 막으려면 친구를 끊는다
      if (CODE_RE.test(code) && (await this.friends())[code]?.status !== 'ok') await this.refuse(code);
      else { await this.sendLive(); await this.sendWatching(); }
    } else if (msg.t === 'only') {
      if (msg.on === true) await this.kv.put('only', true);
      else await this.kv.delete('only');
      await this.sendLive();
      await this.sendWatching();
    } else if (msg.t === 'end') {
      // 링크가 계속 걸려 있으므로 언제 얼마나 뛰었는지 남기지 않는다
      await this.sendDone();
      await this.clearRun();
      await this.sendLive();
    }
  }

  private async tally(): Promise<Tally> {
    return (await this.kv.get<Tally>('tally')) ?? {};
  }

  /** 많이 누른 순서. 같으면 먼저 누른 사람이 위 */
  private ranks(all: Tally, id: string): Rank[] {
    return Object.entries(all).sort(([, a], [, b]) => b.n - a.n)
      .map(([who, { name, n }], i) => ({ at: i + 1, name, n, me: who === id })).filter((r) => r.at <= 3 || r.me);
  }

  /** 끝까지 보고 있던 사람에게 결과를 보낸다 */
  private async sendDone() {
    const [state, all, sees] = [await this.liveState(), await this.tally(), await this.gate()];
    if (!state) return;
    const presses = Object.values(all).reduce((n, x) => n + x.n, 0);
    for (const w of this.guests().filter(sees)) {
      const { id } = w.deserializeAttachment() as Attachment;
      const mine = all[id];
      this.send(w, { t: 'done', distanceM: state.distanceM, elapsedS: state.elapsedS, unit: state.unit ?? 'km', presses, top: this.ranks(all, id), mine: { n: mine?.n ?? 0, fastS: mine?.fastS ?? 0 } });
    }
  }

  private async fromGuest(ws: WebSocket, me: Attachment, msg: GuestMsg) {
    if (msg.t !== 'press' || !MOVES.includes(msg.move)) return;
    if (!(await this.gate())(ws)) return; // 화면에는 안 뛰는 중으로 보여서 누를 버튼이 없다
    const say = (text: string) => this.send(ws, { t: 'say', text });
    // 화면에서 잠가 둬도 직접 보낼 수 있으니 여기서 막는다. 앱으로 들어온 사람은 id가 app-으로 시작한다
    if (!me.id.startsWith('app-') && PACES.some((p) => p.move === msg.move && p.appOnly)) return say('이건 앱을 깐 사람만 누를 수 있어요.');
    const now = Date.now();
    if (now - me.lastPress < PRESS_GAP_MS) return;
    const [runner, state] = [this.runner(), await this.liveState()];
    if (!runner || !state) return say('러너 폰이 잠깐 연결이 끊겼어요. 조금 뒤에 다시 눌러요.');
    if (((await this.kv.get<string[]>('blocked')) ?? []).includes(me.id)) return say('러너가 막았어요. 이번 러닝은 구경만 해요.');
    // 여기서 통과해도 동시에 누른 사람 중 먼저 온 하나만 러너 앱이 받아 준다
    const no = state.no[msg.move];
    if (no) return say(no);
    me.lastPress = now;
    ws.serializeAttachment(me);
    this.send(runner, { t: 'press', reqId: `${me.id}:${msg.move}:${now}`, move: msg.move, name: me.name });
  }

  // ── 보내기

  /**
   * 이 사람에게 러닝을 보여 줘도 되는지. 웹은 지금 링크로만 들어올 수 있어서 늘 된다.
   * 앱은 친구이거나, 지금 방해 링크로 왔고 내가 거절하거나 끊은 적이 없어야 한다.
   * 모르는 사람을 다 내보냈으면 친구만 된다.
   */
  private async gate(): Promise<(w: WebSocket) => boolean> {
    const [all, link, refused] = [await this.friends(), await this.liveLink(), (await this.kv.get<string[]>('refused')) ?? []];
    const only = (await this.kv.get<boolean>('only')) === true;
    return (w) => {
      const a = w.deserializeAttachment() as Attachment;
      if (!a.id.startsWith('app-')) return !only;
      const code = a.id.slice(4);
      return all[code]?.status === 'ok' || (!only && !refused.includes(code) && (a.link ?? '') === link);
    };
  }

  private async sendLive(gone?: WebSocket) {
    const every = this.guests().filter((w) => w !== gone);
    if (!every.length) return;
    const sees = await this.gate();
    const to = every.filter(sees);
    const [state, last, blocked, name] = [await this.liveState(), await this.kv.get<Last>('last'), (await this.kv.get<string[]>('blocked')) ?? [], (await this.card()) ?? ''];
    const online = this.runner(gone) !== null, tally = await this.tally();
    // 끊긴 사람에게는 끊겼다고 알리지 않고 안 뛰는 중으로 보인다
    for (const w of every) if (!to.includes(w)) this.send(w, { t: 'live', name, state: null, online: false, watching: 0, last: null, blocked: false });
    for (const w of to) {
      const { id } = w.deserializeAttachment() as Attachment;
      this.send(w, {
        t: 'live', name, state, online, watching: to.length,
        last: last ? { name: last.name, move: last.move, me: last.id === id } : null,
        blocked: blocked.includes(id),
        top: this.ranks(tally, id),
      });
    }
  }

  /** 러너에게 마지막으로 알려 준 것. 바뀐 게 없으면 또 안 보낸다 */
  private told = '';
  private async sendWatching(gone?: WebSocket) {
    const [sees, only, blocked, friends] = [await this.gate(), (await this.kv.get<boolean>('only')) === true, (await this.kv.get<string[]>('blocked')) ?? [], await this.friends()];
    const runner = this.runner(gone);
    if (!runner) return;
    const all = this.guests().filter((w) => w !== gone && sees(w)).map((w): Watcher => {
      const { id, name } = w.deserializeAttachment() as Attachment;
      return { id, name, friend: id.startsWith('app-') && friends[id.slice(4)]?.status === 'ok', blocked: blocked.includes(id) };
    });
    // 친구가 위로 온다
    const who = all.sort((a, b) => Number(b.friend) - Number(a.friend)).slice(0, MAX_WHO);
    const msg: ToRunner = { t: 'crew', watching: all.length, only, who };
    const now = JSON.stringify(msg);
    if (now === this.told) return;
    this.told = now;
    this.send(runner, msg);
  }

  private runner(except?: WebSocket): WebSocket | null {
    // 앱이 다시 붙은 직후엔 닫히는 중인 예전 연결이 같이 잡힌다
    return this.ctx.getWebSockets('runner').find((w) => w !== except && w.readyState === WebSocket.OPEN) ?? null;
  }

  private guests(id?: string): WebSocket[] {
    return this.ctx.getWebSockets(id ?? 'guest').filter((w) => w.readyState === WebSocket.OPEN);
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
    const all = await this.friends();
    const since = f.status === 'ok' ? all[code]?.since ?? (all[code]?.status === 'ok' ? undefined : Date.now()) : undefined;
    await this.kv.put('friends', { ...all, [code]: { name: f.name, status: f.status, ...(since ? { since } : {}) } });
  }

  private send(ws: WebSocket, msg: ToGuest | ToRunner) {
    try { ws.send(JSON.stringify(msg)); } catch { /* 이미 닫힘 */ }
  }
}

/** 이름에 이런 말이 있으면 익명으로 바꾼다. 누구나 넣는 이름을 코치가 소리 내어 읽기 때문. 새는 건 러너가 막을 수 있다 */
const BAD_NAME = /[시씨]발|ㅅㅂ|병신|ㅂㅅ|새끼|미친년|창녀|걸레|보지|자지|섹스|강간|좆|니애미|느금|장애인|홍어|한남|한녀|fuck|nigg|bitch/i;

/** 앱의 cleanFriendName과 같은 규칙. 코치가 소리 내어 읽으므로 짧게 */
export function cleanName(raw: unknown): string {
  const name = Array.from(String(raw ?? '').replace(/[\u0000-\u001f{}<>\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8).join('').trim();
  return BAD_NAME.test(name.replace(/[^\p{L}]/gu, '')) ? '' : name;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse((await req.text()).slice(0, 2000));
    return v && typeof v === 'object' ? v as Record<string, unknown> : {};
  } catch { return {}; }
}

const str = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const cleanIcon = (v: unknown) => (/^[a-z]{1,12}$/.test(String(v)) ? String(v) : '');

/** 앱이 보낸 요약에서 아는 칸만, 말이 되는 값만 남긴다 */
function cleanStats(v: unknown): FriendStats | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  const pos = (x: unknown, max: number) => Math.min(max, Math.max(0, num(x)));
  const date = (x: unknown, re: RegExp) => (typeof x === 'string' && re.test(x) ? x : '');
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const M = 1e9;
  return {
    runs: pos(s.runs, 1e6), totalM: pos(s.totalM, M), longestM: pos(s.longestM, M),
    week: date(s.week, DAY_RE), weekM: pos(s.weekM, M), month: date(s.month, /^\d{4}-\d{2}$/), monthM: pos(s.monthM, M),
    bestPace: pos(s.bestPace, 36_000) || null, score: typeof s.score === 'number' ? pos(s.score, 100) : null, lastRun: date(s.lastRun, DAY_RE) || null,
  };
}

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
    gapS: num(s.gapS),
    unit: s.unit === 'mi' ? 'mi' : 'km',
    ...(s.line && typeof s.line === 'object' && s.line.text ? { line: { who: s.line.who === 'exf' || s.line.who === 'exm' ? s.line.who : 'coach', text: str(s.line.text, 120) } } : {}),
  };
}

/**
 * 도배를 막으려고 들어온 곳을 견줄 때 쓰는 값. IP를 그대로 남기지 않고, 러너마다 다르게 바꿔서 짧게 자른다.
 * IPv6는 한 집이 주소를 수없이 가질 수 있어서 앞쪽 네 덩어리만 본다. 내 컴퓨터에서 시험할 때는 빈 글자 (안 센다)
 */
async function placeOf(req: Request, to: string): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  if (!ip || ip === '::1' || ip.startsWith('127.')) return '';
  const near = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  return (await sha256(`${to}|${near}`)).slice(0, 16);
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return hex(new Uint8Array(buf));
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
