import { routeArt } from '@mirun/track-art';
import Constants from 'expo-constants';
import { useEffect, useRef, useState } from 'react';
import { Platform, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import MapView, { Marker, Polyline, type LatLng } from 'react-native-maps';
import Svg, { Circle, Path } from 'react-native-svg';

import { Muted } from '@/components/ui';

import type { TrackPoint } from '@/lib/storage';
import { usePalette } from '@/lib/theme';

/**
 * 실제 지도 위에 뛴 경로를 그린다. iOS는 애플 지도, 안드로이드는 구글 지도.
 * live면 내 위치를 따라가고, 아니면 경로 전체가 보이게 맞춘다.
 */
/** 안드로이드 구글 지도는 키가 있어야 그려진다. 키 없이 빌드했으면 빈 회색 지도 대신 경로만 그린다 */
const NO_ANDROID_MAP = Platform.OS === 'android' && !Constants.expoConfig?.extra?.hasGoogleMapsKey;

type Props = {
  track: TrackPoint[][];
  live?: boolean;
  style?: StyleProp<ViewStyle>;
  center?: { lat: number; lng: number } | null;
};

export function RouteMap(props: Props) {
  return NO_ANDROID_MAP ? <RouteSketch {...props} /> : <RealMap {...props} />;
}

/** 지도 없이 경로 모양만 (북쪽이 위). 달리는 중이면 지금 위치에 점 */
function RouteSketch({ track, live, style }: Props) {
  const c = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const art = size.w > 0 ? routeArt(track, { width: size.w, height: size.h, padding: 24, minSpanM: 150 }) : null;
  return (
    <View style={[style, { backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' }]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {art ? (
        <Svg width={size.w} height={size.h} style={{ position: 'absolute' }}>
          {art.gaps.map((d, i) => <Path key={`g${i}`} d={d} stroke={c.mute} strokeWidth={3} strokeDasharray="4 6" fill="none" />)}
          {art.paths.map((d, i) => <Path key={i} d={d} stroke={c.acc} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />)}
          {!live && <Circle cx={art.start.x} cy={art.start.y} r={7} fill="#2BB673" />}
          <Circle cx={art.end.x} cy={art.end.y} r={live ? 9 : 7} fill={c.acc} stroke="#fff" strokeWidth={3} />
        </Svg>
      ) : (
        <Muted>{live ? 'GPS 잡는 중…' : '경로가 없어요'}</Muted>
      )}
    </View>
  );
}

function RealMap({ track, live, style, center }: Props) {
  const c = usePalette();
  const scheme = useColorScheme();
  const ref = useRef<MapView>(null);
  const lines: LatLng[][] = track.filter((s) => s.length > 1).map((s) => s.map((p) => ({ latitude: p.lat, longitude: p.lng })));
  const all = track.flat();
  const last = all[all.length - 1];
  const first = all[0];

  useEffect(() => {
    if (!ref.current) return;
    if (live && last) {
      ref.current.animateCamera({ center: { latitude: last.lat, longitude: last.lng } }, { duration: 500 });
    } else if (!live && all.length > 1) {
      ref.current.fitToCoordinates(all.map((p) => ({ latitude: p.lat, longitude: p.lng })), {
        edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
        animated: false,
      });
    }
  }, [live, last?.t, all.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = first ?? center ?? null;
  return (
    <MapView
      ref={ref}
      style={style}
      userInterfaceStyle={scheme === 'dark' ? 'dark' : 'light'}
      showsUserLocation={!!live}
      showsCompass={false}
      toolbarEnabled={false}
      pitchEnabled={false}
      initialRegion={start ? { latitude: start.lat, longitude: start.lng, latitudeDelta: 0.008, longitudeDelta: 0.008 } : undefined}
      onMapReady={() => {
        if (!live && all.length > 1) {
          ref.current?.fitToCoordinates(all.map((p) => ({ latitude: p.lat, longitude: p.lng })), {
            edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
            animated: false,
          });
        }
      }}>
      {lines.map((coords, i) => (
        <Polyline key={i} coordinates={coords} strokeColor={c.acc} strokeWidth={6} lineCap="round" lineJoin="round" />
      ))}
      {!live && first && <Marker coordinate={{ latitude: first.lat, longitude: first.lng }} title="출발" pinColor="green" />}
      {!live && last && all.length > 1 && <Marker coordinate={{ latitude: last.lat, longitude: last.lng }} title="도착" pinColor={c.acc} />}
    </MapView>
  );
}
