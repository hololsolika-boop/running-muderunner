import { tr } from '@/lib/lang';
import { formatDistance, formatDuration, formatPace } from '@mirun/pace-engine';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Num, T } from '@/components/ui';
import { usePalette } from '@/lib/theme';
import type { RunSnapshot } from '@/lib/session';

/** 이만큼 안 만지면 절전 화면으로 바뀐다 */
export const SAVER_AFTER_MS = 30_000;

/**
 * 절전 화면. 지도, 그림, 움직임이 하나도 없다. 요즘 폰 화면(OLED)은 검은 점을 아예 꺼서 배터리를 거의 안 쓴다.
 * 같은 자리만 계속 켜 두면 화면에 자국이 남을 수 있어서 1분마다 조금씩 자리를 옮긴다.
 */
export function SaverScreen({ s, unit, plate, restS, onWake }: {
  s: RunSnapshot; unit: 'km' | 'mi'; plate: { color: string; text: string; sub: string }; /** 쉬는 시간이면 남은 초 */ restS: number | null; onWake: () => void;
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const shift = (Math.floor(s.elapsedS / 60) % 5) * 12 - 24;
  const cue = s.lastCue && s.elapsedS - s.lastCue.t < 25 ? s.lastCue.text : null;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={tr('절전 화면. 누르면 원래 화면으로', 'Battery saver. Tap to go back')}
      onPress={onWake} style={[styles.fill, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
      <View style={{ alignItems: 'center', gap: 6, transform: [{ translateY: shift }] }}>
        <T w="heavy" size={30} color={plate.color} numberOfLines={1} adjustsFontSizeToFit>{plate.text}</T>
        <Num size={Math.round(Math.min(190, width * 0.48))} style={{ letterSpacing: -4 }}>{restS !== null ? formatDuration(restS) : formatPace(s.live.currentPace ?? NaN, unit)}</Num>
        <T w="semibold" size={16} color={c.mute}>{plate.sub}</T>
        <T w="bold" size={24} style={{ marginTop: 18 }}>{`${formatDistance(s.distanceM, unit)}${unit}   ${formatDuration(s.elapsedS)}`}</T>
        {s.gpsWeak && <T w="semibold" color={c.accText}>{tr('GPS가 약해요', 'GPS is weak')}</T>}
      </View>
      <View style={{ minHeight: 60, justifyContent: 'center' }}>{cue && <T w="semibold" size={17} color={c.mute} numberOfLines={2} style={{ textAlign: 'center' }}>{cue}</T>}</View>
      <T size={14} color={c.mute} style={{ textAlign: 'center' }}>{tr('절전 중. 누르면 원래 화면', 'Saving battery. Tap to go back')}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000000', justifyContent: 'space-between', paddingHorizontal: 24 },
});
