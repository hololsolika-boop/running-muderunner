// 로컬 wrangler dev로 친구 서버를 띄우고, 링크로 들어온 사람의 조종과 친구 추가까지 앱이 하는 요청을 그대로 해 본다.
// npm --workspace apps/friend-relay test
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `127.0.0.1:${PORT}`;
const REPORT_KEY = 'test-report-key-0123456789';
let dev;

before(async () => {
  dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', `REPORT_KEY:${REPORT_KEY}`, '--persist-to', `/tmp/mirun-relay-${PORT}`], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('wrangler dev가 안 뜸')), 60_000);
    const on = (b) => { if (String(b).includes('Ready on')) { clearTimeout(timer); ok(); } };
    dev.stdout.on('data', on);
    dev.stderr.on('data', on);
  });
});
// wrangler가 workerd 자식 프로세스를 띄우므로 프로세스 그룹째로 끈다
after(() => { try { process.kill(-dev.pid, 'SIGTERM'); } catch { /* 이미 꺼짐 */ } });

function client(path) {
  const ws = new WebSocket(`ws://${BASE}${path}`);
  const inbox = [];
  const waiters = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].ok(m); else inbox.push(m);
  };
  const opened = new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error(`연결 실패 ${path}`)); });
  return {
    ws, opened,
    send: (m) => ws.send(JSON.stringify(m)),
    next: (pred, ms = 5000) => {
      const i = inbox.findIndex(pred);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((ok, fail) => {
        const w = { pred, ok };
        waiters.push(w);
        setTimeout(() => { const k = waiters.indexOf(w); if (k >= 0) { waiters.splice(k, 1); fail(new Error('메시지 안 옴')); } }, ms);
      });
    },
  };
}

