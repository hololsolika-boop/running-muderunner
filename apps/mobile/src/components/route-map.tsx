import { useEffect, useRef } from 'react';
import { useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import MapView, { Marker, Polyline, type LatLng } from 'react-native-maps';

import type { TrackPoint } from '@/lib/storage';
import { usePalette } from '@/lib/theme';

/**
 * 실제 지도 위에 뛴 경로를 그린다. iOS는 애플 지도, 안드로이드는 구글 지도.
 * live면 내 위치를 따라가고, 아니면 경로 전체가 보이게 맞춘다.
 */
export function RouteMap({ track, live, style, center }: {
  track: TrackPoint[][];
  live?: boolean;
  style?: StyleProp<ViewStyle>;
  center?: { lat: number; lng: number } | null;
}) {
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
