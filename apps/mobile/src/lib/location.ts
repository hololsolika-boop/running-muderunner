import { areaName, type AreaLevel } from '@mirun/pace-engine';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

/**
 * GPS 위치를 받아서 구독자에게 넘긴다.
 * - 백그라운드 위치 권한이 있으면 백그라운드 작업(안드로이드는 알림이 뜨는 포그라운드 서비스)으로 받아서
 *   화면을 꺼도 기록과 음성 교정이 계속된다.
 * - 권한이 없거나 Expo Go처럼 백그라운드 작업이 안 되는 곳이면 화면이 켜져 있는 동안만 받는다.
 */
export const LOCATION_TASK = 'mirun-run-location';

export interface Fix {
  lat: number;
  lng: number;
  /** epoch ms */
  ts: number;
  acc: number | null;
  alt: number | null;
  /** m/s, 기기가 주면 */
  speed: number | null;
}

type Listener = (fixes: Fix[]) => void;
const listeners = new Set<Listener>();

function toFix(l: Location.LocationObject): Fix {
  return {
    lat: l.coords.latitude,
    lng: l.coords.longitude,
    ts: l.timestamp,
    acc: l.coords.accuracy,
    alt: l.coords.altitude,
    speed: l.coords.speed,
  };
}

function emit(locs: Location.LocationObject[]) {
  if (!locs.length) return;
  const fixes = locs.map(toFix).sort((a, b) => a.ts - b.ts);
  listeners.forEach((fn) => fn(fixes));
}

// 백그라운드 작업은 앱이 뜰 때 최상위에서 정의돼 있어야 한다 (루트 _layout에서 이 파일을 import)
if (!TaskManager.isTaskDefined(LOCATION_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    emit(data.locations);
  });
}

export function onFixes(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export type TrackingMode = 'background' | 'foreground';

let watch: Location.LocationSubscription | null = null;
let mode: TrackingMode | null = null;

export async function requestPermissions(): Promise<{ ok: boolean; background: boolean }> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return { ok: false, background: false };
  let background = false;
  try {
    if (await Location.isBackgroundLocationAvailableAsync()) {
      const bg = await Location.requestBackgroundPermissionsAsync();
      background = bg.status === 'granted';
    }
  } catch {
    background = false;
  }
  return { ok: true, background };
}

const OPTIONS: Location.LocationOptions = {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 1000,
  distanceInterval: 0,
};

export async function startTracking(background: boolean): Promise<TrackingMode> {
  await stopTracking();
  if (background) {
    try {
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        ...OPTIONS,
        activityType: Location.ActivityType.Fitness,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: '미친런닝 기록 중',
          notificationBody: '경로와 페이스를 기록하고 있어요',
          notificationColor: '#FF5A1F',
          killServiceOnDestroy: true,
        },
      });
      mode = 'background';
      return mode;
    } catch {
      // Expo Go 등: 화면 켜진 동안만으로 대체
    }
  }
  watch = await Location.watchPositionAsync(OPTIONS, (l) => emit([l]));
  mode = 'foreground';
  return mode;
}

export async function stopTracking(): Promise<void> {
  watch?.remove();
  watch = null;
  if (mode === 'background') {
    try {
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    } catch {
      /* 이미 멈춤 */
    }
  }
  mode = null;
}

/** 앱이 꺼졌을 때 남은 위치 추적 끄기. 달리는 중이 아닌데 배터리를 쓰지 않게 앱을 켤 때 부른다 */
export async function stopStaleTracking(): Promise<void> {
  try {
    if (mode === null && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    /* 남은 게 없음 */
  }
}

/** 시작 화면 지도 중심용 */
export async function currentPosition(): Promise<Fix | null> {
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    if (last) return toFix(last);
    return toFix(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  } catch {
    return null;
  }
}

/**
 * 지금 있는 동네 이름. 주소는 폰의 지도 서비스(애플·구글)가 찾아 주므로 좌표를 100m쯤으로 뭉개서 묻는다.
 * 우리 서버로는 여기서 나온 이름만 간다.
 */
export async function areaAt(at: { lat: number; lng: number }, level: AreaLevel): Promise<string | null> {
  if (level === 'off') return null;
  const near = (x: number) => Math.round(x * 1000) / 1000;
  const [a] = await Location.reverseGeocodeAsync({ latitude: near(at.lat), longitude: near(at.lng) });
  return a ? areaName(a, level) : null;
}

/** 두 점 사이 거리(m), 하버사인 */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
