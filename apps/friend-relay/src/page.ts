import { PACES } from './paces';
import { CONTACT_EMAIL, STORE } from './store';

/**
 * 페이스 바꾸기 페이지. 인스타 프로필·스토리·카톡 링크로 들어온다. 앱도 로그인도 없이 첫 화면에서 바로 누른다.
 * 외부 파일(폰트·스크립트·이미지)을 하나도 안 부르고, 서버에서 온 글은 textContent로만, 이름은 escape해서 넣는다.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** link = 방해 링크 끝에 붙는 값 (빈 글자일 수 있다) */
export function livePage(code: string, link: string, name: string | null): string {
  const who = esc(name ?? '');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<meta name="robots" content="noindex">
<meta property="og:title" content="${name === null ? '미친런닝' : `${who}의 페이스, 네가 바꿔 봐`}">
<meta property="og:description" content="버튼 하나로 지금 뛰는 사람을 전력질주시킬 수 있어요. 앱 없이 바로.">
<title>페이스 바꾸기 · 미친런닝</title>
<style>
  :root { --bg:#111; --card:#1d1d1f; --line:#333336; --ink:#f5f5f5; --mut:#a3a3a8; --acc:#ff5a1f; --ok:#33d17a; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:480px; margin:0 auto; padding:18px 16px calc(28px + env(safe-area-inset-bottom)); }
  section { display:flex; flex-direction:column; gap:12px; }
  h1 { font-size:26px; line-height:1.25; margin:0; letter-spacing:-0.02em; overflow-wrap:anywhere; }
  .mut { color:var(--mut); font-size:14px; margin:0; }
  .card { background:var(--card); border-radius:20px; padding:16px; }
  .row { display:flex; gap:10px; align-items:flex-end; }
  .stat { flex:1; }
  .stat b { display:block; font-size:clamp(17px, 5vw, 22px); font-variant-numeric:tabular-nums; }
  .stat.now { flex:1.7; }
  .stat.now b { font-size:clamp(34px, 10.5vw, 44px); line-height:1.1; letter-spacing:-0.03em; }
  .gear { font-size:17px; font-weight:700; margin-bottom:10px; }
  #status { font-weight:700; font-size:17px; min-height:24px; font-variant-numeric:tabular-nums; }
  .turn { position:relative; overflow:hidden; display:flex; flex-direction:column; gap:10px; padding-bottom:18px; }
  .bar { position:absolute; left:0; right:0; bottom:0; height:6px; background:var(--line); }
  .bar i { display:block; height:100%; background:var(--acc); transform-origin:left; transform:scaleX(0); }
  .grid { display:grid; gap:10px; grid-template-columns:1fr 1fr; }
  button { font:inherit; border:0; border-radius:20px; padding:14px 8px; color:var(--ink); background:var(--card); text-align:center; cursor:pointer; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }
  button > *, .lock > * { display:block; }
  .grid button, .lock { display:flex; flex-direction:column; align-items:center; }
  .lock { border-radius:20px; padding:12px 6px; color:var(--ink); text-align:center; text-decoration:none; border:2px dashed var(--acc); }
  button:active { background:var(--acc); }
  .grid .e { font-size:34px; line-height:1.2; }
  .grid b { font-size:20px; }
  .grid i { color:var(--acc); font-size:14px; font-style:normal; font-weight:700; margin:2px 0 4px; }
  .grid small { color:var(--mut); font-size:13px; line-height:1.35; text-wrap:balance; }
  button:active i, button:active small { color:var(--bg); }
  button:disabled { opacity:.38; cursor:not-allowed; background:var(--card); }
  button:focus-visible, input:focus-visible, a:focus-visible { outline:3px solid var(--ink); outline-offset:2px; }
  label { display:flex; align-items:center; gap:12px; font-size:17px; font-weight:700; }
  input { font:inherit; font-size:19px; font-weight:700; flex:1; min-width:0; padding:12px 14px; border-radius:14px; border:2px solid #77777d; background:#000; color:var(--ink); }
  input::placeholder { color:var(--mut); font-weight:400; }
  #feed { list-style:none; padding:0; margin:12px 0 0; display:flex; flex-direction:column; gap:8px; }
  #feed li { background:var(--card); border-radius:14px; padding:10px 12px; font-size:15px; }
  .dot { display:inline-block; width:9px; height:9px; border-radius:9px; background:var(--mut); margin-right:6px; vertical-align:middle; }
  .dot.on { background:var(--ok); }
  #off { min-height:64vh; justify-content:center; text-align:center; }
  #off .e { font-size:64px; }
  .get { display:block; margin-top:20px; padding:16px; border-radius:20px; background:var(--acc); color:#111; text-align:center; text-decoration:none; }
  .get b { display:block; font-size:20px; }
  .get small { font-size:14px; }
  footer { margin-top:24px; text-align:center; color:var(--mut); font-size:14px; }
  footer a { color:var(--ink); }
  footer b { color:var(--ink); letter-spacing:.06em; user-select:all; -webkit-user-select:all; }
  [hidden] { display:none !important; }
</style>
</head>
<body>
<main>
${name === null ? `  <section id="off"><h1>없는 링크예요</h1><p class="mut">링크를 새로 만들었을 수 있어요. 다시 받아 주세요.</p></section>
` : `  <section id="off">
    <div class="e" id="offEmoji">👟</div>
    <h1 id="offTitle">연결 중…</h1>
    <p class="mut" id="offText"></p>
  </section>

  <section id="live" hidden>
    <div>
      <h1>${who}의 페이스, 네가 바꿔 봐</h1>
      <p class="mut" style="margin-top:4px"><span id="dot" class="dot"></span><span id="online"></span> · <span id="watching">0</span>명 보는 중</p>
    </div>
    <div class="card">
      <div class="gear" id="gear"></div>
      <div class="row">
        <div class="stat now"><span class="mut">지금 페이스</span><b id="pace">-</b></div>
        <div class="stat"><span class="mut">목표</span><b id="target">-</b></div>
        <div class="stat"><span class="mut">거리</span><b id="dist">-</b></div>
      </div>
    </div>
    <div class="card turn">
      <div id="status" aria-live="polite"></div>
      <label>내 이름<input id="name" maxlength="8" autocomplete="nickname" placeholder="안 쓰면 익명"></label>
      <p class="mut">버튼을 누르면 코치가 이 이름을 불러요. 보고만 있어도 러너에게 이 이름이 보여요.</p>
      <div class="bar" id="bar"><i id="fill"></i></div>
    </div>
    <p class="mut">숫자가 작을수록 빨라요. 뭘 누르든 30초 뒤에 풀려요.</p>
    <div class="grid">
${PACES.map((p) => {
    const body = `<span class="e">${p.emoji}</span><b>${p.name}</b><i data-pace="${p.pace}">${p.pace / 60}분 페이스</i>`;
    return p.appOnly
      ? `      <a class="lock" href="/get" target="_blank" rel="noopener">${body}<small>${p.about}</small><small>🔒 앱 깐 사람 전용</small></a>`
      : `      <button data-move="${p.move}">${body}<small>${p.about}</small></button>`;
  }).join('\n')}
    </div>
    <p class="mut" id="why"></p>
    <p class="mut">한 번 바뀌면 1분 동안은 아무도 못 바꿔요.</p>
  </section>
  <a class="get" href="/get" target="_blank" rel="noopener"><b>나도 당해 보기</b><small>미친런닝 앱 받기</small></a>
  <ul id="feed"></ul>
  <footer>미친런닝 앱이 있으면 <a href="mirun://control/${code}${link ? `?t=${link}` : ''}">앱에서 열기</a> · <a href="mirun://add/${code}">친구 추가</a><br>코드 <b>${code}</b>${CONTACT_EMAIL ? `<br>신고·문의 <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a>` : ''}</footer>
<script>
(function () {
  var CODE = '${code}', LINK = '${link}', GAP = 60;
  var $ = function (id) { return document.getElementById(id); };
  var DID = ${JSON.stringify(Object.fromEntries(PACES.map((p) => [p.move, `${p.emoji} ${p.name}`])))};
  var buttons = Array.prototype.slice.call(document.querySelectorAll('button[data-move]'));
  var ws = null, live = null, freeAt = 0, retry = 0, timer = null, note = '', noteUntil = 0, idle = '';

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) {} return ''; }
  // 한 사람을 한 화면으로 세기 위한 무작위 값. 계정과 상관없다
  var me = store('mirun:guest');
  if (!/^[a-z0-9]{12,40}$/.test(me)) {
    me = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    store('mirun:guest', me);
  }
  var name = store('mirun:name');
  $('name').value = name;

  function pace(s, k) {
    if (!s || !isFinite(s) || s <= 0 || s > 1800) return "-'--\\"";
    s = Math.round(s * (k || 1));
    return Math.floor(s / 60) + "'" + ('0' + (s % 60)).slice(-2) + '"';
  }
  function say(text) { note = text; noteUntil = Date.now() + 4000; tick(); }
  function off(emoji, title, text) {
    $('off').hidden = false; $('live').hidden = true;
    $('offEmoji').textContent = emoji; $('offTitle').textContent = title; $('offText').textContent = text;
  }

  function render() {
    if (!live) return;
    var s = live.state;
    if (!s) return off('👟', '지금은 안 뛰는 중이에요', '뛰기 시작하면 이 화면이 저절로 바뀌어요.');
    $('off').hidden = true; $('live').hidden = false;
    $('dot').className = live.online ? 'dot on' : 'dot';
    $('online').textContent = !live.online ? '연결 끊김' : (s.area ? s.area + '에서 ' : s.status === 'running' ? '지금 ' : '') + (s.status === 'running' ? '뛰는 중' : '잠깐 멈춤');
    $('watching').textContent = live.watching;
    $('gear').textContent = (s.emoji ? s.emoji + ' ' : '') + s.gearName;
    var mi = s.unit === 'mi', k = mi ? 1.609344 : 1;
    $('pace').textContent = pace(s.currentPace, k);
    $('target').textContent = pace(s.targetPace, k);
    $('dist').textContent = (s.distanceM / 1000 / k).toFixed(2) + (mi ? 'mi' : 'km');
    document.querySelectorAll('[data-pace]').forEach(function (i) { var p = +i.getAttribute('data-pace'); i.textContent = mi ? '마일당 ' + pace(p, k) : p / 60 + '분 페이스'; });
    var all = live.blocked ? '러너가 막았어요. 이번 러닝은 구경만 해요.'
      : !live.online ? '러너 폰 연결이 잠깐 끊겼어요.' : s.status !== 'running' ? '러너가 잠깐 멈췄어요.' : '';
    var reasons = [], open = 0;
    buttons.forEach(function (b) {
      var no = all || s.no[b.getAttribute('data-move')];
      b.disabled = !!no;
      if (!no) open++; else if (reasons.indexOf(no) < 0) reasons.push(no);
    });
    // 제한시간은 위에서 세어 주므로 아래에는 다른 이유만
    idle = open ? '지금 바꿀 수 있어요' : reasons[0];
    $('why').textContent = open && reasons.length ? reasons[0] : '';
    tick();
  }

  function tick() {
    if (!live || !live.state || $('live').hidden) return;
    var left = live.online && !live.blocked && live.state.status === 'running' ? Math.max(0, freeAt - Date.now()) / 1000 : 0;
    $('bar').style.visibility = left > 0 ? 'visible' : 'hidden';
    $('fill').style.transform = 'scaleX(' + Math.min(1, left / GAP) + ')';
    var by = live.last ? (live.last.me ? '내가' : live.last.name + '님이') + ' ' + DID[live.last.move] + '!' : '방금 누가 바꿨어요.';
    $('status').textContent = Date.now() < noteUntil ? note : left > 0 ? by + ' ' + Math.ceil(left) + '초 뒤에 바꿀 수 있어요' : idle;
  }
  setInterval(tick, 250);

  function feed(text) {
    var li = document.createElement('li'); li.textContent = text;
    var f = $('feed'); f.insertBefore(li, f.firstChild);
    while (f.children.length > 10) f.removeChild(f.lastChild);
  }

  function connect() {
    clearTimeout(timer);
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var sock = ws = new WebSocket(proto + '//' + location.host + '/api/live/' + CODE + '?t=' + LINK + '&v=' + me + '&name=' + encodeURIComponent(name));
    sock.onmessage = function (ev) {
      if (ws !== sock) return;
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'live') { retry = 0; live = m; freeAt = m.state && m.state.gapS ? Date.now() + m.state.gapS * 1000 : 0; render(); }
      else if (m.t === 'event') { if (m.ok) { noteUntil = 0; feed(m.text); } else say(m.text); }
      else if (m.t === 'say') say(m.text);
    };
    sock.onclose = function (ev) {
      if (ws !== sock) return;
      ws = null;
      if (ev.code === 4000) { live = null; return off('🪟', '다른 창에서 열려 있어요', '여기서 하려면 새로고침하세요.'); }
      if (ev.code === 4004) { live = null; return off('🔗', '링크가 바뀌었어요', '새 링크를 받아야 들어올 수 있어요.'); }
      retry = Math.min(retry + 1, 6);
      if (retry > 2) { live = null; off('📡', '지금 들어갈 수 없어요', '사람이 꽉 찼거나 인터넷이 불안해요. 계속 다시 시도하고 있어요.'); }
      timer = setTimeout(connect, 500 * Math.pow(2, retry) * (0.7 + Math.random() * 0.6));
    };
  }
  // 다른 앱에 갔다 오면 연결이 끊겨 있을 때가 많다
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !ws && live) { retry = 0; connect(); } });

  $('name').onchange = function () {
    name = this.value.trim(); store('mirun:name', name);
    var old = ws; ws = null; if (old) old.close(); connect(); // 새 이름으로 다시 들어간다
  };
  buttons.forEach(function (b) {
    b.onclick = function () {
      if (!ws || ws.readyState > 1) return;
      var sock = ws, go = function () { sock.send(JSON.stringify({ t: 'press', move: b.getAttribute('data-move') })); };
      // 이름을 쓰다가 바로 누르면 새 이름으로 다시 붙는 중이다
      if (sock.readyState === 0) sock.addEventListener('open', go); else go();
      say('보냈어요…');
      if (navigator.vibrate) navigator.vibrate(20);
    };
  });
  connect();
})();
</script>
`}</main>
</body>
</html>`;
}

/**
 * 친구 링크와 QR로 들어오는 페이지. 폰 기본 카메라로 찍어도 여기로 온다.
 * 앱을 여는 주소(mirun://)는 설치된 앱에서만 되고 Expo Go에서는 안 열려서, 링크 복사도 같이 둔다.
 */
export function addPage(code: string, invite: string, name: string | null, live: string | null): string {
  const who = esc(name ?? '');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<meta name="robots" content="noindex">
<meta property="og:title" content="${name === null ? '미친런닝' : `${who} · 미친런닝 친구 하기`}">
<meta property="og:description" content="링크를 열면 수락 없이 바로 친구가 돼요.">
<title>친구 하기 · 미친런닝</title>
<style>
  * { box-sizing:border-box; }
  body { margin:0; background:#111; color:#f5f5f5; font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:420px; min-height:100vh; min-height:100dvh; margin:0 auto; padding:24px 20px calc(24px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; justify-content:center; gap:12px; }
  h1 { font-size:30px; line-height:1.25; margin:0 0 4px; letter-spacing:-0.02em; overflow-wrap:anywhere; }
  p { color:#a3a3a8; font-size:15px; line-height:1.5; margin:0; }
  a.btn, button { display:block; width:100%; font:inherit; font-size:17px; font-weight:700; text-align:center; text-decoration:none; border:0; border-radius:16px; padding:17px; color:#f5f5f5; background:#1d1d1f; cursor:pointer; }
  a.go { background:#ff5a1f; color:#111; font-size:19px; }
  a:focus-visible, button:focus-visible { outline:3px solid #f5f5f5; outline-offset:2px; }
  .live { margin-top:20px; text-align:center; line-height:2.2; }
  .live a { color:#f5f5f5; }
</style>
</head>
<body>
<main>
${name === null ? `  <h1>없는 링크예요</h1><p>링크를 새로 만들었을 수 있어요. 다시 받아 주세요.</p>
` : `  <h1>${who}님과<br>친구 할까요?</h1>
  <p>친구가 되면 서로 뛰는 걸 앱에서 바로 볼 수 있어요.</p>
  <a class="btn go" href="mirun://add/${code}?t=${invite}">앱에서 친구 하기</a>
  <button id="copy">링크 복사</button>
  <p id="said" aria-live="polite">앱이 안 열리면 링크를 복사한 뒤, 앱 친구 탭에서 ‘링크 붙여넣기’를 누르세요.</p>
  <p class="live">${live === null ? '' : `앱이 없으면 <a href="/live/${code}${live && `/${live}`}">${who}님 페이스 바꾸러 가기</a><br>`}<a href="/get">미친런닝 앱 받기</a></p>
<script>
document.getElementById('copy').onclick = function () {
  var url = location.origin + '/add/${code}/${invite}', said = document.getElementById('said');
  var ok = function () { said.textContent = '복사했어요. 앱 친구 탭에서 ‘링크 붙여넣기’를 누르세요.'; };
  // 인스타·카톡 안 브라우저는 복사를 막기도 한다. 그럴 땐 길게 눌러 복사하게 주소를 보여 준다
  var no = function () { said.textContent = '길게 눌러 복사하세요: ' + url; };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, no); else no();
};
</script>
`}</main>
</body>
</html>`;
}

/** 앱 받기. 스토어 주소가 있으면 고르게 하고, 아직 없으면 곧 나온다고 알린다 */
export function getPage(store = STORE): string {
  const links = [store.ios && `<a href="${esc(store.ios)}">아이폰</a>`, store.android && `<a href="${esc(store.android)}">안드로이드</a>`].filter(Boolean).join('\n  ');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<title>앱 받기 · 미친런닝</title>
<style>
  * { box-sizing:border-box; }
  body { margin:0; background:#111; color:#f5f5f5; font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:420px; min-height:100vh; min-height:100dvh; margin:0 auto; padding:24px 20px; display:flex; flex-direction:column; justify-content:center; gap:12px; text-align:center; }
  h1 { font-size:30px; line-height:1.25; margin:0; letter-spacing:-0.02em; }
  p { color:#a3a3a8; font-size:16px; line-height:1.5; margin:0; }
  a { display:block; background:#ff5a1f; color:#111; font-size:19px; font-weight:700; text-decoration:none; border-radius:16px; padding:17px; }
  a:focus-visible { outline:3px solid #f5f5f5; outline-offset:2px; }
</style>
</head>
<body>
<main>
  ${links ? `<h1>이제 네 차례야</h1>
  <p>뛰는 동안 친구들이 네 페이스를 바꿀 수 있어요.</p>
  ${links}` : `<h1>곧 나와요</h1>
  <p>미친런닝은 아직 출시 준비 중이에요. 나오면 이 링크에서 바로 받을 수 있어요.</p>`}
</main>
</body>
</html>`;
}
