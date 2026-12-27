import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';

import { font, usePalette } from '@/lib/theme';

type Weight = 'regular' | 'semibold' | 'bold' | 'heavy';

/** 폰의 글자 크기를 크게 해 둔 사람도 버튼이 화면 밖으로 안 밀리게, 커지는 데 한도를 둔다 */
const MAX_SCALE = 1.3;

export function T({ w = 'regular', size = 16, color, style, ...rest }: TextProps & { w?: Weight; size?: number; color?: string }) {
  const c = usePalette();
  return <Text maxFontSizeMultiplier={MAX_SCALE} {...rest} style={[{ fontFamily: font[w], fontSize: size, color: color ?? c.ink, lineHeight: Math.round(size * 1.4) }, style]} />;
}

/** 기울어진 숫자는 오른쪽 끝이 글자 칸 밖으로 나가서 잘린다. 칸만 넓히고 바깥 여백을 그만큼 빼서 자리는 그대로 둔다 */
export function slant(size: number, letterSpacing = 0) {
  const room = Math.ceil(size * 0.07 + Math.max(0, -letterSpacing));
  return { paddingRight: room, marginRight: -room };
}

/** 숫자: 페이스·거리·시간 */
export function Num({ size = 44, color, style, children }: { size?: number; color?: string; style?: StyleProp<TextStyle>; children: ReactNode }) {
  const c = usePalette();
  const spacing = StyleSheet.flatten(style)?.letterSpacing;
  return (
    <Text style={[slant(size, typeof spacing === 'number' ? spacing : -0.3), { fontFamily: font.num, fontSize: size, color: color ?? c.ink, lineHeight: Math.round(size * 1.02), letterSpacing: -0.3 }, style]} numberOfLines={1} maxFontSizeMultiplier={1}>
      {children}
    </Text>
  );
}

export function Muted(props: TextProps & { size?: number }) {
  const c = usePalette();
  return <T size={14} color={c.mute} {...props} />;
}

type Kind = 'go' | 'white' | 'dark' | 'plain' | 'sup' | 'danger';

/** 아래에 두께가 있어서 누르면 쑥 들어가는 버튼: go(주황, 화면마다 하나), white, dark. 나머지는 납작하다 */
export function Button({ title, onPress, kind = 'plain', disabled, style, fg: fgOverride, icon, label }: {
  title: string; onPress: () => void; kind?: Kind; disabled?: boolean; style?: StyleProp<ViewStyle>; fg?: string; icon?: ReactNode; /** 화면 읽기 프로그램이 읽을 말 */ label?: string;
}) {
  const c = usePalette();
  const [bg, edge, ink] = ({
    go: [c.acc, c.accEdge, c.onAcc], white: ['#ffffff', '#8c8c8c', '#000000'], dark: ['#383838', '#1c1c1c', c.ink],
    sup: [c.sup, null, c.onAcc], plain: ['#2a2a2a', null, c.ink], danger: ['#2a2a2a', null, c.ink],
  } as const)[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed && !edge ? 0.7 : 1, minHeight: edge ? 60 : 50, borderRadius: edge ? 18 : 14 },
        edge && { marginBottom: EDGE, boxShadow: pressed ? `0px 0px 0px ${edge}` : `0px ${EDGE}px 0px ${edge}`, transform: [{ translateY: pressed ? EDGE : 0 }] },
        style,
      ]}>
      {icon}
      <T w={edge ? 'heavy' : 'bold'} size={edge ? 20 : 16} color={fgOverride ?? ink} style={edge ? { letterSpacing: -0.4 } : undefined}>{title}</T>
    </Pressable>
  );
}
const EDGE = 6;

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
            style={[styles.segItem, on && { backgroundColor: '#ffffff' }, o.disabled && { opacity: 0.4 }]}>
            <T w="heavy" size={15} color={on ? '#000000' : '#d0d0d0'} numberOfLines={1} adjustsFontSizeToFit>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', borderRadius: 16, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
