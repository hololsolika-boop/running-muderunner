import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Fade, Logo, Scene } from '@/components/night';
import { TextLink } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { askCloudBackup } from '@/lib/cloud/ask-backup';
import { appleAvailable, signInWithApple, signInWithOAuth } from '@/lib/cloud/auth';
import { cloudEnabled } from '@/lib/cloud/supabase';
import { LINKS } from '@/lib/links';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/**
 * 처음 켰을 때 한 번 뜨는 가입 화면: 애플 · 구글 · 가입 없이 시작.
 * 가입 없이도 쓸 수 있어야 해서(App Store 5.1.1(v)) 건너뛰기를 꼭 둔다.
 * 클라우드 키가 없으면 로그인할 수 없으므로 띄우지 않는다.
 */
export function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { session, settings } = useApp();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void appleAvailable().then(setApple); }, []);

  if (!cloudEnabled || session || settings.welcomed) return null;

  const done = () => void updateSettings({ welcomed: true });

  const login = async (provider: 'apple' | 'google') => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = provider === 'apple' ? await signInWithApple() : await signInWithOAuth(provider);
      if (ok) {
        done();
        askCloudBackup();
      }
    } catch (e) {
      Alert.alert('문제가 생겼어요', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      {/* 한글 이름은 그림 속 트랙에 칠해져 있고, 그 위에 로고를 얹는다 */}
      <View accessible accessibilityLabel="미친런닝" style={{ height: height * 0.7 }}>
        <Scene name="painted" />
        <Logo width={Math.min(312, Math.round(width * 0.8))} style={{ position: 'absolute', alignSelf: 'center', top: insets.top + 8 }} />
        <Fade style={{ top: '62%', bottom: 0 }} />
      </View>
      <View style={[styles.buttons, { paddingBottom: insets.bottom + 8 }]}>
        <T w="semibold" style={{ textAlign: 'center', marginBottom: 6 }}>가입하면 폰을 바꿔도 기록이 따라와요</T>
        {apple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={18}
            style={{ height: 58 }}
            onPress={() => void login('apple')}
          />
        )}
        <Button kind="dark" title="Google로 계속하기" onPress={() => void login('google')} disabled={busy} />
        <TextLink title="가입 없이 시작하기" size={16} color={c.ink} onPress={done} disabled={busy} style={{ alignSelf: 'center' }} />
        <View style={styles.links}>
          <Link label="개인정보 처리방침" url={LINKS.privacy} />
          <Link label="위치기반서비스 이용약관" url={LINKS.location} />
          <Link label="이용약관" url={LINKS.terms} />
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
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
});
