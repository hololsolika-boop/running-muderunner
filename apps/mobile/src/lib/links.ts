/** 스토어 등록에도 같은 주소를 넣는다. GitHub Pages나 자체 도메인으로 옮기면 env로 바꿔 끼우기 */
const DOCS = 'https://github.com/hololsolika-boop/running-muderunner/blob/main/docs/legal';

export const LINKS = {
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL ?? `${DOCS}/privacy-policy.md`,
  location: process.env.EXPO_PUBLIC_LOCATION_TERMS_URL ?? `${DOCS}/location-terms.md`,
  terms: process.env.EXPO_PUBLIC_TERMS_URL ?? `${DOCS}/terms.md`,
};
