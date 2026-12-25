import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { ask } from '@/components/ask';
import { Section, SwitchRow, TextLink } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { appleAvailable, deleteAccount, describeUser, signInWithApple, signInWithOAuth, signOut, type OAuthProvider } from '@/lib/cloud/auth';
import { cloudEnabled } from '@/lib/cloud/supabase';
import { resetSync } from '@/lib/cloud/sync';
import { askCloudBackup } from '@/lib/cloud/ask-backup';
import { deleteMe } from '@/lib/friend';
import { CONTACT_EMAIL, LINKS } from '@/lib/links';
import { wipeLocal } from '@/lib/storage';
import { cloudSync, hydrate, refreshRecords, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const ago = (t?: number) => {
  if (!t) return '아직 안 함';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`;
};

/** 나 탭: 계정 · 클라우드 백업 · 계정 삭제 · 약관 링크 */
export function AccountSection() {
  const c = usePalette();
  const { session, settings, syncing, sync } = useApp();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void appleAvailable().then(setApple); }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('문제가 생겼어요', (e as Error).message); } finally { setBusy(false); }
  };

  const login = (p: 'apple' | OAuthProvider) => run(async () => {
    const ok = p === 'apple' ? await signInWithApple() : await signInWithOAuth(p);
    if (ok && !settings.cloudBackup) askCloudBackup();
  });

  const toggleBackup = (on: boolean) => {
    if (on) askCloudBackup();
    else Alert.alert('백업 끄기', '새 기록은 이 폰에만 저장돼요. 이미 올라간 기록은 계정을 삭제할 때 지워져요.', [
      { text: '취소', style: 'cancel' },
      { text: '끄기', onPress: () => void updateSettings({ cloudBackup: false }) },
    ]);
  };

  const askDelete = () => ask({
    title: '계정을 삭제할까요?', body: '계정과 서버에 올라간 러닝 기록이 모두 지워지고 되돌릴 수 없어요.', art: { pose: 'look' },
    acts: [
      { title: '안 지울래', kind: 'white' },
      { title: '계정만 삭제, 이 폰 기록은 남김', onPress: () => void doDelete(false) },
      { title: '이 폰 기록까지 전부 삭제', onPress: () => void doDelete(true) },
    ],
  });
  const doDelete = (wipe: boolean) => run(async () => {
    // 폰 기록을 지우면 비밀 키도 사라지므로, 친구 서버의 내 정보를 먼저 지운다.
    // 계정보다도 먼저 한다: 여기서 인터넷이 끊기면 처음부터 다시 할 수 있다 (계정이 먼저 지워지면 이 버튼도 사라진다)
    if (wipe && settings.friendId) {
      await deleteMe(settings.friendId);
      await updateSettings({ friendId: undefined, liveLink: undefined, friendLive: false });
    }
    await deleteAccount();
    if (wipe) { await wipeLocal(); await hydrate(); }
    await resetSync();
    await updateSettings({ cloudBackup: false });
    await refreshRecords();
    Alert.alert('삭제했어요', wipe ? '계정과 모든 기록을 지웠어요.' : '계정을 지웠어요. 이 폰의 기록은 그대로예요.');
  });

  return (
    <Section title="계정">
      {!cloudEnabled ? (
        <Muted>기록은 이 폰에만 저장돼요.</Muted>
      ) : !session ? (
        <>
          <Muted>로그인하면 러닝 기록을 백업해서 폰을 바꿔도 그대로 옮길 수 있어요. 로그인 안 해도 모든 기능을 쓸 수 있어요.</Muted>
          {apple && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={18}
              style={{ height: 56 }}
              onPress={() => void login('apple')}
            />
          )}
          <Button title="카카오로 계속하기" onPress={() => void login('kakao')} disabled={busy} style={{ backgroundColor: '#FEE500', minHeight: 56, borderRadius: 18 }} fg="#191919" />
          <Button title="구글로 계속하기" onPress={() => void login('google')} disabled={busy} style={{ minHeight: 56, borderRadius: 18 }} />
        </>
      ) : (
        <>
          <T w="heavy" size={18}>{describeUser(session)}</T>
          <SwitchRow title="클라우드 백업" about="GPS 경로까지 저장해요" value={settings.cloudBackup} onChange={toggleBackup} />
          {settings.cloudBackup && (
            <View style={styles.row}>
              {syncing ? <ActivityIndicator /> : null}
              <Muted style={{ flex: 1 }}>
                {syncing ? '동기화 중…' : sync.lastError ? `마지막 동기화 실패: ${sync.lastError}` : `마지막 동기화 ${ago(sync.lastSyncAt)}${sync.pending ? `, 보낼 기록 ${sync.pending}개` : ''}`}
              </Muted>
              <Pressable accessibilityRole="button" onPress={() => void cloudSync(true)} disabled={syncing}>
                <T w="heavy" color={c.accText}>지금 저장</T>
              </Pressable>
            </View>
          )}
          <Button title="로그아웃" onPress={() => void run(async () => { await signOut(); await resetSync(); })} disabled={busy} />
          <TextLink title="계정 삭제" onPress={askDelete} disabled={busy} style={{ alignSelf: 'flex-start' }} />
        </>
      )}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 14 }]}>
        <Link label="개인정보 처리방침" url={LINKS.privacy} />
        <Link label="위치기반서비스 이용약관" url={LINKS.location} />
        <Link label="이용약관" url={LINKS.terms} />
        {!!CONTACT_EMAIL && <Link label="문의하기" onPress={() => void Linking.openURL(`mailto:${CONTACT_EMAIL}`).catch(() => Alert.alert('문의하기', CONTACT_EMAIL))} />}
      </View>
    </Section>
  );
}

function Link({ label, url = '', onPress }: { label: string; url?: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress ?? (() => void WebBrowser.openBrowserAsync(url))}>
      <Muted size={13} style={{ textDecorationLine: 'underline' }}>{label}</Muted>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
