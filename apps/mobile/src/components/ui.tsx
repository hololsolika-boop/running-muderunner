import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';

import { font, usePalette } from '@/lib/theme';

type Weight = 'regular' | 'semibold' | 'bold' | 'heavy';

export function T({ w = 'regular', size = 16, color, style, ...rest }: TextProps & { w?: Weight; size?: number; color?: string }) {
  const c = usePalette();
  return <Text {...rest} style={[{ fontFamily: font[w], fontSize: size, color: color ?? c.ink, lineHeight: Math.round(size * 1.4) }, style]} />;
}

/** 숫자: 페이스·거리·시간 */
export function Num({ size = 44, color, style, children }: { size?: number; color?: string; style?: StyleProp<TextStyle>; children: ReactNode }) {
  const c = usePalette();
  return (
    <Text style={[{ fontFamily: font.num, fontSize: size, color: color ?? c.ink, lineHeight: Math.round(size * 1.02), letterSpacing: -0.3 }, style]} numberOfLines={1}>
      {children}
    </Text>
  );
}

export function Muted(props: TextProps & { size?: number }) {
  const c = usePalette();
  return <T size={14} color={c.mute} {...props} />;
}

export function Button({ title, onPress, kind = 'plain', disabled, style, fg: fgOverride }: {
  title: string; onPress: () => void; kind?: 'go' | 'plain' | 'sup' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle>; fg?: string;
}) {
  const c = usePalette();
  const bg = kind === 'go' ? c.acc : kind === 'sup' ? c.sup : c.card;
  const fg = fgOverride ?? (kind === 'plain' ? c.ink : c.onAcc);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, minHeight: kind === 'go' ? 58 : 48 }, style]}>
      <T w="bold" size={kind === 'go' ? 18 : 16} color={fg}>{title}</T>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = usePalette();
  return <View style={[{ backgroundColor: c.card, borderRadius: 18, padding: 16 }, style]}>{children}</View>;
}

export function Tag({ children, alt }: { children: ReactNode; alt?: boolean }) {
  const c = usePalette();
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: alt ? c.sup : c.acc, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
      <T w="bold" size={13} color={c.onAcc}>{children}</T>
    </View>
  );
}

/** 여러 개 중 하나 고르기 */
export function Segmented<V extends string | number>({ value, options, onChange }: {
  value: V; options: { value: V; label: string; disabled?: boolean }[]; onChange: (v: V) => void;
}) {
  const c = usePalette();
  return (
    <View style={[styles.seg, { backgroundColor: c.card }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled: o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, on && { backgroundColor: c.bg }, o.disabled && { opacity: 0.4 }]}>
            <T w={on ? 'bold' : 'semibold'} size={15} color={on ? c.acc : c.mute}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { borderRadius: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
