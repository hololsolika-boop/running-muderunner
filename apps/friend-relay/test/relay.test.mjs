// 로컬 wrangler dev로 중계 서버를 띄우고, 러너(앱 역할)와 친구 두 명을 WebSocket으로 붙여 본다.
// npm --workspace apps/friend-relay test
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `127.0.0.1:${PORT}`;
let dev;

before(async () => {
  dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'VOTE_MS:3000', '--persist-to', `/tmp/mirun-relay-${PORT}`], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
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

const state = { runner: '지훈', status: 'running', gear: 'easy', gearName: '썸 타며 수다 모드', emoji: '💬', targetPace: 380, currentPace: 377, distanceM: 1234, elapsedS: 400, attack: null, mercy: null, attacksLeft: 3, mercyLeft: 2, waitS: 0, bpm: 160 };

test('친구 페이지가 뜬다', async () => {
  const res = await fetch(`http://${BASE}/r/room12345a`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /멧돼지 풀기/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await fetch(`http://${BASE}/r/BAD!`)).status, 404);
});

test('러너 상태가 친구에게 가고, 친구 버튼이 러너에게 가고, 결과가 모두에게 간다', async () => {
  const room = `t${Date.now().toString(36)}`.slice(0, 12);
  const runner = client(`/api/rooms/${room}/runner?key=secret-key-1234567890`);
  await runner.opened;
  runner.send({ t: 'state', state });

  const a = client(`/api/rooms/${room}/friend?name=${encodeURIComponent('민수<script>')}`);
  await a.opened;
  const hello = await a.next((m) => m.t === 'hello');
  assert.equal(hello.online, true);
  assert.equal(hello.state.runner, '지훈');
  const friends = await runner.next((m) => m.t === 'friends' && m.count === 1);
  assert.deepEqual(friends.names, ['민수script']);

  const b = client(`/api/rooms/${room}/friend?name=지민`);
  await b.opened;
  await b.next((m) => m.t === 'hello');

  a.send({ t: 'press', move: 'boar' });
  const press = await runner.next((m) => m.t === 'press');
  assert.equal(press.move, 'boar');
  assert.equal(press.name, '민수script');

  // 같은 친구가 바로 또 누르면 서버가 막는다 (러너에게 안 감)
  a.send({ t: 'press', move: 'boar' });
  const spam = await a.next((m) => m.t === 'result');
  assert.equal(spam.ok, false);

  runner.send({ t: 'result', reqId: press.reqId, ok: true, text: '민수가 멧돼지 풀었다.' });
  const mine = await a.next((m) => m.t === 'result');
  assert.equal(mine.ok, true);
  const ev = await b.next((m) => m.t === 'event');
  assert.equal(ev.name, '민수script');
  assert.equal(ev.move, 'boar');

  // 다른 key로는 이 방의 러너가 될 수 없다
  const thief = new WebSocket(`ws://${BASE}/api/rooms/${room}/runner?key=another-key-1234567890`);
  await new Promise((ok) => { thief.onerror = ok; thief.onclose = ok; thief.onopen = () => assert.fail('남의 방에 붙음'); });

  // 러너가 끊기면 친구에게 알림, 다시 붙으면 복구
  runner.ws.close();
  const off = await b.next((m) => m.t === 'online' && m.online === false);
  assert.equal(off.online, false);
  b.send({ t: 'press', move: 'mercy' });
  const nobody = await b.next((m) => m.t === 'result');
  assert.equal(nobody.ok, false);

  const again = client(`/api/rooms/${room}/runner?key=secret-key-1234567890`);
  await again.opened;
  await b.next((m) => m.t === 'online' && m.online === true);
  again.send({ t: 'end' });
  await a.next((m) => m.t === 'end');
  for (const c of [a, b, again]) c.ws.close();
});

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const refused = (path) => new Promise((ok) => { const w = new WebSocket(`ws://${BASE}${path}`); w.onopen = () => { w.close(); ok(false); }; w.onerror = () => ok(true); });

