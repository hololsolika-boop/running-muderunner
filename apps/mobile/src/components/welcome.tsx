import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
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
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: c.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.head}>
        <T w="heavy" size={40}>미친런닝</T>
        <Muted>가입하면 폰을 바꿔도 러닝 기록이 따라와요</Muted>
      </View>
      <View style={styles.buttons}>
        {apple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={14}
            style={{ height: 48 }}
            onPress={() => void login('apple')}
          />
        )}
        <Button title="구글로 계속하기" onPress={() => void login('google')} disabled={busy} />
        <Pressable accessibilityRole="button" onPress={done} disabled={busy} style={styles.skip}>
          <Muted style={{ textDecorationLine: 'underline' }}>가입 없이 시작하기</Muted>
        </Pressable>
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
  wrap: { paddingHorizontal: 24, justifyContent: 'space-between' },
  head: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttons: { gap: 10 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
});
