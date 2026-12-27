import { tr } from '@/lib/lang';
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
  if (!camera) return <Muted>{tr('이 설치 파일에는 카메라 스캔이 없어요. 새 설치 파일로 바꾸거나, 폰 기본 카메라로 친구 QR을 찍어 주세요.', "This build can't scan with the camera. Update the app, or scan your friend's QR with your phone's regular camera.")}</Muted>;
  return <Scanner camera={camera} onRead={onRead} />;
}

function Scanner({ camera: { CameraView, useCameraPermissions }, onRead }: { camera: typeof ExpoCamera; onRead: (text: string) => void }) {
  const [permission, ask] = useCameraPermissions();
  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={{ gap: 12 }}>
        <T w="heavy" size={26}>{tr('카메라로 친구 QR을 찍어요', "Scan your friend's QR")}</T>
        <Muted>{tr('QR을 읽는 데만 쓰고, 사진은 저장하지 않아요.', "Only used to read the QR. No photos are saved.")}</Muted>
        {permission.canAskAgain
          ? <Button kind="go" title={tr('카메라 켜기', "Turn on camera")} onPress={() => void ask()} />
          : <Button kind="go" title={tr('설정에서 카메라 허용하기', "Allow camera in Settings")} onPress={() => void Linking.openSettings()} />}
      </View>
    );
  }
  return (
    <>
      <View style={styles.frame}>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => onRead(r.data)} />
        {(['tl', 'tr', 'bl', 'br'] as const).map((k) => <View key={k} pointerEvents="none" style={[styles.corner, styles[k]]} />)}
      </View>
      <T w="heavy" size={24} style={{ textAlign: 'center', letterSpacing: -1 }}>{tr('친구 폰의 QR을\n네모 안에 맞춰 주세요', "Line up your friend's QR\ninside the box")}</T>
      <T w="semibold" size={15} style={{ textAlign: 'center' }}>{tr('QR을 읽는 데만 쓰고, 사진은 저장하지 않아요.', "Only used to read the QR. No photos are saved.")}</T>
    </>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 48, height: 48, borderColor: '#ff5a1f', borderWidth: 6 },
  tl: { left: '16%', top: '16%', borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 22 },
  tr: { right: '16%', top: '16%', borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 22 },
  bl: { left: '16%', bottom: '16%', borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 22 },
  br: { right: '16%', bottom: '16%', borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 22 },
});