const free = { p3: null, p4: null, p5: null, p6: null, p7: null, p12: null };
const state = { status: 'running', gearName: '아직 멀쩡', emoji: '😌', targetPace: 380, currentPace: 377, distanceM: 1234, elapsedS: 400, no: free, gapS: 0 };
const refused = (path) => new Promise((ok) => { const w = new WebSocket(`ws://${BASE}${path}`); w.onopen = () => { w.close(); ok(false); }; w.onerror = () => ok(true); });
const rand = (n) => Array.from({ length: n }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');

/** 앱 한 대 */
async function person(name) {
  const code = rand(8), key = rand(32);
  const api = async (method, path, body) => {
    const r = await fetch(`http://${BASE}/api${path}`, { method, headers: { authorization: `Bearer ${code}.${key}` }, body: body && JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  assert.equal((await api('PUT', '/me', { name })).status, 200);
  return {
    code, key, api,
    friend: async (other) => (await api('GET', '/me')).friends.find((f) => f.code === other.code),
    run: (id = 'run1') => client(`/api/run?run=${id}&me=${code}&key=${key}`),
    visit: async (v, name = '') => { const w = client(`/api/live/${code}?v=${v.padEnd(12, '0')}&name=${encodeURIComponent(name)}`); await w.opened; return w; },
    watchPath: (other) => `/api/watch/${other.code}?me=${code}&key=${key}`,
    watch: async (other) => { const w = client(`/api/watch/${other.code}?me=${code}&key=${key}`); await w.opened; return w; },
  };
}
async function befriend(a, b) {
  assert.equal((await a.api('POST', `/friends/${b.code}`)).status, 'sent');
  assert.equal((await b.api('POST', `/friends/${a.code}`)).status, 'ok');
}

test('등록: 남의 코드를 못 차지하고, 비밀 키가 틀리면 아무것도 못 본다', async () => {
  const a = await person('지훈');
  const steal = await fetch(`http://${BASE}/api/me`, { method: 'PUT', headers: { authorization: `Bearer ${a.code}.${rand(32)}` }, body: '{"name":"도둑"}' });
  assert.equal(steal.status, 409);
  const peek = await fetch(`http://${BASE}/api/me`, { headers: { authorization: `Bearer ${a.code}.${rand(32)}` } });
  assert.equal(peek.status, 401);
  assert.equal(await refused(`/api/run?run=x&me=${a.code}&key=${rand(32)}`), true);
  assert.equal((await a.api('PUT', '/me', { name: '아주아주긴이름입니다' })).status, 200);
  assert.equal((await a.api('GET', '/me')).name, '아주아주긴이름입');
});

test('링크 페이지: 이름과 코드가 보이고, 이름으로 태그를 못 넣는다', async () => {
  const a = await person('<b>"&');
  const res = await fetch(`http://${BASE}/live/${a.code}`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, new RegExp(`mirun://add/${a.code}`));
  assert.doesNotMatch(html, /b"&의/);
  assert.ok(html.includes('href="/get"'));
  // 화면이 쓰는 그림과 글꼴이 모두 있다
  const files = new Set([...html.matchAll(/\/w\/[\w./-]+\.(?:webp|woff|jpg)/g)].map((m) => m[0]));
  assert.ok(files.size >= 8);
  for (const f of files) assert.equal((await fetch(`http://${BASE}${f}`)).status, 200, f);
  const get = await fetch(`http://${BASE}/get`, { redirect: 'manual', headers: { 'user-agent': 'iPhone' } });
  assert.ok([200, 302].includes(get.status));
  assert.equal((await fetch(`http://${BASE}/live/${rand(8)}`)).status, 404);
});

test('친구: 서로 신청해야 친구가 되고, 거절하면 다시 안 보이고, 끊으면 양쪽에서 사라진다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  assert.equal((await a.api('POST', `/friends/${a.code}`)).status, 400);
  assert.equal((await a.api('POST', `/friends/${rand(8)}`)).status, 404);
  await a.api('POST', `/friends/${b.code}`);
  assert.equal((await a.friend(b)).status, 'sent');
  assert.equal((await b.friend(a)).status, 'got');

  await b.api('DELETE', `/friends/${a.code}`);
  assert.equal(await a.friend(b), undefined);
  await a.api('POST', `/friends/${b.code}`);
  assert.equal(await b.friend(a), undefined);
  // 거절했던 쪽이 신청하면 바로 친구
  assert.equal((await b.api('POST', `/friends/${a.code}`)).status, 'ok');
  assert.equal((await a.friend(b)).status, 'ok');
  assert.equal((await b.friend(a)).status, 'ok');

  await a.api('DELETE', '/me');
  assert.equal(await b.friend(a), undefined);
  assert.equal((await fetch(`http://${BASE}/live/${a.code}`)).status, 404);
});

test('가상 친구: 코드로 신청하면 바로 친구, 끊었다가 다시 할 수 있고, 진짜 친구에게 추천되지 않고, 아무도 못 차지한다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  const bot = { code: 'chingu22' };
  assert.deepEqual(await a.api('GET', `/friends/${bot.code}`), { status: null, name: '가상친구' });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await a.api('POST', `/friends/${bot.code}`), { status: 'ok', name: '가상친구' });
    const f = await a.friend(bot);
    assert.deepEqual([f.status, f.name, f.icon, f.running, f.stats.runs], ['ok', '가상친구', 'dog', true, 42]);
    assert.match(f.stats.week, /^\d{4}-\d{2}-\d{2}$/);
    await a.api('DELETE', `/friends/${bot.code}`);
    assert.equal(await a.friend(bot), undefined);
  }
  await a.api('POST', `/friends/${bot.code}`);
  await befriend(a, b);
  assert.deepEqual((await b.api('GET', '/suggest')).people, []);
  assert.deepEqual((await a.api('GET', '/suggest')).people.map((p) => p.name), ['새벽러너', '작심삼일', '장비만풀셋']);
  const steal = await fetch(`http://${BASE}/api/me`, { method: 'PUT', headers: { authorization: `Bearer ${bot.code}.${rand(32)}` }, body: '{"name":"도둑"}' });
  assert.equal(steal.status, 409);
});

test('가상 친구: 뛰는 척하고, 페이스를 바꾸면 바뀌고 잠긴다', async () => {
  const a = await person('지훈');
  const w = await a.watch({ code: 'chingu22' });
  assert.equal((await w.next((m) => m.t === 'live')).state.no.p5, null);
  w.send({ t: 'press', move: 'p5' });
  assert.match((await w.next((m) => m.t === 'event')).text, /지훈의 공격/);
  const l = await w.next((m) => m.t === 'live' && m.state.gapS > 0);
  assert.deepEqual([l.state.targetPace, l.last.me], [300, true]);
  w.send({ t: 'press', move: 'p12' });
  assert.match((await w.next((m) => m.t === 'say')).text, /초 뒤에/);
  w.ws.close();
});

test('뛰는 중: 링크를 안 열어도 친구에게만 보이고, 페이스는 못 바꾸고, 끝나면 꺼진다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  await a.api('POST', `/friends/${b.code}`);
  assert.equal((await a.api('PUT', '/me/running', { on: true })).status, 200);
  const look = async () => { const f = await b.friend(a); return [f.running, f.open]; };
  assert.deepEqual(await look(), [false, false]);
  await b.api('POST', `/friends/${a.code}`);
  assert.deepEqual(await look(), [true, false]);
  await a.api('PUT', '/me/running', { on: false });
  assert.deepEqual(await look(), [false, false]);
});