test('인스타 링크: 투표로 하나만 러너에게 가고, 끝나면 달린 내용이 남지 않는다', async () => {
  const room = `c${Date.now().toString(36)}`.slice(0, 12);
  const key = 'crowd-key-1234567890';
  const claim = (k) => fetch(`http://${BASE}/api/rooms/${room}/claim`, { method: 'POST', body: k });

  // 등록 전엔 못 들어가고, 등록하면 다른 사람이 못 가져간다
  assert.equal(await refused(`/api/rooms/${room}/crowd?v=voter0000000a`), true);
  assert.equal((await claim(key)).status, 200);
  assert.equal((await claim(key)).status, 200);
  assert.equal((await claim('someone-else-1234567890')).status, 403);
  assert.equal(await refused(`/api/rooms/${room}/runner?mode=crowd&key=someone-else-1234567890`), true);
  // 투표 방 주소로 친구 모드에 들어가 투표를 건너뛸 수 없다
  assert.equal(await refused(`/api/rooms/${room}/friend?name=a`), true);
  const page = await fetch(`http://${BASE}/live/${room}`);
  assert.match(await page.text(), /페이스 조종하기/);

  // 안 뛸 때 들어온 구경꾼
  const [a, b, c] = ['a', 'b', 'c'].map((x) => client(`/api/rooms/${room}/crowd?v=voter0000000${x}`));
  await Promise.all([a, b, c].map((x) => x.opened));
  const idle = await a.next((m) => m.t === 'live');
  assert.equal(idle.state, null);
  assert.equal(idle.online, false);

  const runner = client(`/api/rooms/${room}/runner?mode=crowd&key=${key}`);
  await runner.opened;
  const live = { ...state, faster: null, slower: null, attack: '심박이 높아요' };
  runner.send({ t: 'state', state: live });
  await a.next((m) => m.t === 'live' && m.online && m.state?.runner === '지훈');
  assert.equal((await runner.next((m) => m.t === 'friends' && m.count === 3)).names.length, 0);

  // 막힌 것은 이유가 돌아오고, 마음을 바꾸면 표가 옮겨 간다
  a.send({ t: 'vote', move: 'boar' });
  assert.equal((await a.next((m) => m.t === 'no')).text, '심박이 높아요');
  await sleep(600);
  a.send({ t: 'vote', move: 'faster' });
  await a.next((m) => m.t === 'live' && m.mine === 'faster');
  await sleep(600);
  a.send({ t: 'vote', move: 'slower' });
  b.send({ t: 'vote', move: 'slower' });
  c.send({ t: 'vote', move: 'faster' });
  // 같은 사람이 창을 하나 더 열어도 한 표
  const a2 = client(`/api/rooms/${room}/crowd?v=voter0000000a`);
  await a2.opened;
  a2.send({ t: 'vote', move: 'slower' });
  await sleep(300);
  runner.send({ t: 'state', state: { ...live, elapsedS: 401 } });
  const tally = await b.next((m) => m.t === 'live' && m.state?.elapsedS === 401);
  assert.deepEqual(tally.round.counts, { slower: 2, faster: 1 });
  assert.equal(tally.mine, 'slower');

  await sleep(tally.round.leftMs + 100);
  runner.send({ t: 'state', state: { ...live, elapsedS: 421 } });
  const press = await runner.next((m) => m.t === 'press');
  assert.equal(press.move, 'slower');
  assert.equal(press.name, '구경꾼 2명');
  runner.send({ t: 'result', reqId: press.reqId, ok: true, text: '구경꾼 2명의 선택!' });
  const done = await c.next((m) => m.t === 'decided');
  assert.deepEqual([done.move, done.votes, done.total, done.ok], ['slower', 2, 3, true]);

  runner.send({ t: 'end' });
  const end = await c.next((m) => m.t === 'live' && m.ended);
  assert.equal(end.state, null);
  for (const x of [a, a2, b, c, runner]) x.ws.close();
});
