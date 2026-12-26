/**
 * 방해 링크 화면에서 도는 코드. 앞에 DATA(코드, 링크 값, 러너 이름, 페이스 목록)가 붙는다.
 * 인스타·카톡 안 브라우저에서도 돌게 예전 문법만 쓴다. 이름과 대사는 textContent로만 넣는다.
 */
export const LIVE_SCRIPT = String.raw`
(function () {
  /** GAP = 한 번 바뀌고 모두가 기다리는 시간, HOLD = 바뀐 페이스가 이어지는 시간, NEAR = 이만큼 안이면 따라붙은 것(초/km) */
  var GAP = 60, HOLD = 30, NEAR = 15;
  var $ = function (id) { return document.getElementById(id); };
  var PACE = {}; DATA.paces.forEach(function (p) { PACE[p.move] = p; });
  var tiles = [].slice.call(document.querySelectorAll('[data-move]'));
  var ws = null, live = null, done = null, freeAt = 0, retry = 0, timer = null, note = '', noteUntil = 0, idle = '', open = false;
  /** 지금 지켜보는 명령: 언제 누가 눌렀고, 몇 분에서 시작해 어디까지 갔는지 */
  var hit = null, best = 0, stampTimer = null, said = '';

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch (e) {} return ''; }
  // 한 사람을 한 화면으로 세기 위한 무작위 값. 계정과 상관없다
  var me = store('mirun:guest');
  if (!/^[a-z0-9]{12,40}$/.test(me)) {
    me = [].map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    store('mirun:guest', me);
  }
  var name = store('mirun:name');
  $('name').value = name;

  var k = 1, unit = 'km';
  function pace(s) {
    if (!s || !isFinite(s) || s <= 0 || s > 1800) return "-'--\"";
    s = Math.round(s * k);
    return Math.floor(s / 60) + "'" + ('0' + (s % 60)).slice(-2) + '"';
  }
  /** 받침이 있으면 '이', 없으면 '가' */
  function subject(n) {
    var c = n.charCodeAt(n.length - 1) - 0xac00;
    return n + (c >= 0 && c < 11172 ? (c % 28 ? '이' : '가') : '님이');
  }
  function km(m) { return (m / 1000 / k).toFixed(2); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  /** 큰 숫자 옆에 작은 단위 */
  function big(e, n, u) { e.textContent = n; e.appendChild(el('span', 'unit', u)); }
  function show(id) { ['off', 'live', 'end'].forEach(function (x) { $(x).hidden = x !== id; }); }
  function say(text) { note = text; noteUntil = Date.now() + 4000; tick(); }
  function off(art, title, text) { show('off'); $('offArt').src = '/w/' + art + '.webp'; $('offTitle').textContent = title; $('offText').textContent = text; }

  function ranks(list, rows) {
    list.textContent = '';
    rows.forEach(function (r) {
      var li = el('li');
      li.appendChild(el('span', 'bc', r.at)); li.appendChild(el('span', 'px', r.name));
      if (r.me) li.appendChild(el('i', '', '나'));
      var n = el('span', 'bc'); big(n, r.n, '번'); li.appendChild(n);
      list.appendChild(li);
    });
  }

  function stamp(text, bad) {
    var s = $('stamp');
    s.hidden = true; void s.offsetWidth; // 같은 도장이 또 찍혀도 다시 튀어나오게
    s.textContent = text; s.className = 'px' + (bad ? ' bad' : ''); s.hidden = false;
    clearTimeout(stampTimer); stampTimer = setTimeout(function () { s.hidden = true; }, 6000);
  }

  /** 누른 뒤에 러너가 정말 따라오는지 지켜본다 */
  function follow(s) {
    if (!hit) return;
    var now = s.currentPace, t = Math.round((Date.now() - hit.at) / 1000), goal = PACE[hit.move].pace;
    if (now && !hit.from) hit.from = now;
    if (now && hit.from) {
      hit.up = goal < hit.from;
      if (hit.up ? now < hit.best || !hit.best : now > hit.best) hit.best = now;
      if (hit.me && hit.up && (!best || now < best)) best = now;
      if (!hit.done && t >= 2 && Math.abs(hit.from - goal) > NEAR && (hit.up ? now <= goal + NEAR : now >= goal - NEAR)) {
        hit.done = true;
        stamp(t + (hit.up ? '초 만에 따라붙음' : '초 만에 뻗음'));
      }
    }
    if (t >= HOLD) {
      if (!hit.done && hit.from && s.status === 'running' && Math.abs(hit.from - goal) > NEAR) stamp(hit.up ? '못 따라옴 ㅋㅋ' : '말 안 듣고 계속 뜀', true);
      hit = null;
    }
  }

  function plate(s, on) {
    var gap = s.currentPace && s.targetPace ? s.currentPace - s.targetPace : 0, last = live.last;
    var color = '#fff', text;
    if (!live.online) text = '연결 끊김';
    else if (s.status !== 'running') text = '잠깐 멈췄어요';
    else if (on) { text = last.me ? '내가 시켰다!' : last.name + '의 짓!'; color = PACE[last.move].pace <= 300 ? '#ff5a1f' : '#8fe3ff'; }
    else if (!s.targetPace) text = '마음대로 뛰는 중';
    else if (!s.currentPace) text = '페이스 재는 중';
    else if (Math.abs(gap) > NEAR) { text = Math.round(Math.abs(gap) * k) + '초 ' + (gap > 0 ? '느려요' : '빨라요'); color = '#ff5a1f'; }
    else { text = '딱 좋아요'; color = '#8fe3ff'; }
    $('plate').style.background = color;
    $('plateText').textContent = text; $('plateText').className = text.length > 9 ? 'px long' : 'px';
    $('gear').textContent = s.gearName;
    $('target').textContent = s.targetPace ? '목표 ' + pace(s.targetPace) : '목표 없음';
  }

  function stage(s) {
    var running = live.online && s.status === 'running', p = s.currentPace || s.targetPace || 420, w = $('stage').clientWidth;
    var x = s.targetPace && s.currentPace ? (s.targetPace - s.currentPace) / NEAR * w * .18 : 0, far = w / 2 - 58;
    x = Math.max(-far, Math.min(far, x));
    $('man').style.transform = 'translateX(' + Math.round(x) + 'px)';
    // 도장이 졸라맨 얼굴을 안 가리게 반대쪽에 찍는다
    $('stamp').style.left = x > 0 ? '14px' : 'auto'; $('stamp').style.right = x > 0 ? 'auto' : '14px';
    $('stage').style.setProperty('--d', Math.max(.34, Math.min(1.5, p / 330 * .62)).toFixed(2) + 's');
    [].forEach.call(document.querySelectorAll('#man .run'), function (r) { r.style.animationPlayState = running ? 'running' : 'paused'; });
    var fast = running && s.targetPace > 0 && s.targetPace <= 300;
    $('man').className = fast ? 'fast' : ''; $('wind').className = fast ? 'on' : '';
    $('zone').hidden = $('goal').hidden = !s.targetPace;
  }

  function talk(s) {
    var l = s.line || { who: 'coach', text: live.last ? '지금 페이스 잘 봐 둬요. 바로 바뀌어요.' : '아무거나 눌러 봐요. 진짜로 뛰어요.' };
    var id = l.who + l.text;
    if (id === said) return;
    said = id;
    var ex = l.who !== 'coach';
    $('face').src = '/w/' + l.who + '.webp';
    $('speaker').textContent = l.who === 'exf' ? '전여친' : l.who === 'exm' ? '전남친' : '코치';
    $('line').textContent = l.text;
    var b = $('bubble');
    b.style.setProperty('--b', ex ? '#fd3' : '#fff');
    b.className = 'px' + (l.text.length > 30 ? ' long' : ''); void b.offsetWidth; b.className += ' pop';
  }

  function render() {
    if (!live) return;
    var s = live.state;
    if (!s) { open = false; hit = null; if (done) { if ($('end').hidden) end(); return; } return off('sit', '지금은 안 뛰는 중이에요', '뛰기 시작하면 이 화면이 저절로 바뀌어요.'); }
    if (!open) { open = true; done = null; best = 0; said = ''; show('live'); window.scrollTo(0, 0); }
    unit = s.unit === 'mi' ? 'mi' : 'km'; k = unit === 'mi' ? 1.609344 : 1;
    var held = live.last && s.gapS > GAP - HOLD;
    $('dot').className = live.online ? 'dot on' : 'dot';
    $('online').textContent = (!live.online ? '연결 끊김' : s.status === 'running' ? '지금 뛰는 중' : '잠깐 멈춤') + ', ' + live.watching + '명 보는 중, ' + km(s.distanceM) + unit;
    follow(s); plate(s, held); stage(s); talk(s);
    $('pace').textContent = pace(s.currentPace);

    var all = live.blocked ? '러너가 막았어요. 이번 러닝은 구경만 해요.'
      : !live.online ? '러너 폰 연결이 잠깐 끊겼어요.' : s.status !== 'running' ? '러너가 잠깐 멈췄어요.' : '';
    var reasons = [], can = 0;
    tiles.forEach(function (b) {
      var move = b.getAttribute('data-move'), num = b.querySelector('[data-pace]'), sec = Math.round(PACE[move].pace * k), rest = sec % 60;
      num.firstChild.nodeValue = Math.floor(sec / 60) + "'" + (rest ? ('0' + rest).slice(-2) + '"' : '');
      num.lastChild.textContent = ' /' + unit; num.className = rest ? 'bc mi' : 'bc';
      b.classList.toggle('on', !!held && live.last.move === move);
      if (b.tagName !== 'BUTTON') return;
      var no = all || s.no[move];
      b.disabled = !!no;
      if (!no) can++; else if (reasons.indexOf(no) < 0) reasons.push(no);
    });
    idle = can ? '지금 바꿀 수 있어요' : reasons[0] || '';
    var rows = (live.top || []);
    ranks($('rank'), rows); $('noRank').hidden = rows.length > 0;
    tick();
  }

  function tick() {
    if (!live || !live.state || !open) return;
    var left = live.online && !live.blocked && live.state.status === 'running' ? Math.max(0, freeAt - Date.now()) / 1000 : 0;
    $('fill').style.transform = 'scaleX(' + Math.min(1, left / GAP) + ')';
    var ok = !left && idle === '지금 바꿀 수 있어요';
    $('turn').className = ok && Date.now() >= noteUntil ? 'turn ok' : 'turn';
    $('status').textContent = Date.now() < noteUntil ? note : left > 0 ? Math.ceil(left) + '초 뒤에 또 바꿀 수 있어요' : idle;
    var h = hit && hit.from && hit.best && Math.abs(hit.best - hit.from) > NEAR
      ? (hit.me ? '내가 ' : hit.name + '님이 ') + pace(hit.from) + '에서 ' + pace(hit.best) + '까지 ' + (hit.up ? '끌어올림' : '늦춰 줌') : '';
    $('hint').textContent = h || (left > 0 && live.last ? (live.last.me ? '내가' : live.last.name + '님이') + ' 누름: ' + PACE[live.last.move].name : '뭘 누르든 30초 뒤에 풀려요');
  }
  setInterval(tick, 250);

  function end() {
    var d = done, m = d.mine, stats = $('endStats');
    k = d.unit === 'mi' ? 1.609344 : 1; unit = d.unit === 'mi' ? 'mi' : 'km';
    show('end'); window.scrollTo(0, 0);
    var who = subject(DATA.name);
    if (m.fastS) { $('endTitle').textContent = '너 때문에 ' + who + ' 미친 듯이 뛴 시간'; big($('endBig'), m.fastS, '초'); }
    else if (m.n) { $('endTitle').textContent = '너 덕분에 ' + who + ' 살아난 시간'; big($('endBig'), m.n * HOLD, '초'); }
    else { $('endTitle').textContent = who + ' 오늘 뛴 거리'; big($('endBig'), km(d.distanceM), unit); }
    stats.textContent = '';
    var mins = Math.floor(d.elapsedS / 60) + ':' + ('0' + Math.floor(d.elapsedS % 60)).slice(-2);
    var cells = m.n ? [['내가 누른 횟수', m.n, '번']].concat(best ? [['제일 빨랐을 때', pace(best), '']] : [['뛴 시간', mins, '']], [['뛴 거리', km(d.distanceM), unit]])
      : [['뛴 시간', mins, ''], ['평균', pace(d.distanceM > 50 ? d.elapsedS / d.distanceM * 1000 : 0), ''], ['당한 횟수', d.presses, '번']];
    cells.forEach(function (c) {
      var box = el('div'), n = el('span', 'bc'); box.appendChild(el('small', '', c[0])); big(n, c[1], c[2]); box.appendChild(n); stats.appendChild(box);
    });
    ranks($('endRank'), d.top); $('endRankBox').hidden = !d.top.length;
    $('endTip').textContent = m.n ? '캡처해서 스토리에 올리고 범인인 거 티 내기' : '다음엔 구경만 하지 말고 눌러 봐요';
  }

  function connect() {
    clearTimeout(timer);
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var sock = ws = new WebSocket(proto + '//' + location.host + '/api/live/' + DATA.code + '?t=' + DATA.link + '&v=' + me + '&name=' + encodeURIComponent(name));
    sock.onmessage = function (ev) {
      if (ws !== sock) return;
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'live') { retry = 0; live = m; freeAt = m.state && m.state.gapS ? Date.now() + m.state.gapS * 1000 : 0; render(); }
      else if (m.t === 'event') {
        if (!m.ok) return say(m.text);
        noteUntil = 0;
        hit = { move: m.move, name: m.name, me: !!m.me, at: Date.now(), from: (live && live.state && live.state.currentPace) || 0, best: 0 };
        if (m.me && navigator.vibrate) navigator.vibrate([30, 40, 60]);
      }
      else if (m.t === 'done') done = m;
      else if (m.t === 'say') say(m.text);
    };
    sock.onclose = function (ev) {
      if (ws !== sock) return;
      ws = null;
      if (ev.code === 4000) { live = null; open = false; return off('look', '다른 창에서 열려 있어요', '여기서 하려면 새로고침하세요.'); }
      if (ev.code === 4004) { live = null; open = false; return off('look', '링크가 바뀌었어요', '새 링크를 받아야 들어올 수 있어요.'); }
      retry = Math.min(retry + 1, 6);
      // 결과를 보고 있으면 뒤에서 조용히 다시 붙는다
      if (retry > 2 && !(done && !open)) { live = null; open = false; off('look', '지금 들어갈 수 없어요', '사람이 꽉 찼거나 인터넷이 불안해요. 계속 다시 시도하고 있어요.'); }
      timer = setTimeout(connect, 500 * Math.pow(2, retry) * (0.7 + Math.random() * 0.6));
    };
  }
  // 다른 앱에 갔다 오면 연결이 끊겨 있을 때가 많다
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !ws && live) { retry = 0; connect(); } });

  $('name').onchange = function () {
    name = this.value.trim(); store('mirun:name', name);
    var old = ws; ws = null; if (old) old.close(); connect(); // 새 이름으로 다시 들어간다
  };
  tiles.forEach(function (b) {
    if (b.tagName !== 'BUTTON') return;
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
`;
