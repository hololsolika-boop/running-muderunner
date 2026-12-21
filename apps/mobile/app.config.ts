import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json에 비밀이 아닌 설정을 두고, 키처럼 저장소에 올리면 안 되는 값만 환경 변수로 넣는다.
 * GOOGLE_MAPS_ANDROID_API_KEY: 안드로이드 빌드에서 구글 지도를 띄울 때 필요 (iOS는 애플 지도라 필요 없음)
 * FACEBOOK_APP_ID: 인스타 스토리로 스티커를 바로 보낼 때 메타가 요구하는 앱 ID (developers.facebook.com에서 무료 발급).
 *   없으면 '인스타 스토리' 버튼이 사진 저장/공유 시트로 대신 동작한다.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  extra: {
    ...config.extra,
    facebookAppId: process.env.FACEBOOK_APP_ID ?? '',
    // 안드로이드에서 키 없이 빌드하면 지도 대신 경로 그림을 보여준다 (route-map.tsx)
    hasGoogleMapsKey: !!process.env.GOOGLE_MAPS_ANDROID_API_KEY,
  },
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '' }],
  ],
});
