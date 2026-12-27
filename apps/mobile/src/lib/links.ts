import { tr } from './lang';

/** 스토어 등록에도 같은 주소를 넣는다. GitHub Pages나 자체 도메인으로 옮기면 env로 바꿔 끼우기 */
const DOCS = 'https://github.com/hololsolika-boop/running-muderunner/blob/main/docs/legal' + tr('', '/en');

export const LINKS = {
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL ?? `${DOCS}/privacy-policy.md`,
  location: process.env.EXPO_PUBLIC_LOCATION_TERMS_URL ?? `${DOCS}/location-terms.md`,
  terms: process.env.EXPO_PUBLIC_TERMS_URL ?? `${DOCS}/terms.md`,
};

/** 문의받는 이메일. 채우면 나 탭에 '문의하기'가 생긴다 (App Store 1.2, 1.5: 연락처가 있어야 함). 웹 쪽은 apps/friend-relay/src/store.ts */
export const CONTACT_EMAIL: string = 'gibaekk09@gmail.com';
