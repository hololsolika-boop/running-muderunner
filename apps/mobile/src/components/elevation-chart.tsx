import { tr } from '@/lib/lang';
import { formatDistance, formatHeight } from '@mirun/pace-engine';
import { elevationProfile } from '@mirun/track-art';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { Muted, T } from '@/components/ui';
import type { TrackPoint } from '@/lib/storage';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const H = 110;
/** 평평한 코스가 산처럼 보이지 않게, 세로축은 적어도 이만큼(m)을 담는다 */
const MIN_SPAN_M = 20;

/** 거리별 고도. 손가락을 대면 그 지점의 높이를 보여 준다. 고도 기록이 없으면 안 그린다 */
export function ElevationChart({ track }: { track: TrackPoint[][] }) {
  const c = usePalette();
  const unit = useApp().settings.profile.unit ?? 'km';
  const [w, setW] = useState(0);
  const [touch, setTouch] = useState<number | null>(null);
  const pts = useMemo(() => elevationProfile(track), [track]);
  if (!pts) return null;

  const total = pts[pts.length - 1]!.d;
  const alts = pts.map((p) => p.alt);
  const lo = Math.min(...alts), hi = Math.max(...alts);
  const span = Math.max(MIN_SPAN_M, hi - lo);
  const x = (d: number) => (d / total) * w;
  const y = (a: number) => H - 6 - ((a - lo) / span) * (H - 14);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)} ${y(p.alt).toFixed(1)}`).join('');
  const at = touch === null ? null : pts.reduce((a, b) => (Math.abs(x(b.d) - touch) < Math.abs(x(a.d) - touch) ? b : a));

  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <T w="heavy" size={19}>{tr('고도', "Elevation")}</T>
        <Muted size={13}>{at ? tr(`${formatDistance(at.d, unit)}${unit} 지점 ${formatHeight(at.alt, unit)}`, `${formatHeight(at.alt, unit)} at ${formatDistance(at.d, unit)}${unit}`) : tr(`최저 ${formatHeight(lo, unit)}, 최고 ${formatHeight(hi, unit)}`, `Low ${formatHeight(lo, unit)}, high ${formatHeight(hi, unit)}`)}</Muted>
      </View>
      <View
        accessible
        accessibilityLabel={tr(`고도 그래프. 최저 ${formatHeight(lo, unit)}, 최고 ${formatHeight(hi, unit)}`, `Elevation chart. Low ${formatHeight(lo, unit)}, high ${formatHeight(hi, unit)}`)}
        style={{ height: H }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => setTouch(e.nativeEvent.locationX)}
        onResponderMove={(e) => setTouch(e.nativeEvent.locationX)}
        onResponderRelease={() => setTouch(null)}
        onResponderTerminate={() => setTouch(null)}>
        {w > 0 && (
          <Svg width={w} height={H} pointerEvents="none">
            <Path d={`${line}L${w} ${H}L${x(pts[0]!.d).toFixed(1)} ${H}Z`} fill={c.acc} fillOpacity={0.3} />
            <Line x1={0} x2={w} y1={H - 0.5} y2={H - 0.5} stroke={c.line} strokeWidth={1} />
            <Path d={line} stroke={c.acc} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            {at && (
              <>
                <Line x1={x(at.d)} x2={x(at.d)} y1={0} y2={H} stroke={c.mute} strokeWidth={1} />
                <Circle cx={x(at.d)} cy={y(at.alt)} r={5} fill={c.acc} stroke={c.card} strokeWidth={2} />
              </>
            )}
          </Svg>
        )}
      </View>
      <View style={styles.row}>
        <Muted size={12}>{tr('출발', "Start")}</Muted>
        <Muted size={12}>{formatDistance(total, unit, 1)}{unit}</Muted>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' } });
