/**
 * 링크로 들어온 사람의 언어. 브라우저 언어가 한국어면 한국어, 다른 언어면 영어.
 * 브라우저가 언어를 안 알려 주면(카톡·인스타의 미리보기 등) 러너의 앱이 주소에 붙인 ?lang=en을 본다.
 */
export type Lang = 'ko' | 'en';

export function langOf(req: Request): Lang {
  const first = (req.headers.get('accept-language') ?? '').trim().match(/^[a-z]{2,3}(?=$|[-_,; ])/i)?.[0]?.toLowerCase();
  if (first) return first === 'ko' ? 'ko' : 'en';
  return new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : 'ko';
}

export type Say = (ko: string, en: string) => string;
export const sayer = (lang: Lang): Say => (ko, en) => (lang === 'en' ? en : ko);
