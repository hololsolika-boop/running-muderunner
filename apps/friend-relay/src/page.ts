/**
 * 친구용 웹 페이지. 앱 없이 링크만 열면 된다.
 * 외부 파일(폰트·스크립트·이미지)을 하나도 안 불러서 라이선스 걱정이 없고 빨리 뜬다. 글꼴은 기기 기본 글꼴.
 * 사용자 입력(이름·멘트)은 전부 textContent로만 넣는다.
 */
export function friendPage(room: string): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<meta property="og:title" content="친구가 지금 뛰는 중. 멧돼지 풀어줄래?">
<meta property="og:description" content="버튼 하나로 친구의 러닝 페이스를 바꿔요. 미친런닝 친구 조종 모드">
<title>친구 조종 모드 · 미친런닝</title>
<style>
  :root { --bg:#111; --card:#1d1d1f; --ink:#f5f5f5; --mut:#9a9a9f; --acc:#ff5a1f; --ok:#33d17a; }
  * { box-sizing:border-box; }
  html,body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; }
  main { max-width:480px; margin:0 auto; padding:20px 16px calc(28px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; gap:14px; }
  h1 { font-size:26px; margin:4px 0 0; letter-spacing:-0.02em; }
  .mut { color:var(--mut); font-size:14px; }
  .card { background:var(--card); border-radius:20px; padding:16px; }
  .gear { font-size:30px; font-weight:800; letter-spacing:-0.02em; }
  .row { display:flex; gap:10px; }
  .stat { flex:1; }
  .stat b { display:block; font-size:24px; font-variant-numeric:tabular-nums; }
  button { font:inherit; border:0; border-radius:18px; padding:16px; color:var(--ink); background:var(--card); text-align:left; cursor:pointer; width:100%; }
  button:disabled { opacity:.38; cursor:not-allowed; }
  button.big { display:flex; align-items:center; gap:14px; min-height:76px; }
  button.big .e { font-size:36px; }
  button.big b { display:block; font-size:20px; }
  button.attack { background:var(--acc); color:#fff; }
  button.attack .mut { color:#ffe3d6; }
  input { font:inherit; font-size:18px; width:100%; padding:14px; border-radius:14px; border:1px solid #333; background:#000; color:var(--ink); }
  #toast { min-height:24px; font-weight:700; }
  #feed { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:8px; }
  #feed li { background:var(--card); border-radius:14px; padding:10px 12px; font-size:15px; }
  .dot { display:inline-block; width:9px; height:9px; border-radius:9px; background:var(--mut); margin-right:6px; vertical-align:middle; }
  .dot.on { background:var(--ok); }
  [hidden] { display:none !important; }
</style>
</head>
<body>
<main>
  <section id="join">
    <h1>친구가 지금 뛰는 중 🏃</h1>
    <p class="mut">버튼 하나로 친구의 페이스를 바꿀 수 있어요. 멧돼지를 풀면 친구는 바로 전력질주해야 해요. 코치가 네 이름을 불러줘요.</p>
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <label for="name" class="mut">친구한테 불릴 이름 (8글자까지)</label>
      <input id="name" maxlength="8" autocomplete="nickname" placeholder="예: 민수">
      <button id="go" class="attack" style="text-align:center;font-weight:800;font-size:18px">입장하기</button>
    </div>
  </section>

  <section id="live" hidden style="display:flex;flex-direction:column;gap:14px">
    <div>
      <h1 id="title">친구의 러닝</h1>
      <div class="mut"><span id="dot" class="dot"></span><span id="online">연결 중…</span> · 구경꾼 <span id="friends">0</span>명</div>
    </div>
    <div class="card">
      <div class="mut">지금 기어</div>
      <div class="gear" id="gear">-</div>
      <div class="row" style="margin-top:12px">
        <div class="stat"><span class="mut">목표</span><b id="target">-</b></div>
        <div class="stat"><span class="mut">지금</span><b id="pace">-</b></div>
        <div class="stat"><span class="mut">거리</span><b id="dist">-</b></div>
        <div class="stat"><span class="mut">시간</span><b id="time">-</b></div>
      </div>
      <div class="mut" id="bpm" style="margin-top:8px"></div>
    </div>
    <div id="toast" aria-live="polite"></div>
    <button class="big attack" data-move="boar"><span class="e">🐗</span><span><b>멧돼지 풀기</b><span class="mut" data-sub>20초 전력질주</span></span></button>
    <button class="big attack" data-move="police"><span class="e">🚓</span><span><b>경찰 부르기</b><span class="mut" data-sub>40초 빠르게</span></span></button>
    <button class="big" data-move="mercy"><span class="e">🩴</span><span><b>봐주기</b><span class="mut" data-sub>1분 쉬게 해주기</span></span></button>
    <p class="mut">친구가 지쳐 있으면 코치가 알아서 무시해요. 워밍업 중, 빠른 구간 중, 심박이 높을 땐 안 먹혀요. 공격은 러닝당 3번까지.</p>
    <ul id="feed"></ul>
  </section>
  <p class="mut" style="text-align:center">미친런닝</p>
</main>
<script>
(function () {
  var ROOM = ${JSON.stringify(room)};
  var $ = function (id) { return document.getElementById(id); };
  var nameInput = $('name');
  try { nameInput.value = localStorage.getItem('mirun:name') || ''; } catch (e) {}
  var ws = null, state = null, retry = 0, ended = false, name = '';
  var buttons = Array.prototype.slice.call(document.querySelectorAll('button[data-move]'));
  var SUB = { boar: '20초 전력질주', police: '40초 빠르게', mercy: '1분 쉬게 해주기' };

  function pace(s) {
    if (!s || !isFinite(s) || s <= 0) return "-'--\\"";
    s = Math.round(s);
    return Math.floor(s / 60) + "'" + String(s % 60).padStart(2, '0') + '"';
  }
  function dur(s) { s = Math.round(s || 0); var m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }
  function toast(text, ok) { var t = $('toast'); t.textContent = text; t.style.color = ok ? 'var(--ok)' : 'var(--ink)'; }
  function feed(text) {
    var li = document.createElement('li'); li.textContent = text;
    var f = $('feed'); f.insertBefore(li, f.firstChild);
    while (f.children.length > 20) f.removeChild(f.lastChild);
  }
  function online(on) { $('dot').className = on ? 'dot on' : 'dot'; $('online').textContent = ended ? '러닝 끝' : on ? '지금 뛰는 중' : '러너 연결 끊김'; }

  function render() {
    var s = state;
    buttons.forEach(function (b) {
      var move = b.getAttribute('data-move');
      var why = !s || ended ? '기다리는 중' : s.status !== 'running' ? '잠깐 쉬는 중' : move === 'mercy' ? s.mercy : s.attack;
      b.disabled = !!why;
      var left = move === 'mercy' ? (s ? s.mercyLeft : 0) : (s ? s.attacksLeft : 0);
      b.querySelector('[data-sub]').textContent = why ? why : SUB[move] + ' · ' + left + '번 남음';
    });
    if (!s) return;
    $('title').textContent = s.runner + '의 러닝';
    $('gear').textContent = (s.emoji ? s.emoji + ' ' : '') + s.gearName;
    $('target').textContent = pace(s.targetPace);
    $('pace').textContent = pace(s.currentPace);
    $('dist').textContent = (s.distanceM / 1000).toFixed(2);
    $('time').textContent = dur(s.elapsedS);
    $('bpm').textContent = s.bpm ? '이어폰 비트 ' + s.bpm + ' BPM' : '';
  }

  function connect() {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/api/rooms/' + ROOM + '/friend?name=' + encodeURIComponent(name));
    ws.onopen = function () { retry = 0; };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hello') { state = m.state; ended = m.ended; online(m.online); $('friends').textContent = m.friends; }
      else if (m.t === 'state') { state = m.state; ended = false; }
      else if (m.t === 'online') online(m.online);
      else if (m.t === 'friends') $('friends').textContent = m.count;
      else if (m.t === 'result') toast(m.text, m.ok);
      else if (m.t === 'event') feed(m.text);
      else if (m.t === 'end') { ended = true; online(false); toast('친구가 러닝을 끝냈어요. 수고했다고 한마디 해줘요.', true); }
      render();
    };
    ws.onclose = function () {
      online(false);
      if (ended) return;
      retry = Math.min(retry + 1, 6);
      setTimeout(connect, 500 * Math.pow(2, retry));
    };
  }

  $('go').onclick = function () {
    name = nameInput.value.trim().slice(0, 8);
    try { localStorage.setItem('mirun:name', name); } catch (e) {}
    $('join').hidden = true; $('live').hidden = false;
    render();
    connect();
  };
  buttons.forEach(function (b) {
    b.onclick = function () {
      if (!ws || ws.readyState !== 1) return;
      ws.send(JSON.stringify({ t: 'press', move: b.getAttribute('data-move') }));
      b.disabled = true;
      toast('보냈어요…');
    };
  });
})();
</script>
</body>
</html>`;
}
