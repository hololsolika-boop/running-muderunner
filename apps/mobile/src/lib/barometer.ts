import { altitudeFromPressure } from '@mirun/pace-engine';
import type { BarometerMeasurement } from 'expo-sensors';
import { requireOptionalNativeModule } from 'expo';

interface BarometerNative {
  isAvailableAsync(): Promise<boolean>;
  setUpdateInterval(ms: number): Promise<void>;
  addListener(event: 'barometerDidUpdate', fn: (m: BarometerMeasurement) => void): { remove(): void };
}

/**
 * 폰 기압계로 높이 변화를 듣는다. GPS 고도보다 훨씬 잘 맞아서 경사를 재는 데 쓴다.
 * 기압계가 없거나, 동작 권한을 거절했거나, expo-sensors가 없는 예전 설치 파일이면 조용히 아무것도 안 한다 (GPS 고도로 대신함).
 *
 * expo-sensors의 Barometer를 import하지 않고 네이티브 모듈을 직접 찾는 이유: 네이티브 모듈이 없는 예전 설치 파일이
 * 업데이트만 받으면 import하는 순간 앱이 꺼진다. requireOptionalNativeModule은 없으면 null을 준다.
 */
export async function watchAltitude(onAltitude: (altM: number) => void): Promise<() => void> {
  const baro = requireOptionalNativeModule<BarometerNative>('ExpoBarometer');
  if (!baro) return () => undefined;
  try {
    if (!(await baro.isAvailableAsync())) return () => undefined;
    const sub = baro.addListener('barometerDidUpdate', (m) => onAltitude(m.relativeAltitude ?? altitudeFromPressure(m.pressure)));
    void baro.setUpdateInterval(1000).catch(() => undefined);
    return () => sub.remove();
  } catch {
    return () => undefined;
  }
}
