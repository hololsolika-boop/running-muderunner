/**
 * 친구 추가 링크 페이지. 인스타 프로필·스토리·카톡에 올린 링크로 들어온다.
 * 조종은 앱에서만 하므로 여기서는 앱으로 보내거나 코드를 복사하게만 한다.
 * 외부 파일을 하나도 안 부르고, 이름은 escape해서 넣는다.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function invitePage(code: string, name: string | null): string {
  const who = esc(name ?? '');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111111">
<meta name="robots" content="noindex">
<meta property="og:title" content="${name === null ? '미친런닝 친구 추가' : `${who}의 페이스, 네가 조종해 볼래?`}">
<meta property="og:description" content="친구가 되면 달리는 동안 페이스를 바꿀 수 있어요. 미친런닝">
<title>친구 추가 · 미친런닝</title>
<style>
  :root { --bg:#111; --card:#1d1d1f; --ink:#f5f5f5; --mut:#a3a3a8; --acc:#ff5a1f; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif; word-break:keep-all; }
  main { max-width:480px; min-height:100vh; margin:0 auto; padding:24px 20px calc(28px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; justify-content:center; gap:14px; }
  h1 { font-size:30px; line-height:1.25; margin:0; letter-spacing:-0.02em; overflow-wrap:anywhere; }
  p { margin:0; color:var(--mut); font-size:16px; line-height:1.5; }
  .card { background:var(--card); border-radius:20px; padding:18px; text-align:center; }
  .code { font-size:36px; font-weight:800; letter-spacing:.08em; font-variant-numeric:tabular-nums; user-select:all; -webkit-user-select:all; }
  a, button { font:inherit; font-size:18px; font-weight:800; display:block; width:100%; border:0; border-radius:18px; padding:18px; text-align:center; text-decoration:none; cursor:pointer; color:#fff; background:var(--card); }
  a { background:var(--acc); color:#111; }
</style>
</head>
<body>
<main>
${name === null ? `  <h1>없는 친구 코드예요</h1>
  <p>친구가 코드를 새로 만들었을 수 있어요. 링크를 다시 받아 주세요.</p>` : `  <h1>${who}의 페이스,<br>네가 조종해 볼래?</h1>
  <p>미친런닝 앱에서 친구가 되고 ${who}에게 권한을 받으면, 달리는 동안 페이스를 바꿀 수 있어요.</p>
  <a href="mirun://add/${code}">앱에서 친구 신청</a>
  <div class="card"><p>안 열리면 앱의 친구 탭에 이 코드를 넣어요</p><div class="code" id="code">${code}</div></div>
  <button id="copy" type="button">코드 복사</button>
  <script>
    document.getElementById('copy').onclick = function () {
      var b = this, done = function () { b.textContent = '복사했어요'; };
      var pick = function () { getSelection().selectAllChildren(document.getElementById('code')); b.textContent = '코드를 길게 눌러 복사해 주세요'; };
      if (navigator.clipboard) navigator.clipboard.writeText('${code}').then(done, pick); else pick();
    };
  </script>`}
</main>
</body>
</html>`;
}
