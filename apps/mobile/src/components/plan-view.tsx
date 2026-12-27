import { tr } from '@/lib/lang';
import { formatDistance, formatDuration, formatPace, GEAR_INFO, perUnit, type Plan } from '@mirun/pace-engine';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Muted, Num, T } from '@/components/ui';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 워밍업부터 쿨다운까지 구간 목록. 왼쪽 막대가 길수록 힘든 구간이고, 하늘색은 쉬는 구간이다 */
export function Segments({ plan }: { plan: Plan }) {
  const c = usePalette();
  const unit = useApp().settings.profile.unit ?? 'km';
  return (
    <View>
      {plan.segments.map((s, i) => {
        const size = s.durationS !== undefined ? formatDuration(s.durationS) : `${formatDistance(s.distanceM, unit)}${unit}`;
        const note = s.kind !== 'jog' ? tr(`±${Math.round(perUnit(s.tolerance, unit))}초`, `±${Math.round(perUnit(s.tolerance, unit))}s`) : s.durationS === undefined ? tr('페이스 자유', "Any pace") : tr('걸어도, 서 있어도 돼요', "Walk or stand, your call");
        const [height, color] = s.kind === 'work' ? [46, c.acc] : s.kind === 'jog' ? [14, c.sup] : s.kind === 'warmup' || s.kind === 'cooldown' ? [20, c.ink] : [30, c.ink];
        return (
          <View key={i} style={[styles.seg, { borderTopColor: c.line }]}>
            <View style={{ width: 8, height, borderRadius: 4, backgroundColor: color }} />
            <View style={{ flex: 1 }}>
              <T w="heavy" size={17} style={{ letterSpacing: -0.3 }}>{s.gear ? GEAR_INFO[s.gear].name : s.label}</T>
              <Muted>{size}, {note}</Muted>
            </View>
            {!(s.kind === 'jog' && s.durationS !== undefined) && <Num size={32}>{formatPace(s.pace, unit)}</Num>}
          </View>
        );
      })}
    </View>
  );
}

export function Reasons({ plan }: { plan: Plan }) {
  if (!plan.reasons.length) return null;
  return (
    <View style={{ gap: 6, marginTop: 10 }}>
      <T w="heavy" size={19}>{plan.type === 'rest' ? tr('왜 쉬어요?', "Why rest?") : tr('왜 이 페이스예요?', "Why this pace?")}</T>
      {plan.reasons.map((r, i) => <T key={i} w="semibold">{r.text}</T>)}
    </View>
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
      <Muted size={12} style={{ textAlign: 'center' }}>{tr('운동 가이드예요. 몸이 이상하면 바로 멈추세요.', "This is general exercise guidance. Stop right away if something feels wrong.")}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 66, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  bar: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, gap: 4 },
  go: { flexDirection: 'row', gap: 10 },
});
