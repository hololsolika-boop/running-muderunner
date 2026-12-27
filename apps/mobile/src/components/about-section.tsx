import { tr } from '@/lib/lang';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { ask } from '@/components/ask';
import { Section, TextLink } from '@/components/parts';
import { Muted } from '@/components/ui';
import { deleteMe } from '@/lib/friend';
import { CONTACT_EMAIL, LINKS } from '@/lib/links';
import { wipeLocal } from '@/lib/storage';
import { getApp, hydrate } from '@/lib/store';

/** 나 탭 맨 아래: 기록이 어디 있는지, 전부 지우기, 약관과 문의 */
export function AboutSection() {
  const wipe = async () => {
    try {
      // 폰을 지우면 비밀 키도 사라지므로, 친구 서버의 내 정보를 먼저 지운다. 인터넷이 끊기면 처음부터 다시 할 수 있다
      const { friendId } = getApp().settings;
      if (friendId) await deleteMe(friendId);
      await wipeLocal();
      await hydrate();
    } catch (e) {
      Alert.alert(tr('못 지웠어요', "Couldn't delete"), e instanceof Error ? e.message : String(e));
    }
  };
  const askWipe = () => ask({
    title: tr('전부 지울까요?', "Delete everything?"), body: tr('이 폰의 러닝 기록과 설정, 친구와 링크가 모두 지워지고 되돌릴 수 없어요.', "Every run, setting, friend and link on this phone will be deleted. This can't be undone."), art: { pose: 'look' },
    acts: [{ title: tr('안 지울래', "Keep it"), kind: 'white' }, { title: tr('전부 지우기', "Delete everything"), onPress: () => void wipe() }],
  });

  return (
    <Section title={tr('내 기록과 약관', "My data and terms")}>
      <Muted>{tr('러닝 기록과 경로는 이 폰에만 저장돼요. 앱을 지우면 같이 사라져요.', "Your runs and routes are stored only on this phone. Delete the app and they go with it.")}</Muted>
      <TextLink title={tr('내 기록과 정보 전부 지우기', "Delete all my runs and info")} onPress={askWipe} style={{ alignSelf: 'flex-start' }} />
      <View style={styles.links}>
        <Link label={tr('개인정보 처리방침', "Privacy Policy")} url={LINKS.privacy} />
        <Link label={tr('위치정보 이용 안내', "How we use location")} url={LINKS.location} />
        <Link label={tr('이용약관', "Terms of Use")} url={LINKS.terms} />
        {!!CONTACT_EMAIL && <Link label={tr('문의하기', "Contact us")} onPress={() => void Linking.openURL(`mailto:${CONTACT_EMAIL}`).catch(() => Alert.alert(tr('문의하기', "Contact us"), CONTACT_EMAIL))} />}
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
  links: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 },
});