test('프로필: 아이콘은 신청할 때부터, 기록은 서로 친구일 때만 보이고, 끄면 사라진다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  const stats = { runs: 4, totalM: 18500, week: '2026-12-14', weekM: 3500, month: '2026-12', monthM: 8500, longestM: 10000, bestPace: 350, score: 85.5, lastRun: '2026-12-15' };
  assert.equal((await a.api('PUT', '/me/profile', { icon: 'cat', stats: { ...stats, lat: 37.5 } })).status, 200);
  await a.api('POST', `/friends/${b.code}`);
  const req = await b.friend(a);
  assert.deepEqual([req.icon, req.stats, req.since], ['cat', null, undefined]);
  await b.api('POST', `/friends/${a.code}`);
  const f = await b.friend(a);
  assert.deepEqual(f.stats, stats);
  assert.ok(Math.abs(Date.now() - f.since) < 60_000);
  assert.deepEqual([(await a.friend(b)).icon, (await a.friend(b)).stats], ['', null]);
  // 다시 신청해도 친구 된 날은 그대로
  await a.api('POST', `/friends/${b.code}`);
  assert.equal((await b.friend(a)).since, f.since);

  await a.api('PUT', '/me/profile', { icon: '<b>', stats: { ...stats, runs: -3, week: 'x', bestPace: 'fast' } });
  const bad = await b.friend(a);
  assert.deepEqual([bad.icon, bad.stats.runs, bad.stats.week, bad.stats.bestPace], ['', 0, '', null]);
  await a.api('PUT', '/me/profile', { icon: 'cat', stats: null });
  assert.equal((await b.friend(a)).stats, null);
});

test('친구 링크: 수락 없이 바로 친구, 틀리거나 예전 링크면 신청, 거절한 사람은 링크로도 못 들어온다', async () => {
  const [a, b, d, e] = await Promise.all(['지훈', '민수', '수지', '영호'].map(person));
  const { invite } = await a.api('GET', '/me');
  assert.match(invite, /^[a-f0-9]{12}$/);
  assert.equal((await a.api('GET', '/me')).invite, invite);
  const page = await fetch(`http://${BASE}/add/${a.code}/${invite}`);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes(`mirun://add/${a.code}?t=${invite}`));
  assert.equal((await fetch(`http://${BASE}/add/${rand(8)}/${invite}`)).status, 404);

  assert.deepEqual(await b.api('GET', `/friends/${a.code}`), { status: null, name: '지훈' });
  assert.equal((await b.api('POST', `/friends/${a.code}`, { invite })).status, 'ok');
  assert.deepEqual([(await a.friend(b)).status, (await b.friend(a)).status], ['ok', 'ok']);

  // 먼저 신청해 둔 사람도 링크를 열면 바로 친구
  assert.equal((await d.api('POST', `/friends/${a.code}`, { invite: '000000000000' })).status, 'sent');
  assert.equal((await d.api('POST', `/friends/${a.code}`, { invite })).status, 'ok');

  const fresh = (await a.api('POST', '/me/invite')).invite;
  assert.notEqual(fresh, invite);
  assert.equal((await e.api('POST', `/friends/${a.code}`, { invite })).status, 'sent');
  await a.api('DELETE', `/friends/${e.code}`);
  assert.equal((await e.api('POST', `/friends/${a.code}`, { invite: fresh })).status, 'sent');
  assert.equal(await a.friend(e), undefined);
});

