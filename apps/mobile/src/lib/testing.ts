import type { SavedRun, TrackPoint } from '@/lib/storage';

/**
 * 출시 전 시험용 설정. 스토어용 빌드(eas.json의 production)에서는 저절로 꺼진다.
 * production 채널로 eas update를 할 때도 EXPO_PUBLIC_RELEASE=1을 꼭 같이 넣는다.
 */
export const TESTING = process.env.EXPO_PUBLIC_RELEASE !== '1';

const SHORT_M = 50;
/** 이만큼은 뛰어야 저장한다. 시험할 때는 집에서도 끝까지 볼 수 있게 제한이 없다 */
export const MIN_RUN_M = TESTING ? 0 : SHORT_M;

/** 시험할 때 거의 안 뛴 기록인지. 스티커에 예시 경로와 숫자를 대신 보여 준다 */
export const needsSample = (run: SavedRun): boolean => TESTING && run.record.distanceM < SHORT_M;

/** 한 바퀴 도는 예시 코스 (진짜 장소가 아니다) */
const SAMPLE_TRACK: TrackPoint[][] = [Array.from({ length: 73 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const r = 1 + 0.16 * Math.sin(2 * a + 0.6) + 0.09 * Math.cos(3 * a);
  return { lat: 37.5 + 0.0052 * r * Math.sin(a), lng: 127 + 0.0098 * r * Math.cos(a), t: i * 25, alt: 30 + 19 * Math.sin(a) };
})];

/** 화면에만 쓰고 저장하지 않는다 */
export const withSample = (run: SavedRun): SavedRun => ({
  ...run, track: SAMPLE_TRACK, record: { ...run.record, distanceM: 5320, durationS: 1800, elevationGainM: 38, elevationLossM: 38 },
});
