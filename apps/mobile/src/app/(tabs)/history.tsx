import { formatDuration, formatPace, formatScore, SESSION_LABEL, formatDistance } from '@mirun/pace-engine';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Muted, Num, T } from '@/components/ui';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function History() {
  const c = usePalette();
  const { records, settings } = useApp();
  const unit = settings.profile.unit ?? 'km';
  const list = [...records].reverse();
  const totalM = records.reduce((a, r) => a + r.distanceM, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <FlatList
        data={list}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: 18, gap: 4 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 10 }}>
            <T w="heavy" size={22}>기록</T>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 8 }}>
              <Num size={56}>{formatDistance(totalM, unit, 1)}</Num>
              <Muted>{unit} · {records.length}번</Muted>
            </View>
          </View>
        }
        ListEmptyComponent={<Muted>아직 기록이 없어요. 오늘 탭에서 첫 러닝을 시작해 보세요.</Muted>}
        renderItem={({ item: r }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/history/${r.id}`)}
            style={({ pressed }) => [styles.item, { borderTopColor: c.line, opacity: pressed ? 0.7 : 1 }]}>
            <View style={{ flex: 1 }}>
              <T w="bold">{SESSION_LABEL[r.type]}</T>
              <Muted>{new Date(r.startedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · {formatDuration(r.durationS)}{r.paceScore === undefined ? '' : ` · ${formatScore(r.paceScore)}점`}</Muted>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Num size={28}>{formatDistance(r.distanceM, unit)}{unit}</Num>
              <Muted>{formatPace(r.durationS / (r.distanceM / 1000), unit)}/{unit}</Muted>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, gap: 12 },
});
