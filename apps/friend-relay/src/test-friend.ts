import { PACES } from './paces';
import type { FriendProfile, FriendStats, GuestMsg, Rank, RunnerState, ToGuest } from './protocol';

/**
 * 혼자서 친구 기능을 해 볼 때 쓰는 가상 친구들. 코드로 신청하면 기다리지 않고 바로 친구가 된다.
 * 서버에 저장하는 게 없다. 친구 목록은 신청한 사람 쪽에만 남는다.
 * chingu22와 친구가 되면 나머지가 '알 수도 있는 친구'에 나온다.
 *
 * 출시 전에 이 파일과 index.ts에서 쓰는 곳을 지운다.
 */
interface TestFriend extends FriendProfile { name: string; running: boolean; open: boolean }

const DAY = 86_400_000;
/** 한국 날짜 (YYYY-MM-DD) */
const day = (ago: number) => new Date(Date.now() + 9 * 3_600_000 - ago * DAY).toISOString().slice(0, 10);
const stats = (runs: number, totalKm: number, weekKm: number, monthKm: number, longestKm: number, bestPace: number, score: number, lastAgo: number): FriendStats => {
  const monday = (new Date(`${day(0)}T00:00:00Z`).getUTCDay() + 6) % 7;
  return {
    runs, totalM: totalKm * 1000, week: day(monday), weekM: weekKm * 1000, month: day(0).slice(0, 7), monthM: monthKm * 1000,
    longestM: longestKm * 1000, bestPace, score, lastRun: day(lastAgo),
  };
};

export const TEST_CODES = ['chingu22', 'chingu33', 'chingu44', 'chingu55'];

export function testFriend(code: string): TestFriend | null {
  switch (code) {
    case 'chingu22': return { name: '가상친구', icon: 'dog', running: true, open: true, stats: stats(42, 231.4, 12.3, 48.9, 15.2, 318, 87.31, 0) };
    case 'chingu33': return { name: '새벽러너', icon: 'ghost', running: true, open: false, stats: stats(188, 1204.7, 31.5, 126.2, 42.2, 271, 93.08, 0) };
    case 'chingu44': return { name: '작심삼일', icon: 'sloth', running: false, open: false, stats: stats(3, 6.1, 0, 0, 2.8, 455, 41.9, 38) };
    case 'chingu55': return { name: '장비만풀셋', icon: '', running: false, open: false, stats: null };
    default: return null;
  }
}

const LINES = ['벌써 숨차? 나 아직 화장도 안 지웠는데.', '얘기 좀 해. 왜 도망가? 찔리는 거 있어?', '처음만 뜨거운 거, 나 그거 제일 싫었어.', '오 뛰네? 나 만날 때나 그렇게 뛰지.'];

/**
 * 뛰는 척하는 가상 친구. 페이스를 바꾸면 진짜처럼 30초 동안 바뀌고 1분 동안 잠긴다.
 * 웹 링크(/live/chingu22)로 들어오면 2분 30초 뒤에 끝나서 결과 화면까지 볼 수 있다
 */
export function fakeRun(name: string, guest: string, web = false): Response {
  const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
  server.accept();
  const easy = PACES.find((p) => p.move === 'p7')!;
  let last: { pace: typeof easy; at: number } | null = null;
  let cur = easy.pace, n = 0, fastS = 0;
  const from = Date.now();
  const top = (): Rank[] => [{ name: '민수', n: 2, me: false }, ...(n ? [{ name: guest, n, me: true }] : []), { name: '김대리', n: 1, me: false }].sort((a, b) => b.n - a.n).map((r, i) => ({ at: i + 1, ...r }));
  const send = (m: ToGuest) => { try { server.send(JSON.stringify(m)); } catch { stop(); } };
  const wait = () => (last ? Math.max(0, Math.ceil(60 - (Date.now() - last.at) / 1000)) : 0);
  const live = () => {
    const now = Date.now();
    const gapS = wait();
    const p = last && now - last.at < 30_000 ? last.pace : easy;
    const elapsedS = 600 + (Math.floor(now / 1000) % 1800);
    // 사람처럼 조금씩 따라간다
    cur += Math.sign(p.pace - cur) * Math.min(Math.abs(p.pace - cur), 14);
    const why = gapS ? `방금 누가 바꿨어요. ${gapS}초 뒤에 바꿀 수 있어요.` : null;
    const state: RunnerState = {
      status: 'running', gearName: p.name, emoji: p.emoji, targetPace: p.pace, currentPace: cur + Math.round(Math.sin(now / 4000) * 6),
      distanceM: elapsedS / 0.42, elapsedS, no: Object.fromEntries(PACES.map((x) => [x.move, why])) as RunnerState['no'], gapS,
      line: { who: 'exf', text: LINES[Math.floor((now - from) / 9000) % LINES.length]! },
    };
    if (web && now - from > 150_000) {
      send({ t: 'done', distanceM: state.distanceM, elapsedS, unit: 'km', presses: n + 3, top: top(), mine: { n, fastS } });
      send({ t: 'live', name, state: null, online: false, watching: 0, last: null, blocked: false });
      return stop();
    }
    send({ t: 'live', name, state, online: true, watching: 1, last: last ? { name: guest, move: last.pace.move, me: true } : null, blocked: false, top: top() });
  };
  const timer = setInterval(live, 1000);
  // 열어 둔 채 잊어도 서버가 계속 돌지 않게. 앱은 끊기면 저절로 다시 붙는다
  const limit = setTimeout(() => server.close(1000, 'bye'), 10 * 60_000);
  function stop() { clearInterval(timer); clearTimeout(limit); }
  server.addEventListener('close', stop);
  server.addEventListener('error', stop);
  server.addEventListener('message', (ev) => {
    let msg: GuestMsg;
    try { msg = JSON.parse(String(ev.data)) as GuestMsg; } catch { return; }
    const pace = msg?.t === 'press' ? PACES.find((p) => p.move === msg.move) : undefined;
    if (!pace) return;
    if (wait()) return send({ t: 'say', text: `방금 누가 바꿨어요. ${wait()}초 뒤에 바꿀 수 있어요.` });
    if (web && pace.appOnly) return send({ t: 'say', text: '이건 앱을 깐 사람만 누를 수 있어요.' });
    last = { pace, at: Date.now() };
    n++;
    if (pace.pace <= 300) fastS += 30;
    send({ t: 'event', name: guest, move: pace.move, ok: true, text: `${guest}의 ${pace.pace < easy.pace ? '공격' : '선물'}! ${pace.name}!`, me: true });
    live();
  });
  live();
  return new Response(null, { status: 101, webSocket: client });
}
