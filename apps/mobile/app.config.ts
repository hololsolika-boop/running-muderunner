import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json에 비밀이 아닌 설정을 두고, 키처럼 저장소에 올리면 안 되는 값만 환경 변수로 넣는다.
 * GOOGLE_MAPS_ANDROID_API_KEY: 안드로이드 빌드에서 구글 지도를 띄울 때 필요 (iOS는 애플 지도라 필요 없음)
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '' }],
  ],
});
