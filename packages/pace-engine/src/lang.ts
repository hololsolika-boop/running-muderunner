/**
 * 화면과 음성의 언어. 문구는 쓰는 자리에서 tr('한국어', 'English')로 둘을 나란히 적는다.
 * 앱은 켜질 때 딱 한 번, 다른 코드보다 먼저 정한다 (apps/mobile/src/lib/lang.ts). 바꾸면 앱을 다시 켠다.
 * 그래서 파일 맨 위의 상수에서 tr을 불러도 된다. 정하지 않으면 한국어 (서버와 테스트).
 */
export type Lang = 'ko' | 'en';

let current: Lang = 'ko';
export const setLang = (lang: Lang): void => { current = lang; };
export const getLang = (): Lang => current;
export const tr = <T>(ko: T, en: T): T => (current === 'en' ? en : ko);
