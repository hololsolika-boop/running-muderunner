// 로컬 wrangler dev로 친구 서버를 띄우고, 친구 추가부터 러닝 중 조종까지 앱이 하는 요청을 그대로 해 본다.
// npm --workspace apps/friend-relay test
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `127.0.0.1:${PORT}`;
let dev;

before(async () => {
  dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'TURN_MS:1500', '--persist-to', `/tmp/mirun-relay-${PORT}`], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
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

const free = { boar: null, police: null, mercy: null, faster: null, slower: null };
const state = { status: 'running', gearName: '썸 타며 수다 모드', emoji: '💬', targetPace: 380, currentPace: 377, distanceM: 1234, elapsedS: 400, no: free };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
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

test('초대 페이지: 이름과 코드가 보이고, 이름으로 태그를 못 넣는다', async () => {
  const a = await person('<b>"&');
  const res = await fetch(`http://${BASE}/add/${a.code}`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, new RegExp(`mirun://add/${a.code}`));
  assert.doesNotMatch(html, /b"&의/);
  assert.equal((await fetch(`http://${BASE}/add/${rand(8)}`)).status, 404);
});

test('친구: 서로 신청해야 친구가 되고, 거절하면 다시 안 보이고, 끊으면 양쪽에서 사라진다', async () => {
  const [a, b] = [await person('지훈'), await person('민수')];
  assert.equal((await a.api('POST', `/friends/${a.code}`)).status, 400);
  assert.equal((await a.api('POST', `/friends/${rand(8)}`)).status, 404);
  await a.api('POST', `/friends/${b.code}`);
  assert.equal((await a.friend(b)).status, 'sent');
  assert.equal((await b.friend(a)).status, 'got');
  // 수락 전에는 권한도 못 주고 못 본다
  assert.equal((await a.api('PUT', `/friends/${b.code}/grant`, { grant: 'always' })).status, 404);
  assert.equal(await refused(b.watchPath(a)), true);

  await b.api('DELETE', `/friends/${a.code}`);
  assert.equal(await a.friend(b), undefined);
  await a.api('POST', `/friends/${b.code}`);
  assert.equal(await b.friend(a), undefined);
  // 거절했던 쪽이 신청하면 바로 친구
  assert.equal((await b.api('POST', `/friends/${a.code}`)).status, 'ok');
  assert.equal((await a.friend(b)).status, 'ok');
  assert.equal((await b.friend(a)).status, 'ok');
  assert.equal((await b.friend(a)).theirGrant, 'watch');

  await a.api('DELETE', '/me');
  assert.equal(await b.friend(a), undefined);
  assert.equal((await fetch(`http://${BASE}/add/${a.code}`)).status, 404);
});

test('운전대: 권한 받은 한 명만 조종하고, 시간이 되면 다음 사람에게, 뺏으면 그 러닝은 끝', async () => {
  const [a, b, c, stranger] = await Promise.all(['지훈', '민수', '지민', '남남'].map(person));
  await befriend(a, b);
  await befriend(a, c);
  assert.equal(await refused(stranger.watchPath(a)), true);

  const runner = a.run();
  await runner.opened;
  const tick = (n = 400) => runner.send({ t: 'state', state: { ...state, elapsedS: n } });
  tick();
  const wb = await b.watch(a), wc = await c.watch(a);
  const first = await wb.next((m) => m.t === 'live' && m.state);
  assert.deepEqual([first.name, first.online, first.grant, first.driver], ['지훈', true, 'watch', null]);
  assert.equal((await b.friend(a)).running, true);

  // 구경만: 잡을 수도 누를 수도 없고, 조를 수 있다
  wb.send({ t: 'take' });
  assert.match((await wb.next((m) => m.t === 'say')).text, /권한/);
  wb.send({ t: 'press', move: 'boar' });
  assert.match((await wb.next((m) => m.t === 'say')).text, /운전대/);
  wb.send({ t: 'ask' });
  assert.deepEqual(await runner.next((m) => m.t === 'ask'), { t: 'ask', code: b.code, name: '민수' });
  runner.send({ t: 'allow', code: b.code });
  await wb.next((m) => m.t === 'live' && m.grant === 'once');
  await a.api('PUT', `/friends/${c.code}/grant`, { grant: 'always' });

  wb.send({ t: 'take' });
  await wb.next((m) => m.t === 'live' && m.driver?.me);
  await runner.next((m) => m.t === 'crew' && m.driver === '민수');
  wc.send({ t: 'take' });
  await wc.next((m) => m.t === 'live' && m.turn === 1 && m.driver.name === '민수');
  wc.send({ t: 'press', move: 'boar' });
  assert.match((await wc.next((m) => m.t === 'say')).text, /운전대/);

  wb.send({ t: 'press', move: 'faster' });
  const press = await runner.next((m) => m.t === 'press');
  assert.deepEqual([press.move, press.name], ['faster', '민수']);
  runner.send({ t: 'result', reqId: press.reqId, ok: true, text: '민수의 선택!' });
  assert.equal((await wc.next((m) => m.t === 'event')).name, '민수');

  // 보장 시간이 지나면 기다리던 사람에게
  await sleep(1600);
  tick(402);
  await wc.next((m) => m.t === 'live' && m.driver?.me);
  // 앱이 끊겼다 같은 러닝으로 다시 붙어도 그대로
  runner.ws.close();
  await wc.next((m) => m.t === 'live' && !m.online);
  const again = a.run();
  await again.opened;
  assert.equal((await again.next((m) => m.t === 'crew')).driver, '지민');

  again.send({ t: 'kick' });
  await wc.next((m) => m.t === 'live' && m.kicked && !m.driver);
  wc.send({ t: 'take' });
  assert.match((await wc.next((m) => m.t === 'say')).text, /뺏었/);

  // 끝나면 상태가 지워지고, 한 번만 준 권한은 사라지고 계속 준 권한은 남는다
  again.send({ t: 'end' });
  await wb.next((m) => m.t === 'live' && !m.state && m.grant === 'watch');
  assert.equal((await b.friend(a)).running, false);
  assert.equal((await c.friend(a)).theirGrant, 'always');

  // 끝난 뒤에 준 '한 번만'은 다음 러닝에서 쓸 수 있다
  await a.api('PUT', `/friends/${b.code}/grant`, { grant: 'once' });
  const next = a.run('run2');
  await next.opened;
  next.send({ t: 'state', state });
  wb.send({ t: 'take' });
  await wb.next((m) => m.t === 'live' && m.driver?.me && m.state);

  // 친구를 끊으면 보던 화면도 바로 끊긴다
  const closed = new Promise((ok) => { wb.ws.onclose = ok; });
  await a.api('DELETE', `/friends/${b.code}`);
  await closed;
  for (const x of [wc, next]) x.ws.close();
});
