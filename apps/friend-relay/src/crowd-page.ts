/**
 * 구경꾼용 웹 페이지. 인스타 프로필·스토리 링크로 들어온다.
 * 인스타 앱 안 브라우저에서 바로 눌러야 하므로 이름도 로그인도 없이 첫 화면이 투표다.
 * 외부 파일을 안 부르고, 서버에서 온 글은 전부 textContent로만 넣는 것은 친구 페이지(page.ts)와 같다.
 */
export function crowdPage(room: string): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<meta name="robots" content="noindex">
<meta property="og:title" content="내 러닝 페이스, 네가 정해">
<meta property="og:description" content="버튼 하나로 지금 뛰는 사람을 더 빠르게, 더 느리게. 미친런닝">
<title>페이스 조종하기 · 미친런닝</title>
<style>
  :root { --bg:#111; --card:#1d1d1f; --line:#333336; --ink:#f5f5f5; --mut:#a3a3a8; --acc:#ff5a1f; --ok:#33d17a; }
  * { box-sizing:border-box; }
  html,body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:480px; margin:0 auto; padding:18px 16px calc(28px + env(safe-area-inset-bottom)); }
  section { display:flex; flex-direction:column; gap:12px; }
  h1 { font-size:26px; line-height:1.25; margin:0; letter-spacing:-0.02em; overflow-wrap:anywhere; }
  .mut { color:var(--mut); font-size:14px; margin:0; }
  .card { background:var(--card); border-radius:20px; padding:16px; }
  .row { display:flex; gap:10px; align-items:flex-end; }
  .stat { flex:1; }
  .stat b { display:block; font-size:22px; font-variant-numeric:tabular-nums; }
  .stat.now b { font-size:44px; line-height:1.1; letter-spacing:-0.03em; }
  .stat.now { flex:1.7; }
  .gear { font-size:17px; font-weight:700; margin-bottom:10px; }
  #vote { min-height:44px; }
  #voteText { font-weight:700; font-size:16px; }
  .bar { height:6px; border-radius:6px; background:var(--line); overflow:hidden; margin-top:8px; }
  .bar i { display:block; height:100%; width:100%; background:var(--acc); transform-origin:left; transform:scaleX(0); }
  .grid { display:grid; gap:10px; grid-template-columns:1fr 1fr; }
  .grid.three { grid-template-columns:1fr 1fr 1fr; }
  button { font:inherit; position:relative; overflow:hidden; border:2px solid transparent; border-radius:20px; padding:14px 10px; color:var(--ink); background:var(--card); text-align:center; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }
  button > * { position:relative; display:block; }
  button .fill { position:absolute; inset:auto 0 0 0; height:100%; background:rgba(255,90,31,.38); transform-origin:bottom; transform:scaleY(0); transition:transform .3s; }
  button .e { font-size:28px; }
  button b { font-size:16px; }
  button small { color:var(--mut); font-size:13px; min-height:17px; font-variant-numeric:tabular-nums; }
  .grid.two button { min-height:132px; }
  .grid.two .e { font-size:42px; }
  .grid.two b { font-size:22px; }
  button.mine { border-color:var(--acc); }
  button:disabled { cursor:not-allowed; }
  button:disabled .e, button:disabled b { opacity:.35; }
  button:focus-visible { outline:3px solid var(--ink); outline-offset:2px; }
  #feed { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:8px; }
  #feed li { background:var(--card); border-radius:14px; padding:10px 12px; font-size:15px; }
  #feed li span { display:block; color:var(--mut); font-size:13px; }
  .dot { display:inline-block; width:9px; height:9px; border-radius:9px; background:var(--mut); margin-right:6px; vertical-align:middle; }
  .dot.on { background:var(--ok); }
  #off { min-height:70vh; justify-content:center; text-align:center; }
  #off .e { font-size:64px; }
  [hidden] { display:none !important; }
  @media (prefers-reduced-motion:reduce) { button .fill { transition:none; } }
