import { iconUrl } from './icons';
import { LIVE_SCRIPT } from './live-script';
import { PACES } from './paces';
import { esc, pose, sheet, shell } from './shell';
import { CONTACT_EMAIL } from './store';

export { getPage } from './shell';

const LIVE_CSS = `
#live header { display:flex; align-items:center; gap:12px; padding:14px 20px 12px; }
#live header img { flex:none; width:48px; height:48px; border-radius:50%; }
#live h1 { font-size:20px; line-height:1.3; letter-spacing:-.8px; }
#live header p { font-size:14px; color:#e0e0e0; }
.dot { display:inline-block; width:9px; height:9px; border-radius:9px; background:#8c8c8c; margin-right:6px; }
.dot.on { background:#3ddc84; }
.plate { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:68px; padding:6px 20px; background:#fff; color:#000; transition:background .25s; }
.plate b { font-weight:400; font-size:29px; line-height:1.1; letter-spacing:-1.2px; }
.plate b.long { font-size:23px; }
.plate div { flex:none; text-align:right; font-size:14px; line-height:19px; }
.plate div span { display:block; font-size:15px; }
#pace { display:block; text-align:center; font-size:min(142px,36vw); line-height:.95; letter-spacing:-4px; padding:4px 12px 2px 0; font-variant-numeric:tabular-nums; }
#stage { position:relative; height:212px; overflow:hidden; background:#7a2408 url(/w/lane.webp) 50% 0/100% 104%; }
#zone { position:absolute; left:32%; width:36%; top:57%; bottom:0; background:#8fe3ff; opacity:.88; clip-path:polygon(9% 0,91% 0,100% 100%,0 100%); }
#man { position:absolute; left:50%; top:32px; width:160px; height:160px; margin-left:-80px; transition:transform .9s cubic-bezier(.3,.8,.3,1); }
#man div { position:absolute; inset:0; }
#man.fast { animation:shake .22s linear infinite; }
@keyframes shake { 0%,100% { margin-top:0; } 50% { margin-top:-4px; } }
#man i { position:absolute; left:34px; top:30px; width:9px; height:13px; border-radius:60% 60% 60% 60%/80% 80% 45% 45%; background:#8fe3ff; border:2px solid #000; opacity:0; }
#man.fast i { animation:sweat .7s linear infinite; }
#man.fast i:nth-of-type(2) { animation-delay:.23s; top:44px; }
#man.fast i:nth-of-type(3) { animation-delay:.46s; top:16px; }
@keyframes sweat { 0% { opacity:0; transform:translate(0,0) rotate(60deg); } 15% { opacity:1; } 100% { opacity:0; transform:translate(-90px,-26px) rotate(80deg); } }
#wind { display:none; }
#wind.on { display:block; }
#wind i { position:absolute; right:0; height:4px; border-radius:4px; background:#fff; animation:wind .55s linear infinite; }
#wind i:nth-child(1) { top:30%; width:90px; opacity:.85; }
#wind i:nth-child(2) { top:46%; width:54px; opacity:.55; animation-duration:.42s; animation-delay:.2s; }
#wind i:nth-child(3) { top:62%; width:76px; opacity:.7; animation-duration:.48s; animation-delay:.1s; }
#wind i:nth-child(4) { top:76%; width:44px; opacity:.5; animation-duration:.38s; animation-delay:.3s; }
@keyframes wind { from { transform:translateX(110px); } to { transform:translateX(-600px); } }
#stage span { position:absolute; font-size:15px; }
#stamp { position:absolute; top:40px; max-width:62%; background:#fd3; color:#000; border-radius:10px; padding:5px 12px; font-size:19px; line-height:25px; transform:rotate(-5deg); animation:stamp .3s cubic-bezier(.2,1.6,.4,1); }
#stamp.bad { background:#fff; }
@keyframes stamp { from { transform:rotate(-5deg) scale(1.8); opacity:0; } }
.talk { display:flex; align-items:center; gap:10px; height:104px; padding:0 20px; }
.talk > img { flex:none; width:46px; height:46px; border-radius:50%; }
.talk > div { min-width:0; }
.talk small { display:block; font-size:13px; line-height:18px; margin-bottom:3px; }
.talk p { position:relative; width:fit-content; background:var(--b); color:#000; border-radius:4px 20px 20px 20px; padding:9px 15px; font-size:18px; line-height:23px; }
.talk p.long { font-size:15px; line-height:19px; }
.talk p span { display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.talk p::before { content:""; position:absolute; left:-8px; top:0; width:16px; height:14px; background:var(--b); clip-path:path("M0 0H16V14Q9 4 0 0Z"); }
.pop { animation:pop .35s cubic-bezier(.2,1.5,.4,1); transform-origin:0 0; }
@keyframes pop { from { transform:scale(.6); } }
.body { display:flex; flex-direction:column; gap:16px; padding:0 20px calc(28px + env(safe-area-inset-bottom)); }
.turn { position:relative; overflow:hidden; background:#1f1f1f; border-radius:16px; padding:11px 18px 17px; min-height:75px; }
.turn.ok { background:#fff; color:#000; }
.turn b { display:block; font-weight:400; font-size:20px; line-height:27px; font-variant-numeric:tabular-nums; }
.turn p { font-size:14px; line-height:19px; }
#fill { position:absolute; left:0; bottom:0; width:100%; height:6px; background:#ff5a1f; transform-origin:left; transform:scaleX(0); }
.grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.grid > * { display:flex; flex-direction:column; justify-content:space-between; min-height:150px; border-radius:20px; padding:10px 14px 12px; background:var(--c); color:#fff; text-decoration:none; box-shadow:0 5px 0 rgba(255,255,255,.16); transition:transform .08s,box-shadow .08s,opacity .25s; }
.grid > a { background:none; border:3px dashed #7a7a7a; box-shadow:none; position:relative; }
.grid svg { position:absolute; right:13px; top:13px; }
.grid button:not(:disabled):active { transform:translateY(5px); box-shadow:none; }
.grid button:disabled { opacity:.42; cursor:default; }
.grid button.on, .grid a.on { opacity:1; background:#ff5a1f; border-color:#ff5a1f; color:#000; transform:translateY(5px); box-shadow:none; }
.grid .bc { font-size:58px; line-height:52px; }
.grid .bc.mi { font-size:44px; }
.grid .bc small { font:600 14px -apple-system,"Apple SD Gothic Neo",sans-serif; }
.grid b { display:block; font-weight:400; font-size:19px; line-height:25px; }
.grid em { display:block; text-wrap:balance; font-style:normal; font-size:13px; line-height:17px; }
label { display:flex; align-items:center; gap:12px; font-size:17px; }
input { font:600 17px -apple-system,"Apple SD Gothic Neo",sans-serif; flex:1; min-width:0; height:50px; padding:0 14px; border-radius:14px; border:2px solid #6e6e6e; background:#000; color:#fff; }
input::placeholder { color:#a8a8a8; }
h2 { font-size:19px; line-height:26px; margin-bottom:6px; }
.rank { list-style:none; margin:0; padding:0; }
.rank li { display:flex; align-items:center; gap:14px; min-height:52px; border-top:1px solid #333; }
.rank li > .bc:first-child { width:26px; font-size:34px; }
.rank li:first-child > .bc:first-child { color:#ff5a1f; }
.rank li > .px { flex:1; min-width:0; font-size:18px; }
.rank li > i { font-style:normal; background:#8fe3ff; color:#000; border-radius:20px; padding:2px 10px; font-size:13px; }
.rank li > .bc:last-child { font-size:28px; }
.unit { font:600 .5em -apple-system,"Apple SD Gothic Neo",sans-serif; letter-spacing:0; }
#end .top { position:relative; height:min(340px,42svh); background:url(/w/floor.webp) 50% 30%/cover; }
#end .top::after { content:""; position:absolute; inset:45% 0 0; background:linear-gradient(to bottom,rgba(0,0,0,0),rgba(0,0,0,.8) 62%,#000); }
#end .top .logo { position:absolute; left:20px; top:16px; width:150px; }
#end .top .lie { position:absolute; left:50%; top:7%; height:78%; transform:translateX(-46%) rotate(-74deg); }
#end .body { position:relative; margin-top:-62px; z-index:1; }
#end h1 { text-wrap:balance; font-size:25px; line-height:33px; letter-spacing:-1px; }
#endBig { display:block; font-size:min(150px,38vw); line-height:.94; letter-spacing:-4px; color:#ff5a1f; }
#endBig .unit { font:400 36px PX,sans-serif; color:#fff; padding-left:6px; }
.three { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; }
.three small { display:block; color:#bdbdbd; font-size:14px; }
.three .bc { font-size:36px; line-height:42px; }
.three .unit { font-size:15px; }
footer { padding:0 20px 34px; text-align:center; color:#bdbdbd; font-size:14px; line-height:2; }
footer b { color:#fff; letter-spacing:.06em; user-select:all; -webkit-user-select:all; }
`;

