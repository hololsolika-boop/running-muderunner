import { tr } from '@/lib/lang';
import { formatPace, INTERVAL, unitM, type IntervalSetup, type Unit } from '@mirun/pace-engine';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SwitchRow } from '@/components/parts';
import { Muted, Num, T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

const restText = (s: number) => (s < 60 ? tr(`${s}초`, `${s}s`) : tr(`${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`, `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}`));

/** 인터벌런에서 직접 정하는 것: 뛰는 거리, 쉬는 시간, 횟수, 페이스, 워밍업 */
export function IntervalSetupCard({ setup, pace, unit, onChange }: { setup: IntervalSetup; /** 지금 플랜의 뛰는 페이스(초/km) */ pace: number; unit: Unit; onChange: (s: IntervalSetup) => void }) {
  const c = usePalette();
  const step = (k: 'distM' | 'restS' | 'reps', by: number) => {
    const { min, max, step: size } = INTERVAL[k];
    onChange({ ...setup, [k]: Math.min(max, Math.max(min, setup[k] + by * size)) });
  };
  const stepPace = (by: number) => {
    const per = unitM(unit) / 1000;
    const { min, max, step: size } = INTERVAL.pace;
    const next = (Math.round((pace * per) / size) + by) * size / per;
    onChange({ ...setup, pace: Math.min(max, Math.max(min, next)) });
  };
  return (
    <View>
      <Row label={tr('뛰는 거리', "Run distance")} value={`${setup.distM}m`} onStep={(by) => step('distM', by)} />
      <Row label={tr('쉬는 시간', "Rest")} value={restText(setup.restS)} onStep={(by) => step('restS', by)} />
      <Row label={tr('횟수', "Reps")} value={tr(`${setup.reps}번`, `${setup.reps}x`)} onStep={(by) => step('reps', by)} />
      <Row label={tr('뛰는 페이스', "Run pace")} value={formatPace(pace, unit)} onStep={stepPace} />
      {setup.pace === undefined ? <Muted size={13}>{tr('페이스는 내 기록에 맞춰 뒀어요. 바꿔도 돼요.', "Pace is matched to your past runs. Change it if you like.")}</Muted> : (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onChange({ ...setup, pace: undefined })} style={{ alignSelf: 'flex-start' }}>
          <Muted size={13} style={{ textDecorationLine: 'underline' }}>{tr('페이스를 내 기록에 맞추기', "Match pace to my past runs")}</Muted>
        </Pressable>
      )}
      <View style={[styles.row, { borderTopColor: c.line, marginTop: 8 }]}>
        <View style={{ flex: 1 }}><SwitchRow title={tr('워밍업이랑 쿨다운 넣기', "Add warm-up and cool-down")} value={setup.warm} onChange={(warm) => onChange({ ...setup, warm })} /></View>
      </View>
      {!setup.warm && <Muted size={13}>{tr('바로 빨리 뛰면 다치기 쉬워요. 이미 몸을 풀었을 때만 꺼요.', "Going fast from a cold start is an easy way to get hurt. Only turn this off if you're already warmed up.")}</Muted>}
    </View>
  );
}

function Row({ label, value, onStep }: { label: string; value: string; onStep: (by: 1 | -1) => void }) {
  const c = usePalette();
  const round = (by: 1 | -1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={tr(`${label} ${by > 0 ? '늘리기' : '줄이기'}`, `${by > 0 ? 'Increase' : 'Decrease'} ${label}`)} hitSlop={4} onPress={() => onStep(by)} style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={by > 0 ? 'plus' : 'minus'} size={24} color="#000000" width={3.4} />
    </Pressable>
  );
  return (
    <View style={[styles.row, { borderTopColor: c.line }]}>
      <T w="heavy" size={17} style={{ flex: 1 }}>{label}</T>
      {round(-1)}
      {/[가-힣]/.test(value) ? <T w="heavy" size={20} style={styles.value}>{value}</T> : <Num size={34} style={styles.value}>{value}</Num>}
      {round(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 66, borderTopWidth: StyleSheet.hairlineWidth },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  value: { width: 104, textAlign: 'center' },
});