test('추천: 친구의 친구가 같이 아는 친구 순으로 나오고, 숨기거나 꺼 두면 안 나온다', async () => {
  const [me, b, d, x, y] = await Promise.all(['나', '민수', '수지', '영호', '하나'].map(person));
  for (const [p, q] of [[me, b], [me, d], [b, x], [d, x], [d, y]]) await befriend(p, q);
  const names = async () => (await me.api('GET', '/suggest')).people.map((p) => p.name);
  const { people } = await me.api('GET', '/suggest');
  assert.deepEqual(people.map((p) => [p.name, p.mutual, [...p.via].sort()]), [['영호', 2, ['민수', '수지']], ['하나', 1, ['수지']]]);
  assert.deepEqual((await x.api('GET', '/suggest')).people.map((p) => p.name).sort(), ['나', '하나']);

  await y.api('PUT', '/me/suggest', { on: false });
  assert.deepEqual(await names(), ['영호']);
  await y.api('PUT', '/me/suggest', { on: true });
  await me.api('DELETE', `/suggest/${y.code}`);
  assert.deepEqual(await names(), ['영호']);
  // 신청한 사람은 추천에서 빠지고, 나를 거절한 사람도 다시 안 나온다
  await me.api('POST', `/friends/${x.code}`);
  assert.deepEqual(await names(), []);
  await x.api('DELETE', `/friends/${me.code}`);
  assert.deepEqual(await names(), []);
});

test('링크: 앱 없이 들어온 누구나 바꾸고, 제한시간엔 막히고, 막은 사람은 못 누르고, 끝나면 흔적이 없다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  assert.equal(await refused(`/api/live/${rand(8)}?v=${rand(16)}`), true);
  assert.equal(await refused(`/api/live/${a.code}?v=x`), true);

  // 안 뛸 때 들어와도 기다릴 수 있다
  const web = await a.visit('visitora', '수지'), bad = await a.visit('visitorb', '시 발');
  assert.equal((await web.next((m) => m.t === 'live')).state, null);
  const app = await b.watch(a); // 앱에서는 이름이 확인된 채로

  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  const first = await web.next((m) => m.t === 'live' && m.state && m.watching === 3);
  assert.deepEqual([first.name, first.online, first.last, first.blocked], ['지훈', true, null, false]);
  assert.equal((await runner.next((m) => m.t === 'crew' && m.watching === 3)).watching, 3);

  // 3분 페이스는 앱으로 들어온 사람만. 웹에서 직접 보내도 러너에게 안 간다
  web.send({ t: 'press', move: 'p3' });
  assert.match((await web.next((m) => m.t === 'say')).text, /앱을 깐 사람만/);
  web.send({ t: 'press', move: 'p5' });
  const p1 = await runner.next((m) => m.t === 'press');
  assert.deepEqual([p1.move, p1.name], ['p5', '수지']);
  runner.send({ t: 'result', reqId: p1.reqId, ok: true, text: '수지의 공격!' });
  assert.equal((await app.next((m) => m.t === 'event')).text, '수지의 공격!');

  // 제한시간: 누구든 이유가 돌아오고 러너에게 안 간다
  const wait = '방금 누가 바꿨어요. 59초 뒤에 바꿀 수 있어요.';
  // 위치는 받지 않는다. 옛 앱이 동네 이름이나 좌표를 보내도 버린다. 코치가 한 말은 보인다
  runner.send({ t: 'state', state: { ...state, elapsedS: 400.5, area: '강남구 역삼동', lat: 37.5, lng: 127, line: { who: 'exf', text: '자니?' } } });
  const where = (await web.next((m) => m.t === 'live' && m.state?.elapsedS === 400.5)).state;
  assert.deepEqual([where.area, where.lat, where.lng], [undefined, undefined, undefined]);
  assert.deepEqual(where.line, { who: 'exf', text: '자니?' });
  runner.send({ t: 'state', state: { ...state, elapsedS: 400.6 } });
  assert.equal((await web.next((m) => m.t === 'live' && m.state?.elapsedS === 400.6)).state.line, undefined);

  runner.send({ t: 'state', state: { ...state, elapsedS: 401, gapS: 59, no: Object.fromEntries(Object.keys(free).map((k) => [k, wait])) } });
  const locked = await web.next((m) => m.t === 'live' && m.state?.gapS === 59);
  assert.deepEqual(locked.last, { name: '수지', move: 'p5', me: true });
  assert.equal((await app.next((m) => m.t === 'live' && m.state?.gapS === 59)).last.me, false);
  app.send({ t: 'press', move: 'p12' });
  assert.equal((await app.next((m) => m.t === 'say')).text, wait);

  // 욕은 이름으로 안 불린다. 앱 이용자는 앱에서 정한 이름으로
  runner.send({ t: 'state', state: { ...state, elapsedS: 460 } });
  await app.next((m) => m.t === 'live' && m.state?.elapsedS === 460);
  bad.send({ t: 'press', move: 'p4' });
  assert.equal((await runner.next((m) => m.t === 'press')).name, '익명');
  app.send({ t: 'press', move: 'p3' });
  assert.equal((await runner.next((m) => m.t === 'press')).name, '민수');

  // 막기는 앱이 끊겼다 다시 붙어도 그대로고, 다른 사람은 상관없다
  const id = p1.reqId.split(':')[0];
  runner.send({ t: 'block', id });
  await web.next((m) => m.t === 'live' && m.blocked);
  runner.ws.close();
  await web.next((m) => m.t === 'live' && !m.online);
  const again = a.run();
  await again.opened;
  assert.equal((await again.next((m) => m.t === 'crew')).watching, 3);
  await web.next((m) => m.t === 'live' && m.online && m.blocked);
  web.send({ t: 'press', move: 'p5' });
  // 2초에 한 번만 받으므로 그 사이 누른 건 조용히 버려질 수 있다. 어느 쪽이든 러너에게는 안 간다
  await assert.rejects(again.next((m) => m.t === 'press', 400));

  again.send({ t: 'end' });
  assert.equal((await bad.next((m) => m.t === 'live' && !m.state)).last, null);
  const next = a.run('run2');
  await next.opened;
  next.send({ t: 'state', state: { ...state, elapsedS: 5 } });
  const fresh = await web.next((m) => m.t === 'live' && m.state?.elapsedS === 5);
  assert.deepEqual([fresh.last, fresh.blocked], [null, false]);
  for (const x of [web, bad, app, next]) x.ws.close();
});