/** 버튼 색: 빠를수록 붉다. 앱의 페이스 바꾸기 화면과 같다 */
const COLORS: Record<string, string> = { p4: '#7f260c', p5: '#a8330f', p6: '#3a3a3a', p7: '#2e2e2e', p12: '#222222' };
const LOCK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

const none = (title: string) => shell({
  title,
  body: sheet(pose('look', '어리둥절한 졸라맨'), '없는 링크예요', '링크를 새로 만들었을 수 있어요. 다시 받아 주세요.', '<a class="go white px" href="/get">미친런닝이 뭔데?</a>'),
});

export interface Who { name: string; icon: string }

/**
 * 인스타나 카톡 링크로 들어온 사람이 보는 화면. 앱도 가입도 없이 이 페이지 하나로 끝난다.
 * 러너가 링크를 안 열었으면 기다리는 화면을 보여 주고, 열리면 저절로 바뀌고, 러닝이 끝나면 결과가 나온다.
 */
export function livePage(code: string, link: string, who: Who | null, origin: string): string {
  if (who === null) return none('페이스 바꾸기 · 미친런닝');
  const name = esc(who.name);
  const contact = CONTACT_EMAIL ? `<br>신고·문의 <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a>` : '';
  const footer = `<footer>앱이 있으면 <a href="mirun://control/${code}${link ? `?t=${link}` : ''}">앱에서 열기</a> · <a href="mirun://add/${code}">친구 추가</a><br>코드 <b>${code}</b>${contact}</footer>`;
  const cta = '<a class="go px" href="/get" target="_blank" rel="noopener">나도 당해 보기</a>';
  const data = JSON.stringify({ code, link, name: who.name, paces: PACES.map(({ move, pace, name: n }) => ({ move, pace, name: n })) }).replace(/</g, '\\u003c');
  return shell({
    title: '페이스 바꾸기 · 미친런닝',
    og: { title: `${name}의 페이스, 네가 바꿔 봐`, about: '버튼 하나로 지금 뛰는 사람을 전력질주시킬 수 있어요. 앱 없이 바로.', origin },
    css: LIVE_CSS,
    body: `<section class="sheet" id="off">
<div class="bg"></div>
<img class="art" id="offArt" src="/w/sit.webp" alt="">
<h1 id="offTitle">연결 중…</h1>
<p id="offText"></p>
<div class="acts">${cta}</div>
</section>

<section id="live" hidden>
<header><img src="${iconUrl(who.icon, code)}" alt=""><div><h1>${name}의 페이스, 네가 바꿔 봐</h1><p><span class="dot" id="dot"></span><span id="online"></span></p></div></header>
<div class="plate" id="plate"><b class="px" id="plateText"></b><div><span class="px" id="gear"></span><i style="font-style:normal" id="target"></i></div></div>
<span class="bc" id="pace" aria-label="지금 페이스"></span>
<div id="stage" role="img" aria-label="졸라맨이 하늘색 칸보다 왼쪽이면 목표보다 느리고, 오른쪽이면 빨라요">
<div id="zone"></div><div id="wind"><i></i><i></i><i></i><i></i></div>
<div id="man"><div class="run shade"></div><div class="run"></div><i></i><i></i><i></i></div>
<span class="px" style="left:20px;top:11px">느림</span><span class="px" style="right:20px;top:11px">빠름</span><span class="px" id="goal" style="left:0;right:0;bottom:4px;text-align:center;color:#000;font-size:14px">목표</span>
<div class="px" id="stamp" hidden></div>
</div>
<div class="talk" id="talk"><img alt="" id="face"><div><small id="speaker"></small><p class="px" id="bubble"><span id="line"></span></p></div></div>
<div class="body">
<div class="turn" id="turn"><b class="px" id="status" aria-live="polite"></b><p id="hint"></p><div id="fill"></div></div>
<div class="grid">
${PACES.map((p) => {
    const inner = (about: string) => `<span class="bc" data-pace="${p.pace}">${p.pace / 60}'<small> /km</small></span><span><b class="px">${p.name}</b><em>${about}</em></span>`;
    return p.appOnly
      ? `<a data-move="${p.move}" href="/get" target="_blank" rel="noopener">${LOCK}${inner('앱 깐 사람 전용')}</a>`
      : `<button data-move="${p.move}" style="--c:${COLORS[p.move]}">${inner(p.about)}</button>`;
  }).join('\n')}
