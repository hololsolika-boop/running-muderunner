import { formatDistance, formatDuration, formatPace, GEAR_INFO, perUnit, type Plan } from '@mirun/pace-engine';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Muted, Num, T } from '@/components/ui';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** "4.2km · 약 30분" */
export function planSize(plan: Plan, unit: 'km' | 'mi' = 'km'): string {
  return `${formatDistance(plan.totalDistanceM, unit, 1)}${unit} · 약 ${Math.round(plan.estDurationS / 60)}분`;
}

/** 워밍업부터 쿨다운까지 구간 목록 */
export function Segments({ plan }: { plan: Plan }) {
  const c = usePalette();
  const unit = useApp().settings.profile.unit ?? 'km';
  return (
    <View>
      {plan.segments.map((s, i) => (
        <View key={i} style={[styles.seg, { borderTopColor: c.line }]}>
          <View style={{ flex: 1 }}>
            <T w="bold">{s.gear ? `${GEAR_INFO[s.gear].emoji} ${GEAR_INFO[s.gear].name}` : s.label}</T>
            <Muted>
              {s.durationS !== undefined ? formatDuration(s.durationS) : `${formatDistance(s.distanceM, unit)}${unit}`}
              {s.kind === 'jog' ? (s.durationS === undefined ? ' · 페이스 자유' : ' · 걸어도, 서 있어도 돼요') : ` · ±${Math.round(perUnit(s.tolerance, unit))}초`}
            </Muted>
          </View>
          {!(s.kind === 'jog' && s.durationS !== undefined) && <Num size={26}>{formatPace(s.pace, unit)}</Num>}
        </View>
      ))}
    </View>
  );
}

export function Reasons({ plan }: { plan: Plan }) {
  return (
    <Card>
      <T w="bold" size={15}>왜 이 페이스예요?</T>
      {plan.reasons.map((r, i) => <T key={i} size={15} style={{ marginTop: 6 }}>· {r.text}</T>)}
    </Card>
  );
}

/** 구간이 길어도 안 내려가도 되게 화면 아래에 붙어 있는 시작 버튼. side는 왼쪽에 붙는 작은 버튼 */
export function StartBar({ title, disabled, onPress, side }: { title: string; disabled?: boolean; onPress: () => void; side?: ReactNode }) {
  const c = usePalette();
  return (
    <View style={[styles.bar, { backgroundColor: c.bg }]}>
      <View style={styles.go}>
        {side}
        <Button kind="go" title={title} disabled={disabled} onPress={onPress} style={{ flex: 1 }} />
      </View>
      <Muted size={12} style={{ textAlign: 'center' }}>운동 가이드예요. 몸이 이상하면 바로 멈추세요.</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, gap: 4 },
  go: { flexDirection: 'row', gap: 10 },
});
