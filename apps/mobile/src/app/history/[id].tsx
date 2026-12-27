import { DATE_LOCALE, tr } from '@/lib/lang';
import { formatDuration, formatPace, runTitle, formatDistance, formatHeight } from '@mirun/pace-engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ask } from '@/components/ask';
import { ElevationChart } from '@/components/elevation-chart';
import { PaceScoreCard } from '@/components/pace-score';
import { Big, Line, Stat } from '@/components/parts';
import { RouteMap } from '@/components/route-map';
import { Button, Muted, T } from '@/components/ui';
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
  if (run === null) return <View style={[styles.pad, { backgroundColor: c.bg, flex: 1 }]}><Muted>{tr('기록을 찾을 수 없어요.', "Couldn't find that run.")}</Muted></View>;

  const r = run.record;
  const remove = () => ask({
    title: tr('이 기록을 지울까요?', "Delete this run?"), body: tr('지우면 되돌릴 수 없어요.', "This can't be undone."), art: { pose: 'lie' },
    acts: [{ title: tr('안 지울래', "Keep it"), kind: 'white' }, { title: tr('지우기', "Delete"), onPress: () => void deleteRun(r.id).then(refreshRecords).then(() => router.back()) }],
  });

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      {run.track.some((s) => s.length > 1) ? <RouteMap track={run.track} style={{ height: 300 }} /> : null}
      <View style={styles.pad}>
        <View>
          <T w="heavy" size={30} style={{ letterSpacing: -1 }}>{runTitle(r)}</T>
          <Muted>{new Date(r.startedAt).toLocaleString(DATE_LOCALE)}</Muted>
          <Big value={formatDistance(r.distanceM, unit)} unit={unit} size={120} />
          <View style={styles.row}>
            <Stat label={tr('시간', "Time")} value={formatDuration(r.durationS)} />
            <Stat label={tr('평균', "Average")} value={formatPace(r.durationS / (r.distanceM / 1000), unit)} />
            <Stat label={tr('힘듦', "Effort")} value={`${r.effort ?? '-'}`} unit="/ 5" />
          </View>
        </View>
        <Button kind="go" title={tr('인스타 스티커 만들기', "Make an Instagram sticker")} onPress={() => router.push(`/sticker/${r.id}`)} />
        {run.report.score && <PaceScoreCard score={run.report.score} />}
        {/* 페이스 점수가 생기기 전 기록 */}
        {run.report.score === undefined && <Stat label={tr('페이스 지킴', "On pace")} value={`${run.report.compliance}`} unit={tr('점', "pts")} />}
        <View style={styles.row}>
          <Stat label={tr('오르막', "Uphill")} value={formatHeight(r.elevationGainM ?? 0, unit)} />
          <Stat label={tr('내리막', "Downhill")} value={r.elevationLossM === undefined ? '-' : formatHeight(r.elevationLossM, unit)} />
        </View>
        <ElevationChart track={run.track} />
        {r.splits && r.splits.length > 0 && (
          <View>
            <T w="heavy" size={19} style={styles.head}>{tr(`${r.splitUnit === 'mi' ? '1마일' : '1km'}마다`, `Every ${r.splitUnit === 'mi' ? 'mile' : 'km'}`)}</T>
            {r.splits.map((s, i) => <Line key={i} label={`${i + 1}${r.splitUnit ?? 'km'}`} value={formatPace(s)} />)}
          </View>
        )}
        <View>
          <T w="heavy" size={19} style={styles.head}>{tr('구간별', "By segment")}</T>
          {run.report.segments.map((s, i) => (
            <Line
              key={i} label={s.label} value={formatPace(s.actualPace, unit)} alert={!s.anyPace && Math.abs(s.deltaS) > 15}
              note={s.anyPace ? undefined : tr(`${s.hillTargetPace ? '언덕 반영 목표' : '목표'} ${formatPace(s.hillTargetPace ?? s.targetPace, unit)}`, `${s.hillTargetPace ? 'Hill-adjusted target' : 'Target'} ${formatPace(s.hillTargetPace ?? s.targetPace, unit)}`)}
            />
          ))}
        </View>
        {run.report.highlights.map((h, i) => <T key={i} w="semibold">{h}</T>)}
        <Button title={tr('기록 지우기', "Delete run")} onPress={remove} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 20, gap: 24 },
  row: { flexDirection: 'row', gap: 10 },
  head: { marginBottom: 8 },
});