test('신고: 앱 이용자만 보내고, 열쇠가 있어야 보이고, 내보낸 사람은 사라진다', async () => {
  const [a, b, d] = await Promise.all(['지훈', '나쁜놈', '수지'].map(person));
  await befriend(a, b);
  const admin = async (method, path = '', key = REPORT_KEY) => {
    const r = await fetch(`http://${BASE}/api/reports${path}`, { method, headers: { authorization: `Bearer ${key}` } });
    return { status: r.status, ...(await r.json()) };
  };
  const mine = async () => (await admin('GET')).reports.filter((r) => [a.code, d.code].includes(r.by));

  assert.equal((await fetch(`http://${BASE}/api/report`, { method: 'POST', body: '{}' })).status, 401);
  for (const bad of [{ target: b.code, reason: 'name' }, { target: `app-${b.code}`, reason: 'toString' }, { target: '<b>', reason: 'name' }]) assert.equal((await a.api('POST', '/report', bad)).status, 400);
  const send = { target: `app-${b.code}`, name: '나쁜놈', reason: 'threat' };
  assert.equal((await a.api('POST', '/report', send)).status, 200);
  assert.equal((await a.api('POST', '/report', send)).status, 200); // 두 번 눌러도 하나
  assert.equal((await d.api('POST', '/report', { target: 'web-abcdefabcdef', name: '너희집앞', reason: 'name' })).status, 200);

  for (const key of ['', 'x', REPORT_KEY + 'x']) assert.equal((await admin('GET', '', key)).status, 401);
  assert.equal((await fetch(`http://${BASE}/reports`)).status, 200);
  const [web, app] = await mine();
  assert.deepEqual([web.name, web.reason, web.by], ['너희집앞', 'name', d.code]);
  assert.deepEqual([app.target, app.reason, app.by], [`app-${b.code}`, 'threat', a.code]);
  assert.equal((await mine()).length, 2);

  // 웹으로 들어온 사람은 계정이 없어서 내보낼 수 없고, 처리했으면 지운다
  assert.equal((await admin('POST', `/${web.id}/ban`)).status, 404);
  assert.equal((await admin('DELETE', `/${web.id}`)).status, 200);

  assert.equal((await admin('POST', `/${app.id}/ban`)).status, 200);
  assert.deepEqual(await mine(), []);
  assert.equal(await a.friend(b), undefined);
  assert.equal((await b.api('GET', '/me')).status, 401);
  assert.equal((await b.api('PUT', '/me', { name: '또왔다' })).status, 409);
  assert.equal((await fetch(`http://${BASE}/live/${b.code}`)).status, 404);

  for (let i = 0; i < 25; i++) await a.api('POST', '/report', { target: `web-${String(i).padStart(12, '0')}`, name: 'x', reason: 'other' });
  assert.equal((await a.api('POST', '/report', { target: 'web-zzzzzzzzzzzz', name: 'x', reason: 'other' })).status, 429);
});