</div>
<label class="px">내 이름<input id="name" maxlength="8" autocomplete="nickname" placeholder="안 쓰면 익명"></label>
<p class="mut" style="margin-top:-6px">버튼을 누르면 코치가 이 이름을 불러요. 보고만 있어도 러너에게 이 이름이 보여요.</p>
<div><h2>이번 러닝의 악마</h2><ol class="rank" id="rank"></ol><p class="mut" id="noRank">아직 아무도 안 눌렀어요. 1등 자리가 비었어요.</p></div>
${cta}
</div>
${footer}
</section>

<section id="end" hidden>
<div class="top"><img class="logo" src="/w/logo.webp" alt="MIRUN"><img class="lie" src="/w/lie.webp" alt="트랙에 뻗어 버린 졸라맨"></div>
<div class="body">
<div><h1 id="endTitle"></h1><span class="bc" id="endBig"></span></div>
<div class="three" id="endStats"></div>
<div id="endRankBox"><h2>최종 악마 순위</h2><ol class="rank" id="endRank"></ol></div>
<p style="text-align:center;font-size:15px" id="endTip"></p>
${cta}
</div>
${footer}
</section>`,
    script: `var DATA=${data};${LIVE_SCRIPT}`,
  });
}

/**
 * 친구 링크와 QR로 들어오는 페이지. 폰 기본 카메라로 찍어도 여기로 온다.
 * 앱을 여는 주소(mirun://)는 설치된 앱에서만 되고 Expo Go에서는 안 열려서, 링크 복사도 같이 둔다.
 */
export function addPage(code: string, invite: string, who: (Who & { live: string | null }) | null, origin: string): string {
  if (who === null) return none('친구 하기 · 미친런닝');
  const name = esc(who.name);
  return shell({
    title: '친구 하기 · 미친런닝',
    og: { title: `${name} · 미친런닝 친구 하기`, about: '링크를 열면 수락 없이 바로 친구가 돼요.', origin },
    body: sheet(`<img class="art round" src="${iconUrl(who.icon, code)}" alt="">`, `${name}님과<br>친구 할까요?`, '<span id="said" aria-live="polite">친구가 되면 서로 뛰는 걸 앱에서 볼 수 있어요. 앱이 안 열리면 링크를 복사한 뒤, 앱 친구 탭에서 ‘링크 붙여넣기’를 누르세요.</span>',
      `<a class="go px" href="mirun://add/${code}?t=${invite}">앱에서 친구 하기</a>
<button class="go white px" id="copy">링크 복사</button>
${who.live === null ? '' : `<a class="go dark" href="/live/${code}${who.live && `/${who.live}`}">앱 없이 ${name}님 페이스 바꾸러 가기</a>`}
<a class="go dark" href="/get">앱이 없으면 여기서 받기</a>`),
    script: `
document.getElementById('copy').onclick = function () {
  var url = location.origin + '/add/${code}/${invite}', said = document.getElementById('said');
  var ok = function () { said.textContent = '복사했어요. 앱 친구 탭에서 ‘링크 붙여넣기’를 누르세요.'; };
  // 인스타·카톡 안 브라우저는 복사를 막기도 한다. 그럴 땐 길게 눌러 복사하게 주소를 보여 준다
  var no = function () { said.textContent = '길게 눌러 복사하세요: ' + url; };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, no); else no();
};`,
  });
}