</style>
</head>
<body>
<main>
  <section id="off">
    <div class="e" id="offEmoji">👟</div>
    <h1 id="offTitle">연결 중…</h1>
    <p class="mut" id="offText"></p>
  </section>

  <section id="live" hidden>
    <div>
      <h1 id="title"></h1>
      <p class="mut" style="margin-top:4px"><span id="dot" class="dot"></span><span id="online"></span> · 구경꾼 <span id="watching">0</span>명</p>
    </div>
    <div class="card">
      <div class="gear" id="gear"></div>
      <div class="row">
        <div class="stat now"><span class="mut">지금 페이스</span><b id="pace">-</b></div>
        <div class="stat"><span class="mut">목표</span><b id="target">-</b></div>
        <div class="stat"><span class="mut">거리</span><b id="dist">-</b></div>
      </div>
    </div>
    <div id="vote"><div id="voteText" aria-live="polite"></div><div class="bar" id="bar"><i id="barFill"></i></div></div>
    <div class="grid two">
      <button data-move="slower"><i class="fill"></i><span class="e">🐢</span><b>느리게</b><small></small></button>
      <button data-move="faster"><i class="fill"></i><span class="e">⚡</span><b>빠르게</b><small></small></button>
    </div>
    <div class="grid three">
      <button data-move="boar"><i class="fill"></i><span class="e">🐗</span><b>멧돼지</b><small></small></button>
      <button data-move="police"><i class="fill"></i><span class="e">🚓</span><b>경찰</b><small></small></button>
      <button data-move="mercy"><i class="fill"></i><span class="e">🩴</span><b>봐주기</b><small></small></button>
    </div>
    <p class="mut" id="why"></p>
    <ul id="feed"></ul>
    <p class="mut">20초 동안 제일 많이 나온 쪽이 이겨요. 결과는 러너 이어폰으로 바로 나가요. 러너가 지쳐 있으면 코치가 막아요.</p>
  </section>