test('끊은 친구: 앱에서는 안 뛰는 것처럼 보이고, 못 누르고, 예전 친구 링크로 새 계정을 만들어도 못 돌아온다', async () => {
  const [a, ex, pal, back] = await Promise.all(['지훈', '전애인', '수지', '새이름'].map(person));
  const { invite } = await a.api('GET', '/me');
  for (const p of [ex, pal]) assert.equal((await p.api('POST', `/friends/${a.code}`, { invite })).status, 'ok');
  const [bad, good, runner] = [await ex.watch(a), await pal.watch(a), a.run()];
  await runner.opened;
  runner.send({ t: 'state', state });
  await bad.next((m) => m.t === 'live' && m.state && m.watching === 2);

  // 보고 있는 중에 끊으면 바로 사라지고, 구경꾼 수에서도 빠진다
  await a.api('DELETE', `/friends/${ex.code}`);
  const gone = await bad.next((m) => m.t === 'live' && !m.state && m.watching === 0);
  assert.deepEqual([gone.online, gone.blocked], [false, false]);
  await runner.next((m) => m.t === 'crew' && m.watching === 1);
  bad.send({ t: 'press', move: 'p4' });
  const again = await ex.watch(a); // 다시 들어와도
  assert.equal((await again.next((m) => m.t === 'live')).state, null);
  again.send({ t: 'press', move: 'p3' });
  await assert.rejects(runner.next((m) => m.t === 'press', 500));
  good.send({ t: 'press', move: 'p4' }); // 남은 친구는 그대로
  const press = await runner.next((m) => m.t === 'press');
  assert.equal(press.name, '수지');
  runner.send({ t: 'result', reqId: press.reqId, ok: true, text: '수지의 공격!' });
  await good.next((m) => m.t === 'event');
  await assert.rejects(again.next((m) => m.t === 'event' || (m.t === 'live' && m.state), 300));

  const now = (await a.api('GET', '/me')).invite;
  assert.notEqual(now, invite);
  assert.equal((await back.api('POST', `/friends/${a.code}`, { invite })).status, 'sent');
  assert.equal((await a.friend(back)).status, 'got');

  // 내가 다시 신청하면 풀린다
  await a.api('POST', `/friends/${ex.code}`);
  await ex.api('POST', `/friends/${a.code}`);
  const ok = await ex.watch(a);
  assert.equal((await ok.next((m) => m.t === 'live')).state.gearName, state.gearName);
  for (const x of [bad, again, good, ok, runner]) x.ws.close();
});

test('방해 링크 새로 만들기: 예전 주소와 들어와 있던 사람은 끊기고, 친구와 새 주소는 된다', async () => {
  const [a, pal, other] = await Promise.all(['지훈', '수지', '영호'].map(person));
  await befriend(a, pal);
  const old = await a.visit('oldvisitor');
  const closed = new Promise((ok) => { old.ws.onclose = (e) => ok(e.code); });
  assert.equal((await a.api('GET', '/me')).live, '');
  const { live } = await a.api('POST', '/me/live');
  assert.match(live, /^[a-f0-9]{12}$/);
  assert.equal(await closed, 4004);
  assert.equal((await a.api('GET', '/me')).live, live);

  const page = async (path) => (await fetch(`http://${BASE}${path}`)).status;
  assert.deepEqual([await page(`/live/${a.code}`), await page(`/live/${a.code}/000000000000`), await page(`/live/${a.code}/${live}`)], [404, 404, 200]);
  const v = rand(16);
  assert.equal(await refused(`/api/live/${a.code}?v=${v}`), true);
  assert.equal(await refused(`/api/live/${a.code}?t=${live}&v=${v}`), false);

  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  const sees = async (who, t = '') => {
    const w = client(`${who.watchPath(a)}&t=${t}`);
    await w.opened;
    const m = await w.next((x) => x.t === 'live');
    w.ws.close();
    return !!m.state;
  };
  await (await pal.watch(a)).next((m) => m.t === 'live' && m.state);
  assert.deepEqual([await sees(pal), await sees(other), await sees(other, live)], [true, false, true]);

  // 예전 친구 링크 페이지는 새 방해 링크를 안 알려 준다
  const { invite } = await a.api('GET', '/me');
  const text = async (i) => (await fetch(`http://${BASE}/add/${a.code}/${i}`)).text();
  assert.ok((await text(invite)).includes(`/live/${a.code}/${live}`));
  assert.ok(!(await text('000000000000')).includes(live));
  runner.ws.close();
});

