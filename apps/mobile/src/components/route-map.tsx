import { tr } from '@/lib/lang';
import { routeArt } from '@mirun/track-art';
import Constants from 'expo-constants';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import MapView, { Circle as MapCircle, Marker, Polyline } from 'react-native-maps';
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
  /** 달리는 중 가장 최근 위치(정확도 상관없이). 실내처럼 GPS가 약해 경로가 없을 때도 대략 어디인지 보여 준다 */
  here?: { lat: number; lng: number; acc: number | null } | null;
  /** 달리는 중이면 이 값이 바뀔 때만 다시 그린다. 지도는 그릴 때마다 배터리를 많이 쓴다 */
  rev?: number;
};

/** 정확한 점이 없을 때 쓰는 대략적인 위치. 40m쯤 달라져야 다른 곳으로 친다 */
const spot = (h: Props['here']) => (h ? `${h.lat.toFixed(3)},${h.lng.toFixed(3)}` : '');

export const RouteMap = memo(function RouteMap(props: Props) {
  return NO_ANDROID_MAP ? <RouteSketch {...props} /> : <RealMap {...props} />;
}, (a, b) => !!a.live && !!b.live && a.rev === b.rev && a.rev !== undefined && a.style === b.style && spot(a.here) === spot(b.here));

/** 경로를 이만큼씩 토막 내서, 이미 그린 토막은 다시 안 그린다. 한 줄로 두면 오래 뛸수록 매번 전부 다시 보낸다 */
const CHUNK = 60;
const Piece = memo(function Piece({ pts, color }: { pts: TrackPoint[]; color: string }) {
  return <Polyline coordinates={pts.map((p) => ({ latitude: p.lat, longitude: p.lng }))} strokeColor={color} strokeWidth={6} lineCap="round" lineJoin="round" />;
}, (a, b) => a.color === b.color && a.pts.length === b.pts.length && a.pts[0] === b.pts[0]);

function pieces(track: TrackPoint[][]): { key: string; pts: TrackPoint[] }[] {
  return track.flatMap((seg, s) => {
    const out: { key: string; pts: TrackPoint[] }[] = [];
    // 토막끼리 끝점 하나를 같이 써서 틈이 안 보이게
    for (let i = 0; i < seg.length - 1; i += CHUNK) out.push({ key: `${s}-${i}`, pts: seg.slice(i, i + CHUNK + 1) });
    return out;
  });
}

/** 지도 없이 경로 모양만 (북쪽이 위). 달리는 중이면 지금 위치에 점 */
function RouteSketch({ track, live, style, here }: Props) {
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
        <Muted style={{ textAlign: 'center', paddingHorizontal: 24 }}>
          {!live ? tr('경로가 없어요', "No route") : here ? tr(`대략적인 위치만 잡혀요${here.acc != null ? ` (±${Math.round(here.acc)}m)` : ''}\n실내라면 밖으로 나가면 경로가 그려져요`, `Only getting a rough location${here.acc != null ? ` (±${Math.round(here.acc)}m)` : ''}\nIf you're indoors, your route starts once you're outside`) : tr('GPS 잡는 중…', "Finding GPS…")}
        </Muted>
      )}
    </View>
  );
}

function RealMap({ track, live, style, center, here }: Props) {
  const c = usePalette();
  const ref = useRef<MapView>(null);
  const all = track.flat();
  const last = all[all.length - 1];
  const first = all[0];

  useEffect(() => {
    if (!ref.current) return;
    if (live && last) {
      ref.current.animateCamera({ center: { latitude: last.lat, longitude: last.lng } }, { duration: 500 });
    } else if (live && here) {
      // 정확한 점이 아직 없으면(실내 등) 대략적인 위치로라도 지도를 옮긴다
      ref.current.animateCamera({ center: { latitude: here.lat, longitude: here.lng }, zoom: here.acc && here.acc > 150 ? 14 : 16 }, { duration: 500 });
    } else if (!live && all.length > 1) {
      ref.current.fitToCoordinates(all.map((p) => ({ latitude: p.lat, longitude: p.lng })), {
        edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
        animated: false,
      });
    }
  }, [live, last?.t, all.length, !last && here ? `${here.lat.toFixed(4)},${here.lng.toFixed(4)}` : '']); // eslint-disable-line react-hooks/exhaustive-deps

  const start = first ?? center ?? (here ? { lat: here.lat, lng: here.lng } : null);
  return (
    <MapView
      // 위치를 모른 채 열리면 세계 지도가 나온다. 첫 위치가 잡히면 그 동네로 다시 연다
      key={start ? 'here' : 'nowhere'}
      ref={ref}
      style={style}
      userInterfaceStyle="dark"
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
      {live && here?.acc != null && here.acc > 35 && (
        <MapCircle center={{ latitude: here.lat, longitude: here.lng }} radius={here.acc} strokeColor={c.acc} fillColor="rgba(255,90,31,0.12)" strokeWidth={1} />
      )}
      {pieces(track).map(({ key, pts }) => <Piece key={key} pts={pts} color={c.acc} />)}
      {!live && first && <Marker coordinate={{ latitude: first.lat, longitude: first.lng }} title={tr('출발', "Start")} pinColor="green" />}
      {!live && last && all.length > 1 && <Marker coordinate={{ latitude: last.lat, longitude: last.lng }} title={tr('도착', "Finish")} pinColor={c.acc} />}
    </MapView>
  );
}
