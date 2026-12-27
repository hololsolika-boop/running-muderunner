import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { Muted, Num, T } from '@/components/ui';
import { font, usePalette } from '@/lib/theme';

/** 여러 화면이 같이 쓰는 작은 부품들 */

/** 얇은 선으로 나뉜 묶음 */
export function Section({ title, children, first }: { title: string; children: ReactNode; /** 맨 위라 선이 없다 */ first?: boolean }) {
  const c = usePalette();
  return (
    <View style={[styles.section, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <T w="heavy" size={21} style={{ letterSpacing: -0.6 }}>{title}</T>
      {children}
    </View>
  );
}

export function SwitchRow({ title, about, value, onChange }: { title: string; about?: string; value: boolean; onChange: (on: boolean) => void }) {
  const c = usePalette();
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <T w="heavy" size={16}>{title}</T>
        {!!about && <Muted>{about}</Muted>}
      </View>
      <Switch accessibilityLabel={title} value={value} onValueChange={onChange} trackColor={{ true: c.acc }} />
    </View>
  );
}

export function Field({ style, ...props }: ComponentProps<typeof TextInput>) {
  const c = usePalette();
  return <TextInput placeholderTextColor={c.mute} {...props} style={[styles.field, { color: c.ink, backgroundColor: c.bg }, style]} />;
}

/** 밑줄 친 작은 버튼 */
export function TextLink({ title, onPress, size = 14, color, disabled, style }: { title: string; onPress: () => void; size?: number; color?: string; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }, style]}>
      <T size={size} color={color ?? c.mute} style={{ textDecorationLine: 'underline' }}>{title}</T>
    </Pressable>
  );
}

/** 큰 숫자와 단위 */
export function Big({ value, unit, size, color }: { value: string; unit?: string; size: number; color?: string }) {
  return (
    <View style={styles.big}>
      <Num size={size} color={color}>{value}</Num>
      {!!unit && <Num size={Math.max(17, Math.round(size * 0.36))} color={color}>{unit}</Num>}
    </View>
  );
}

/** 이름표 달린 숫자. 단위는 한글일 수 있어서 글자 글꼴로 */
export function Stat({ label, value, unit, size = 38, style }: { label: string; value: string; unit?: string; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1 }, style]}>
      <Muted>{label}</Muted>
      <View style={[styles.big, { gap: 3 }]}>
        <Num size={size}>{value}</Num>
        {!!unit && <T size={15} w="semibold">{unit}</T>}
      </View>
    </View>
  );
}

/** 왼쪽에 이름, 오른쪽에 숫자가 있는 한 줄 */
export function Line({ label, note, value, alert }: { label: string; note?: string; value: string; alert?: boolean }) {
  const c = usePalette();
  return (
    <View style={[styles.line, { borderTopColor: c.line }]}>
      <T w="semibold" numberOfLines={1} style={{ flex: 1 }}>{label}</T>
      {!!note && <Muted>{note}</Muted>}
      <Num size={28} color={alert ? c.accText : c.ink}>{value}</Num>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12, paddingVertical: 24 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52 },
  field: { fontFamily: font.heavy, fontSize: 19, minHeight: 56, borderRadius: 14, borderWidth: 2, borderColor: '#6e6e6e', paddingHorizontal: 16, paddingVertical: 10 },
  link: { minHeight: 44, justifyContent: 'center' },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth },
});