test('모르는 사람 다 내보내기: 친구만 남고, 새로 들어와도 안 보이고, 다시 받을 수 있고, 다음 러닝엔 풀린다', async () => {
  const [a, pal, other] = await Promise.all(['지훈', '수지', '영호'].map(person));
  await befriend(a, pal);
  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  const web = await a.visit('strangerweb'), app = await other.watch(a), friend = await pal.watch(a);
  for (const w of [web, app, friend]) await w.next((m) => m.t === 'live' && m.state && m.watching === 3);
  await runner.next((m) => m.t === 'crew' && m.watching === 3 && m.only === false);

  runner.send({ t: 'only', on: true });
  await runner.next((m) => m.t === 'crew' && m.watching === 1 && m.only);
  for (const w of [web, app]) await w.next((m) => m.t === 'live' && !m.state && !m.online && !m.blocked);
  const back = await a.visit('strangernew');
  assert.equal((await back.next((m) => m.t === 'live')).state, null);
  back.send({ t: 'press', move: 'p5' });
  app.send({ t: 'press', move: 'p5' });
  await assert.rejects(runner.next((m) => m.t === 'press', 400));
  friend.send({ t: 'press', move: 'p5' });
  assert.equal((await runner.next((m) => m.t === 'press')).name, '수지');

  // 앱이 끊겼다 다시 붙어도 그대로
  runner.ws.close();
  const again = a.run();
  await again.opened;
  await again.next((m) => m.t === 'crew' && m.only);
  again.send({ t: 'only', on: false });
  await again.next((m) => m.t === 'crew' && m.watching === 4 && !m.only);
  await back.next((m) => m.t === 'live' && m.state);

  again.send({ t: 'only', on: true });
  await again.next((m) => m.t === 'crew' && m.only);
  again.send({ t: 'end' });
  again.ws.close();
  const next = a.run('run2');
  await next.opened;
  next.send({ t: 'state', state: { ...state, elapsedS: 5 } });
  await back.next((m) => m.t === 'live' && m.state?.elapsedS === 5);
  for (const x of [web, app, friend, back, next]) x.ws.close();
});

test('악마 순위와 결과: 많이 누른 순서로 보이고, 끝나면 보던 사람에게만 결과가 가고, 다음 러닝엔 새로 센다', async () => {
  const a = await person('지훈');
  const [one, two] = [await a.visit('rankerone', '수지'), await a.visit('rankertwo', '민수')];
  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  await one.next((m) => m.t === 'live' && m.state);
  const press = async (w, move) => {
    w.send({ t: 'press', move });
    const p = await runner.next((m) => m.t === 'press');
    runner.send({ t: 'result', reqId: p.reqId, ok: true, text: '바꿈' });
    return p.reqId.split(':')[0];
  };
  await press(one, 'p12');
  assert.equal((await one.next((m) => m.t === 'event')).me, true);
  assert.equal((await two.next((m) => m.t === 'event')).me, false);
  const bully = await press(two, 'p4');
  await new Promise((ok) => setTimeout(ok, 2100)); // 한 사람은 2초에 한 번
  await press(two, 'p5');
  await two.next((m) => m.t === 'event' && m.move === 'p5');
  runner.send({ t: 'state', state: { ...state, distanceM: 5000, elapsedS: 1800 } });
  const l = await one.next((m) => m.t === 'live' && m.state?.elapsedS === 1800);
  assert.deepEqual(l.top, [{ at: 1, name: '민수', n: 2, me: false }, { at: 2, name: '수지', n: 1, me: true }]);

  runner.send({ t: 'end' });
  const [d1, d2] = [await one.next((m) => m.t === 'done'), await two.next((m) => m.t === 'done')];
  assert.deepEqual([d1.distanceM, d1.elapsedS, d1.presses, d1.mine], [5000, 1800, 3, { n: 1, fastS: 0 }]);
  assert.deepEqual(d2.mine, { n: 2, fastS: 60 });
  const late = await a.visit('rankerlate');
  assert.equal((await late.next((m) => m.t === 'live')).state, null);
  await assert.rejects(late.next((m) => m.t === 'done', 300));

  // 다음 러닝은 처음부터. 막으면 순위에서도 빠진다
  const next = a.run('run2');
  await next.opened;
  next.send({ t: 'state', state: { ...state, elapsedS: 5 } });
  assert.deepEqual((await one.next((m) => m.t === 'live' && m.state?.elapsedS === 5)).top, []);
  await new Promise((ok) => setTimeout(ok, 2100));
  two.send({ t: 'press', move: 'p6' });
  const p = await next.next((m) => m.t === 'press');
  next.send({ t: 'result', reqId: p.reqId, ok: true, text: '바꿈' });
  await one.next((m) => m.t === 'event');
  next.send({ t: 'block', id: bully });
  assert.deepEqual((await one.next((m) => m.t === 'live' && m.last && m.top.length === 0)).top, []);
  for (const x of [one, two, late, runner, next]) x.ws.close();
});

