import { requireOptionalNativeModule } from 'expo';
import type * as ExpoCamera from 'expo-camera';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, Muted, T } from '@/components/ui';

/**
 * expo-camera가 없는 예전 설치 파일이 업데이트만 받으면 import하는 순간 앱이 꺼진다.
 * 네이티브 모듈이 있을 때만 불러온다.
 */
const camera: typeof ExpoCamera | null = requireOptionalNativeModule('ExpoCamera')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('expo-camera') as typeof ExpoCamera)
  : null;

/** 카메라로 QR을 읽는다. 같은 QR이 1초에도 여러 번 들어오므로 거르는 건 받는 쪽이 한다 */
export function QrScanner({ onRead }: { onRead: (text: string) => void }) {
  if (!camera) return <Muted>이 설치 파일에는 카메라 스캔이 없어요. 새 설치 파일로 바꾸거나, 폰 기본 카메라로 친구 QR을 찍어 주세요.</Muted>;
  return <Scanner camera={camera} onRead={onRead} />;
}

function Scanner({ camera: { CameraView, useCameraPermissions }, onRead }: { camera: typeof ExpoCamera; onRead: (text: string) => void }) {
  const [permission, ask] = useCameraPermissions();
  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={{ gap: 12 }}>
        <T w="bold" size={20}>카메라로 친구 QR을 찍어요</T>
        <Muted>QR을 읽는 데만 쓰고, 사진은 저장하지 않아요.</Muted>
        {permission.canAskAgain
          ? <Button kind="go" title="카메라 켜기" onPress={() => void ask()} />
          : <Button kind="go" title="설정에서 카메라 허용하기" onPress={() => void Linking.openSettings()} />}
      </View>
    );
  }
  return (
    <>
      <View style={styles.frame}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => onRead(r.data)} />
        <View pointerEvents="none" style={styles.aim} />
      </View>
      <Muted style={{ textAlign: 'center' }}>친구 폰의 QR을 네모 안에 맞춰 주세요.</Muted>
    </>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  aim: { width: '64%', height: '64%', borderWidth: 3, borderColor: '#fff', borderRadius: 24 },
});
