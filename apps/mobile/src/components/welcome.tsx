import { tr } from '@/lib/lang';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fade, Logo, Scene } from '@/components/night';
import { Button, Muted, T } from '@/components/ui';
import { LINKS } from '@/lib/links';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 처음 켰을 때 한 번 뜨는 시작 화면. 가입도 로그인도 없다 */
export function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { settings } = useApp();
  if (settings.welcomed) return null;

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      {/* 한글 이름은 그림 속 트랙에 칠해져 있고, 그 위에 로고를 얹는다 */}
      <View accessible accessibilityLabel={tr('미친런닝', "MIRUN")} style={{ height: height * 0.76 }}>
        <Scene name="painted" />
        <Logo width={Math.min(312, Math.round(width * 0.8))} style={{ position: 'absolute', alignSelf: 'center', top: insets.top + 8 }} />
        <Fade style={{ top: '62%', bottom: 0 }} />
      </View>
      <View style={[styles.buttons, { paddingBottom: insets.bottom + 12 }]}>
        <T w="semibold" style={{ textAlign: 'center', marginBottom: 6 }}>{tr('가입 없이 바로 뛰어요. 기록은 이 폰에만 저장돼요.', "No sign-up, just run. Your runs stay on this phone.")}</T>
        <Button kind="go" title={tr('시작하기', "Get started")} onPress={() => void updateSettings({ welcomed: true })} />
        <View style={styles.links}>
          <Link label={tr('개인정보 처리방침', "Privacy Policy")} url={LINKS.privacy} />
          <Link label={tr('위치정보 이용 안내', "How we use location")} url={LINKS.location} />
          <Link label={tr('이용약관', "Terms of Use")} url={LINKS.terms} />
        </View>
      </View>
    </View>
  );
}

function Link({ label, url }: { label: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(url)}>
      <Muted size={12} style={{ textDecorationLine: 'underline' }}>{label}</Muted>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  buttons: { position: 'absolute', left: 20, right: 20, bottom: 0, gap: 8 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 12 },
});