test('가상 친구: 웹 링크로도 뛰는 척을 볼 수 있다', async () => {
  assert.equal((await fetch(`http://${BASE}/live/chingu22`)).status, 200);
  const w = client(`/api/live/chingu22?v=${'demo'.padEnd(12, '0')}&name=${encodeURIComponent('지우')}`);
  await w.opened;
  assert.equal((await w.next((m) => m.t === 'live')).state.line.who, 'exf');
  w.send({ t: 'press', move: 'p4' });
  assert.ok((await w.next((m) => m.t === 'live' && m.top.some((r) => r.me))).last.me);
  w.ws.close();
});

test('누가 보는지: 러너에게만 이름이 보이고, 친구가 위로, 나가면 빠지고, 막으면 표시된다', async () => {
  const [a, pal] = await Promise.all(['지훈', '수지'].map(person));
  await befriend(a, pal);
  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  const web = await a.visit('watcherweb', '영희'), friend = await pal.watch(a);
  const { who } = await runner.next((m) => m.t === 'crew' && m.who.length === 2);
  assert.deepEqual(who.map((p) => [p.name, p.friend, p.blocked]), [['수지', true, false], ['영희', false, false]]);
  assert.equal((await web.next((m) => m.t === 'live' && m.watching === 2)).who, undefined);
  runner.send({ t: 'block', id: who[1].id });
  await runner.next((m) => m.t === 'crew' && m.who[1]?.blocked);
  web.ws.close();
  await runner.next((m) => m.t === 'crew' && m.watching === 1 && m.who[0]?.name === '수지');
  for (const x of [friend, runner]) x.ws.close();
});

test('막은 앱 이용자: 친구가 아니면 다음 러닝에도 안 보이고, 친구는 이번 러닝만', async () => {
  const [a, pal, other] = await Promise.all(['지훈', '수지', '영호'].map(person));
  await befriend(a, pal);
  const runner = a.run();
  await runner.opened;
  runner.send({ t: 'state', state });
  const app = await other.watch(a), friend = await pal.watch(a);
  for (const w of [app, friend]) await w.next((m) => m.t === 'live' && m.state);
  runner.send({ t: 'block', id: `app-${other.code}` });
  runner.send({ t: 'block', id: `app-${pal.code}` });
  await app.next((m) => m.t === 'live' && !m.state);
  await friend.next((m) => m.t === 'live' && m.state && m.blocked);
  runner.send({ t: 'end' });
  runner.ws.close();

  const next = a.run('run2');
  await next.opened;
  next.send({ t: 'state', state: { ...state, elapsedS: 5 } });
  await friend.next((m) => m.t === 'live' && m.state?.elapsedS === 5 && !m.blocked);
  const retry = await other.watch(a);
  assert.equal((await retry.next((m) => m.t === 'live')).state, null);
  retry.send({ t: 'press', move: 'p5' });
  await assert.rejects(next.next((m) => m.t === 'press', 400));
  assert.equal((await a.friend(pal)).status, 'ok');
  for (const x of [app, friend, retry, next]) x.ws.close();
});

test('도배: 한 곳에서 신청을 쏟아부어도 진짜 친구의 신청은 도착한다', async () => {
  const [a, real] = await Promise.all(['지훈', '진짜친구'].map(person));
  const ask = async (name, ip) => {
    const [code, key] = [rand(8), rand(32)];
    const send = (method, path, body) => fetch(`http://${BASE}/api${path}`, { method, headers: { authorization: `Bearer ${code}.${key}`, 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
    await send('PUT', '/me', { name });
    return (await send('POST', `/friends/${a.code}`, {})).status;
  };
  const one = [];
  for (let i = 0; i < 12; i++) one.push(await ask(`봇${i}`, '203.0.113.7'));
  assert.deepEqual(one, [...Array(10).fill(200), 429, 429]);
  for (let i = 0; i < 30; i++) assert.equal(await ask(`봇${i}`, `198.51.100.${i}`), 200);
  assert.equal((await real.api('POST', `/friends/${a.code}`)).status, 'sent');
  const got = (await a.api('GET', '/me')).friends;
  assert.equal(got.length, 30);
  assert.ok(got.some((f) => f.code === real.code));
});