</main>
<script>
(function () {
  var ROOM = ${JSON.stringify(room)};
  var VOTE_MS = 20000;
  var $ = function (id) { return document.getElementById(id); };
  var NAME = { faster: '⚡ 빠르게', slower: '🐢 느리게', boar: '🐗 멧돼지', police: '🚓 경찰', mercy: '🩴 봐주기' };
  var SUB = { faster: '약 10초 빠르게', slower: '약 10초 느리게', boar: '20초 전력질주', police: '40초 빠르게', mercy: '1분 휴식' };
  var buttons = Array.prototype.slice.call(document.querySelectorAll('button[data-move]'));
  var ws = null, live = null, endsAt = 0, retry = 0, timer = null, note = '', noteUntil = 0;

  // 한 사람 한 표를 위한 무작위 값. 이름이나 계정과 상관없다
  var me = '';
  try { me = localStorage.getItem('mirun:voter') || ''; } catch (e) {}
  if (!/^[a-z0-9]{12,40}$/.test(me)) {
    me = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    try { localStorage.setItem('mirun:voter', me); } catch (e) {}
  }

  function pace(s) {
    if (!s || !isFinite(s) || s <= 0 || s > 1800) return "-'--\\"";
    s = Math.round(s);
    return Math.floor(s / 60) + "'" + ('0' + (s % 60)).slice(-2) + '"';
  }
  function say(text) { note = text; noteUntil = Date.now() + 5000; }
  function why(move) {
    var s = live && live.state;
    if (!s) return '기다리는 중';
    if (!live.online) return '러너 폰 연결이 잠깐 끊겼어요. 다시 붙으면 누를 수 있어요.';
    if (s.status !== 'running') return '러너가 잠깐 멈췄어요. 다시 뛰면 누를 수 있어요.';
    if (move === 'faster' || move === 'slower') return s[move] === undefined ? '러너 앱이 예전 버전이에요.' : s[move];
    return move === 'mercy' ? s.mercy : s.attack;
  }

  function off(emoji, title, text) {
    $('off').hidden = false; $('live').hidden = true;
    $('offEmoji').textContent = emoji; $('offTitle').textContent = title; $('offText').textContent = text;
  }

  function render() {
    if (!live) return;
    if (live.ended || !live.state) {
      off(live.ended ? '🏁' : '👟', live.ended ? '러닝이 끝났어요' : '지금은 안 뛰는 중이에요', '다시 뛰기 시작하면 이 화면이 저절로 바뀌어요.');
      return;
    }
    $('off').hidden = true; $('live').hidden = false;
    var s = live.state, counts = (live.round && live.round.counts) || {}, total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    $('title').textContent = s.runner + '의 페이스, 네가 정해';
    $('dot').className = live.online ? 'dot on' : 'dot';
    $('online').textContent = !live.online ? '연결 끊김' : s.status === 'running' ? '지금 뛰는 중' : '잠깐 멈춤';
    $('watching').textContent = live.watching;
    $('gear').textContent = (s.emoji ? s.emoji + ' ' : '') + s.gearName;
    $('pace').textContent = pace(s.currentPace);
    $('target').textContent = pace(s.targetPace);
    $('dist').textContent = (s.distanceM / 1000).toFixed(2) + 'km';
    var reasons = [], open = 0;
    buttons.forEach(function (b) {
      var move = b.getAttribute('data-move'), no = why(move), n = counts[move] || 0;
      b.disabled = !!no;
      if (no) { if (reasons.indexOf(no) < 0) reasons.push(no); } else open++;
      b.classList.toggle('mine', live.mine === move);
      b.setAttribute('aria-pressed', live.mine === move ? 'true' : 'false');
      b.querySelector('small').textContent = live.round ? n + '표' : no ? '지금은 안 돼요' : SUB[move];
      b.querySelector('.fill').style.transform = 'scaleY(' + (total ? n / total : 0) + ')';
    });
    // 다 막혔으면 이유를 투표 자리에, 일부만 막혔으면 아래에
    $('why').textContent = open && reasons.length ? reasons[0] : '';
    render.closed = open ? '' : reasons[0] || '';
    tick();
  }

  function tick() {
    if (!live || $('live').hidden) return;
    var left = live.round ? Math.max(0, endsAt - Date.now()) : 0;
    $('bar').style.visibility = live.round ? 'visible' : 'hidden';
    $('barFill').style.transform = 'scaleX(' + left / VOTE_MS + ')';
    $('voteText').textContent = Date.now() < noteUntil ? note
      : live.round ? (left > 0 ? '투표 중 · ' + Math.ceil(left / 1000) + '초 남음' : '표 세는 중…')
      : render.closed || '누르면 20초 투표가 시작돼요';
  }
  setInterval(tick, 250);

  function feed(m) {
    var li = document.createElement('li'), small = document.createElement('span');
    li.textContent = m.ok ? m.text : '코치가 막았어요. ' + m.text;
    small.textContent = NAME[m.move] + ' ' + m.votes + '표 / 전체 ' + m.total + '표';
    li.appendChild(small);
    var f = $('feed'); f.insertBefore(li, f.firstChild);
    while (f.children.length > 10) f.removeChild(f.lastChild);
  }

  function connect() {
    clearTimeout(timer);
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var sock = ws = new WebSocket(proto + '//' + location.host + '/api/rooms/' + ROOM + '/crowd?v=' + me);
    sock.onmessage = function (ev) {
      if (ws !== sock) return;
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'live') { retry = 0; live = m; endsAt = m.round ? Date.now() + m.round.leftMs : 0; }
      else if (m.t === 'decided') { feed(m); say(m.ok ? NAME[m.move] + ' 당첨! 러너한테 전달됐어요.' : '코치가 막았어요.'); }
      else if (m.t === 'no') say(m.text);
      render();
    };
    sock.onclose = function () {
      if (ws !== sock) return;
      ws = null;
      retry = Math.min(retry + 1, 6);
      if (retry > 2) { live = null; off('📡', '지금 들어갈 수 없어요', '링크가 바뀌었거나, 사람이 꽉 찼거나, 인터넷이 불안해요. 계속 다시 시도하고 있어요.'); }
      timer = setTimeout(connect, 500 * Math.pow(2, retry) * (0.7 + Math.random() * 0.6));
    };
  }
  // 다른 앱에 갔다 오면 연결이 끊겨 있을 때가 많다
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !ws) { retry = 0; connect(); } });

  buttons.forEach(function (b) {
    b.onclick = function () {
      if (!ws || ws.readyState !== 1) return;
      ws.send(JSON.stringify({ t: 'vote', move: b.getAttribute('data-move') }));
      if (navigator.vibrate) navigator.vibrate(20);
    };
  });
  connect();
})();
</script>
</body>
</html>`;
}
