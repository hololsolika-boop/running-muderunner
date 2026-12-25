/**
 * 앱 받기 주소. 출시하면 여기 두 줄만 채우면 된다 (main에 합치면 서버가 저절로 다시 올라간다).
 * 비어 있는 동안 /get은 '곧 나와요' 화면을 보여 준다.
 */
export const STORE = {
  /** 예: https://apps.apple.com/app/id1234567890 */
  ios: '',
  /** 예: https://play.google.com/store/apps/details?id=com.mirun.app */
  android: '',
};

/** 폰 종류에 맞는 스토어. 컴퓨터처럼 어느 쪽인지 모르거나 아직 주소가 없으면 null */
export function storeFor(ua: string, store = STORE): string | null {
  if (/android/i.test(ua)) return store.android || null;
  if (/iphone|ipad|ipod/i.test(ua)) return store.ios || null;
  return null;
}

/** 문의받는 이메일. 채우면 링크 페이지 맨 아래에 보인다. 앱 쪽은 apps/mobile/src/lib/links.ts */
export const CONTACT_EMAIL: string = 'gibaekk09@gmail.com';
