/**
 * 신고. 앱에서 보낸 신고를 모아 두고, 운영자만 /reports에서 본다 (App Store 1.2: 신고를 받고, 심한 사람은 서비스에서 내보내기).
 * 열쇠는 서버 비밀 값 REPORT_KEY. 안 넣었으면 신고는 쌓이지만 아무도 못 연다.
 */
export const REASONS = { name: '욕이나 혐오하는 이름', threat: '협박이나 스토킹', other: '그 밖의 문제' } as const;
export type Reason = keyof typeof REASONS;

export interface Report {
  id: string;
  at: number;
  reason: Reason;
  /** app-코드 = 앱 이용자, web-무작위 값 = 웹으로 들어온 사람 */
  target: string;
  /** 신고할 때 보이던 이름 */
  name: string;
  /** 신고한 사람의 코드 */
  by: string;
}

export const REPORT_RULES = {
  max: 1000,
  /** 이만큼 지나면 저절로 지운다 */
  keepMs: 365 * 86_400_000,
  /** 한 사람이 하루에 보낼 수 있는 수 */
  perDay: 20,
  /** 이보다 짧은 열쇠는 맞춰 볼 수 있어서 안 받는다 */
  minKey: 16,
} as const;

/** 운영자 화면. 폰에서 연다. 열쇠는 이 화면에만 있고 저장하지 않는다. 이름은 textContent로만 넣는다 */
export function reportsPage(): string {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>신고 보기 · 미친런닝</title>
<style>
  * { box-sizing:border-box; }
  body { margin:0; background:#111; color:#f5f5f5; font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:480px; margin:0 auto; padding:24px 16px; display:flex; flex-direction:column; gap:14px; }
  h1 { font-size:26px; margin:0; }
  p { margin:0; color:#a3a3a8; font-size:14px; }
  form { display:flex; gap:8px; }
  input { flex:1; min-width:0; font:inherit; padding:12px 14px; border-radius:14px; border:2px solid #77777d; background:#000; color:#f5f5f5; }
  button { font:inherit; font-weight:700; border:0; border-radius:14px; padding:12px 16px; min-height:48px; background:#ff5a1f; color:#111; }
  li button { background:#333336; color:#f5f5f5; }
  ul { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:10px; }
  li { background:#1d1d1f; border-radius:18px; padding:16px; display:flex; flex-direction:column; gap:8px; }
  li b { font-size:20px; overflow-wrap:anywhere; }
  li div { display:flex; gap:8px; flex-wrap:wrap; }
</style>
</head>
<body>
<main>
<h1>신고 보기</h1>
<form id="f"><input id="k" type="password" autocomplete="current-password" aria-label="열쇠" placeholder="REPORT_KEY"><button>열기</button></form>
<p id="s" role="status"></p>
<ul id="l"></ul>
<script>
(function () {
  var REASON = ${JSON.stringify(REASONS)}, $ = function (id) { return document.getElementById(id); };
  function call(method, path) {
    return fetch('/api/reports' + path, { method: method, headers: { authorization: 'Bearer ' + $('k').value.trim() } })
      .then(function (r) { if (!r.ok) throw new Error(r.status === 401 ? '열쇠가 달라요.' : '잠깐 문제가 생겼어요. (' + r.status + ')'); return r.json(); });
  }
  function el(tag, text, to) { var e = document.createElement(tag); e.textContent = text; to.appendChild(e); return e; }
  function load() {
    $('s').textContent = '불러오는 중…';
    return call('GET', '').then(function (r) {
      $('l').textContent = '';
      $('s').textContent = r.reports.length ? r.reports.length + '개' : '신고가 없어요.';
      r.reports.forEach(function (x) {
        var li = el('li', '', $('l')), app = x.target.indexOf('app-') === 0;
        el('b', x.name, li);
        el('p', REASON[x.reason] + ' · ' + new Date(x.at).toLocaleString('ko-KR'), li);
        el('p', (app ? '앱 이용자 ' : '웹으로 들어온 사람 ') + x.target.slice(4) + ' · 신고한 사람 ' + x.by, li);
        var row = el('div', '', li);
        el('button', '처리 끝, 지우기', row).onclick = function () { act('DELETE', '/' + x.id); };
        if (app) el('button', '서비스에서 내보내기', row).onclick = function () {
          if (confirm(x.name + '의 링크와 친구 목록을 지우고 다시 못 쓰게 할까요? 되돌릴 수 없어요.')) act('POST', '/' + x.id + '/ban');
        };
      });
    });
  }
  function fail(e) { $('s').textContent = e.message; }
  function act(method, path) { call(method, path).then(load).catch(fail); }
  $('f').onsubmit = function (e) { e.preventDefault(); load().catch(fail); };
})();
</script>
</main>
</body>
</html>`;
}
