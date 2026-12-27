import { DATE_LOCALE, tr } from '@/lib/lang';
import { formatDuration, formatPace, formatScore, runTitle, formatDistance } from '@mirun/pace-engine';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fade, Hero, Pose, Runner, Scene } from '@/components/night';
import { Big } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function History() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { records, settings } = useApp();
  const unit = settings.profile.unit ?? 'km';
  const list = [...records].reverse();
  const totalM = records.reduce((a, r) => a + r.distanceM, 0);

  if (!list.length) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Scene name="track" />
        <Pose name="sit" size={Math.round(height * 0.34)} style={{ alignSelf: 'center', marginTop: insets.top + 60 }} />
        <Fade style={{ top: '45%', bottom: 0 }} />
        <T w="heavy" size={21} style={[styles.title, { top: insets.top + 8 }]}>{tr('기록', "History")}</T>
        <View style={styles.empty}>
          <T w="heavy" size={42} style={{ letterSpacing: -2 }}>{tr('아직 한 번도\n안 뛰었어요', "You haven't run\neven once")}</T>
          <T w="semibold" size={17} style={{ marginBottom: 14 }}>{tr('첫 기록이 여기에 쌓여요.', "Your first run will show up here.")}</T>
          <Button kind="go" title={tr('첫 러닝 시작하기', "Start your first run")} onPress={() => router.navigate('/')} />
        </View>
      </View>
    );
  }
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      data={list}
      keyExtractor={(r) => r.id}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <Hero style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 14 }}>
          <T w="heavy" size={21}>{tr('기록', "History")}</T>
          <Runner size={180} style={{ alignSelf: 'flex-end', marginTop: -8, marginBottom: -30 }} />
          <Big value={formatDistance(totalM, unit, 1)} unit={unit} size={totalM >= 1_000_000 ? 96 : 116} />
          <T w="semibold">{tr(`지금까지 ${records.length}번 뛰었어요`, `${records.length} ${records.length === 1 ? 'run' : 'runs'} so far`)}</T>
        </Hero>
      }
      renderItem={({ item: r }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/history/${r.id}`)} style={({ pressed }) => [styles.item, { borderTopColor: c.line, opacity: pressed ? 0.6 : 1 }]}>
          <View style={{ flex: 1 }}>
            <T w="heavy" size={18}>{runTitle(r)}</T>
            <Muted>{new Date(r.startedAt).toLocaleString(DATE_LOCALE, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Muted>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Big value={formatDistance(r.distanceM, unit)} unit={unit} size={36} />
            <Muted>{formatDuration(r.durationS)}, {formatPace(r.durationS / (r.distanceM / 1000), unit)}{r.paceScore === undefined ? '' : tr(`, ${formatScore(r.paceScore)}점`, `, ${formatScore(r.paceScore)} pts`)}</Muted>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  title: { position: 'absolute', left: 20 },
  empty: { position: 'absolute', left: 20, right: 20, bottom: 24 },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 80, marginHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, gap: 12 },
});
