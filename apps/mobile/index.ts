/**
 * 앱 진입점. expo-router보다 먼저 전역 오류 처리기를 건다.
 * 출시 빌드에서 JS 오류가 나면 앱이 말없이 꺼지는데, 그 대신 오류 내용을 창으로 보여 준다
 * (사용자가 캡처해서 보내 줄 수 있게). 개발 중엔 원래 빨간 화면 그대로.
 */
import { Alert } from 'react-native';

type Handler = (error: unknown, isFatal?: boolean) => void;
const EU = (globalThis as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } }).ErrorUtils;

if (EU && !__DEV__) {
  const original = EU.getGlobalHandler();
  let shown = false;
  EU.setGlobalHandler((error, isFatal) => {
    if (!isFatal || shown) return;
    shown = true;
    const e = error instanceof Error ? error : new Error(String(error));
    const where = (e.stack ?? '').split('\n').slice(0, 6).join('\n');
    Alert.alert('앱 오류 (이 화면을 캡처해서 보내 주세요)', `${e.name}: ${e.message}\n\n${where}`.slice(0, 1500), [
      { text: '닫기', onPress: () => original(error, isFatal) },
    ]);
  });
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
require('expo-router/entry');
