import { tr } from '@/lib/lang';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { TextLink } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { LINKS } from '@/lib/links';
import { AGREEMENT } from '@/lib/storage';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const ITEMS = [
  { id: 'age', title: tr('만 14세 이상이에요', "I'm 14 or older"), about: tr('만 14세 미만은 아직 쓸 수 없어요.', "MIRUN isn't available to anyone under 14 yet.") },
  { id: 'location', title: tr('위치를 이렇게 쓰는 데 동의해요', "I agree to this use of my location"), about: tr('달리는 동안 GPS로 거리와 경로를 재요. 위치와 경로는 이 폰에만 저장하고 서버로 안 보내요.', "We use GPS to measure your distance and route while you run. Your location and route stay on this phone and are never sent to a server."), url: LINKS.location },
  { id: 'terms', title: tr('이용약관에 동의해요', "I agree to the Terms of Use"), url: LINKS.terms },
  { id: 'privacy', title: tr('개인정보 처리방침을 확인했어요', "I've read the Privacy Policy"), url: LINKS.privacy },
] as const;
type Id = (typeof ITEMS)[number]['id'];

/** 맨 처음 한 번, 시작 화면과 프로필보다 먼저: 나이 확인과 약관 동의. 전부 눌러야 시작할 수 있다 */
export function Consent() {
  const { settings } = useApp();
  return settings.agreed?.version === AGREEMENT ? null : <Form />;
}

function Form() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const [on, setOn] = useState<readonly Id[]>([]);
  const all = on.length === ITEMS.length;
  const start = () => void updateSettings({ agreed: { version: AGREEMENT, at: Date.now() } });

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 36 }]}>
        <T w="heavy" size={34} style={{ letterSpacing: -1 }}>{tr('뛰기 전에\n확인할 게 있어요', "A few things\nbefore you run")}</T>
        <Check big title={tr('모두 확인하고 동의해요', "I've checked everything and agree")} on={all} onPress={() => setOn(all ? [] : ITEMS.map((i) => i.id))} />
        <View>
          {ITEMS.map((i) => (
            <View key={i.id} style={[styles.item, { borderTopColor: c.line }]}>
              <Check title={i.title} about={'about' in i ? i.about : undefined} on={on.includes(i.id)} onPress={() => setOn(on.includes(i.id) ? on.filter((x) => x !== i.id) : [...on, i.id])} />
              {'url' in i && <TextLink title={tr('보기', "View")} onPress={() => void WebBrowser.openBrowserAsync(i.url)} />}
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
        <Button kind="go" title={tr('시작하기', "Get started")} onPress={start} disabled={!all} />
      </View>
    </View>
  );
}

function Check({ title, about, on, onPress, big }: { title: string; about?: string; on: boolean; onPress: () => void; big?: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={about ? `${title}. ${about}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.check, big && [styles.big, { backgroundColor: c.card }], { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.box, { backgroundColor: on ? c.sup : 'transparent', borderColor: on ? c.sup : '#6e6e6e' }]}>
        {on && <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c.onAcc} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"><Path d="m5 12.5 5 5 9-11" /></Svg>}
      </View>
      <View style={{ flex: 1 }}>
        <T w="heavy" size={big ? 18 : 16}>{title}</T>
        {!!about && <Muted>{about}</Muted>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingBottom: 24, gap: 24 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: StyleSheet.hairlineWidth },
  check: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 12 },
  big: { borderRadius: 18, paddingHorizontal: 16, minHeight: 68 },
  box: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  foot: { paddingHorizontal: 20, paddingTop: 10 },
});
