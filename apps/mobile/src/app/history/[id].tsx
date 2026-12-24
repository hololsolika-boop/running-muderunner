import { formatDuration, formatPace, SESSION_LABEL, formatDistance, formatHeight } from '@mirun/pace-engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { ElevationChart } from '@/components/elevation-chart';
import { PaceScoreCard } from '@/components/pace-score';
import { RouteMap } from '@/components/route-map';
import { Button, Card, Muted, Num, T } from '@/components/ui';
import { deleteRun, loadRun, type SavedRun } from '@/lib/storage';
import { refreshRecords, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function RunDetail() {
  const c = usePalette();
  const unit = useApp().settings.profile.unit ?? 'km';
  const { id } = useLocalSearchParams<{ id: string }>();
  const [run, setRun] = useState<SavedRun | null | undefined>();

  useEffect(() => { void loadRun(id).then(setRun); }, [id]);

  if (run === undefined) return null;
  if (run === null) return <View style={[styles.pad, { backgroundColor: c.bg, flex: 1 }]}><Muted>기록을 찾을 수 없어요.</Muted></View>;

  const r = run.record;
  const remove = () =>
    Alert.alert('이 기록을 지울까요?', '지우면 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => void deleteRun(r.id).then(refreshRecords).then(() => router.back()) },
    ]);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      {run.track.some((s) => s.length > 1) ? <RouteMap track={run.track} style={{ height: 300 }} /> : null}
      <View style={styles.pad}>
        <T w="heavy" size={26}>{run.mode === 'chaos' ? '미친 페이스 룰렛' : SESSION_LABEL[r.type]}</T>
        <Muted>{new Date(r.startedAt).toLocaleString('ko-KR')}</Muted>
        <Button kind="go" title="인스타 스티커 만들기" onPress={() => router.push(`/sticker/${r.id}`)} />
        <View style={styles.row}>
          <Stat label="거리" value={formatDistance(r.distanceM, unit)} unit={unit} />
          <Stat label="시간" value={formatDuration(r.durationS)} />
          <Stat label="평균" value={formatPace(r.durationS / (r.distanceM / 1000), unit)} />
        </View>
        {run.report.score && <PaceScoreCard score={run.report.score} />}
        <View style={styles.row}>
          {/* 페이스 점수가 생기기 전 기록 */}
          {run.report.score === undefined && <Stat label="페이스 지킴" value={`${run.report.compliance}`} unit="점" />}
          <Stat label="힘듦" value={`${r.effort ?? '-'}`} unit="/5" />
        </View>
        <View style={styles.row}>
          <Stat label="오르막" value={formatHeight(r.elevationGainM ?? 0, unit)} />
          <Stat label="내리막" value={r.elevationLossM === undefined ? '-' : formatHeight(r.elevationLossM, unit)} />
        </View>
        <ElevationChart track={run.track} />

        {r.splits && r.splits.length > 0 && (
          <Card style={{ gap: 4 }}>
            <T w="bold" size={15}>{r.splitUnit === 'mi' ? '1마일' : '1km'} 스플릿</T>
            {r.splits.map((s, i) => (
              <View key={i} style={styles.split}>
                <Muted>{i + 1}{r.splitUnit ?? 'km'}</Muted>
                <Num size={22}>{formatPace(s)}</Num>
              </View>
            ))}
          </Card>
        )}

        <Card style={{ gap: 6 }}>
          <T w="bold" size={15}>구간별</T>
          {run.report.segments.map((s, i) => (
            <View key={i} style={styles.split}>
              <T style={{ flex: 1 }} numberOfLines={1}>{s.label}</T>
              <Muted>{s.hillTargetPace ? '언덕 반영 목표' : '목표'} {formatPace(s.hillTargetPace ?? s.targetPace, unit)} → </Muted>
              <Num size={22} color={Math.abs(s.deltaS) > 15 ? c.acc : c.ink}>{formatPace(s.actualPace, unit)}</Num>
            </View>
          ))}
        </Card>

        {run.report.highlights.length > 0 && (
          <Card style={{ gap: 6 }}>
            {run.report.highlights.map((h, i) => <T key={i}>· {h}</T>)}
          </Card>
        )}

        <Button title="기록 지우기" onPress={remove} />
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted size={13}>{label}</Muted>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
        <Num size={34}>{value}</Num>
        {unit && <Muted>{unit}</Muted>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 18, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
