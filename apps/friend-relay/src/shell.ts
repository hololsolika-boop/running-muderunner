import { sayer, type Lang } from './lang';
import { STORE } from './store';

/**
 * 링크로 들어온 사람이 보는 화면들의 뼈대. 앱의 야간 트랙 디자인과 같은 색, 글꼴, 그림을 쓴다 (public/w).
 * 그림은 apps/mobile/assets/images/night를 웹용으로 줄인 것이다.
 */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
@font-face { font-family:PX; src:url(/w/px.woff) format('woff'); font-display:swap; }
@font-face { font-family:BC; src:url(/w/bc.woff) format('woff'); font-display:swap; }
* { box-sizing:border-box; }
html { background:#000; -webkit-text-size-adjust:100%; }
body { margin:0; color:#fff; font:600 16px/1.4 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif; word-break:keep-all; overflow-wrap:anywhere; }
main { position:relative; max-width:480px; margin:0 auto; overflow:hidden; }
h1, h2, p { margin:0; font-weight:400; }
h1, h2, .px { font-family:PX,-apple-system,"Apple SD Gothic Neo",sans-serif; font-weight:400; letter-spacing:-.4px; }
.bc { font-family:BC,"Arial Narrow",sans-serif; font-style:normal; font-weight:400; white-space:nowrap; }
.mut { color:#bdbdbd; font-size:14px; }
a { color:#fff; }
button { border:0; margin:0; font:inherit; color:inherit; cursor:pointer; text-align:left; -webkit-tap-highlight-color:transparent; touch-action:manipulation; }
button:focus-visible, a:focus-visible, input:focus-visible { outline:3px solid #8fe3ff; outline-offset:3px; }
.go { display:flex; align-items:center; justify-content:center; width:100%; min-height:62px; border-radius:18px; background:#ff5a1f; box-shadow:0 6px 0 #9e2f06; color:#000; text-decoration:none; font-size:20px; transition:transform .08s,box-shadow .08s; }
.go:active { transform:translateY(6px); box-shadow:0 0 0 #000; }
.go.white { background:#fff; box-shadow:0 5px 0 #8c8c8c; }
.go.dark { background:#2a2a2a; box-shadow:none; color:#fff; min-height:50px; font-size:16px; border-radius:14px; }
.run { background:url(/w/run.webp) 0 0/1200% 100%; animation:stride var(--d,.6s) steps(12) infinite; }
@keyframes stride { from { background-position:0 0; } to { background-position:109.0909% 0; } }
.shade { transform-origin:50% 91%; transform:scaleY(-.22) skewX(30deg); filter:brightness(0) blur(3px); opacity:.5; }
.sheet { position:relative; min-height:100vh; min-height:100svh; display:flex; flex-direction:column; justify-content:flex-end; padding:0 20px calc(30px + env(safe-area-inset-bottom)); }
.sheet > .bg { position:absolute; inset:0; background:url(/w/track.webp) 50% 0/cover; }
.sheet > .bg::after { content:""; position:absolute; inset:0; background:linear-gradient(to bottom,rgba(0,0,0,.1) 30%,#000 75%); }
.sheet > .art { position:relative; display:block; width:min(290px,42svh); height:auto; margin:8svh auto auto; }
.sheet > .art.round { width:min(180px,26svh); border-radius:50%; margin-top:12svh; }
.sheet h1 { position:relative; font-size:28px; line-height:1.35; letter-spacing:-1px; margin-top:20px; }
.sheet p { position:relative; font-size:17px; line-height:1.6; color:#d8d8d8; margin-top:8px; }
.sheet .acts { position:relative; display:flex; flex-direction:column; gap:16px; margin-top:22px; }
[hidden] { display:none !important; }
@media (prefers-reduced-motion:reduce) { *, *::before, *::after { animation:none !important; transition:none !important; } }
`;

export interface Shell { lang: Lang; title: string; og?: { title: string; about: string; origin: string }; css?: string; body: string; script?: string }

export function shell({ lang, title, og, css = '', body, script }: Shell): string {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="robots" content="noindex">
${og ? `<meta property="og:title" content="${og.title}">
<meta property="og:description" content="${og.about}">
<meta property="og:image" content="${esc(og.origin)}/w/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
` : ''}<title>${title}</title>
<link rel="preload" href="/w/px.woff" as="font" type="font/woff" crossorigin>
<style>${CSS}${css}</style>
</head>
<body>
<main>
${body}
</main>
${script ? `<script>${script}</script>\n` : ''}</body>
</html>`;
}

/** 그림 한 장과 글, 버튼만 있는 화면 */
export const sheet = (art: string, title: string, text: string, acts: string, id = '') => `<section class="sheet"${id && ` id="${id}"`}>
<div class="bg"></div>
${art}
<h1>${title}</h1>
<p>${text}</p>
<div class="acts">${acts}</div>
</section>`;

export const pose = (name: 'look' | 'sit' | 'lie', alt: string) => `<img class="art" src="/w/${name}.webp" alt="${alt}">`;

/** 앱 받기. 스토어 주소가 있으면 고르게 하고, 아직 없으면 곧 나온다고 알린다 */
export function getPage(lang: Lang = 'ko', store = STORE): string {
  const t = sayer(lang);
  const links = [store.ios && `<a class="go px" href="${esc(store.ios)}">${t('아이폰 앱 받기', 'Get the iPhone app')}</a>`, store.android && `<a class="go px" href="${esc(store.android)}">${t('안드로이드 앱 받기', 'Get the Android app')}</a>`].filter(Boolean).join('\n');
  return shell({
    lang,
    title: t('앱 받기 · 미친런닝', 'Get MIRUN'),
    css: `
.sheet > .bg { background-image:url(/w/painted.webp); background-size:100% auto; background-repeat:no-repeat; }
.sheet > .bg::after { background:linear-gradient(to bottom,rgba(0,0,0,0) 42%,rgba(0,0,0,.8) 60%,#000 70%); }
.sheet > .logo { position:absolute; left:50%; top:16px; width:min(312px,80%); transform:translateX(-50%); }
.sheet h1 { font-size:40px; letter-spacing:-2px; text-align:center; }
.sheet p { text-align:center; color:#fff; font-size:16px; }`,
    body: sheet('<img class="logo" src="/w/logo.webp" alt="MIRUN">', links ? t('이제 네 차례야', 'Your turn') : t('곧 나와요', 'Coming soon'), links ? t('뛰는 동안 친구들이 네 페이스를 바꿀 수 있어요.', 'Your friends can change your pace while you run.') : t('미친런닝은 출시 준비 중이에요. 나오면 이 링크에서 바로 받을 수 있어요.', "MIRUN is almost ready to launch. You'll be able to get it right here."), links),
  });
}
