import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ask } from '@/components/ask';
import { CARD_WIDTH, InviteCard } from '@/components/invite-card';
import { TextLink } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { liveUrl, newLive } from '@/lib/friend';
import { captureSticker, saveStickerToPhotos } from '@/lib/share-sticker';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 내 링크를 인스타·카톡에 올리기 */
export default function InviteScreen() {
  const c = usePalette();
  const { settings } = useApp();
  const [busy, setBusy] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const id = settings.friendId;
  if (!id) return <Redirect href="/friends" />;
  const { code } = id;
  const url = liveUrl(code, settings.liveLink);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const copy = () => run(async () => {
    await Clipboard.setStringAsync(url);
    Alert.alert('링크를 복사했어요', '인스타에 붙여넣으면 돼요.');
  });
  const save = () => run(async () => {
    if (!card.current) throw new Error('그림이 아직 안 그려졌어요');
    const ok = await saveStickerToPhotos(await captureSticker(card.current, { width: CARD_WIDTH, height: (CARD_WIDTH * 16) / 9 }));
    Alert.alert(ok ? '사진에 저장했어요' : '사진 저장 권한이 필요해요', ok ? '스토리에 올리고 가운데 칸에 링크 스티커를 붙이세요.' : '설정에서 사진 추가를 허용해 주세요.');
  });
  const reset = () => ask({
    title: '방해 링크를 새로 만들까요?', art: { pose: 'look' },
    body: '예전 링크는 바로 안 열리고, 지금 들어와 있는 사람도 나가요. 인스타에 올려 둔 링크가 있으면 새 링크로 바꿔 주세요. 친구는 그대로예요.',
    acts: [
      { title: '새로 만들기', onPress: () => void run(async () => {
        await updateSettings({ liveLink: (await newLive(id)).live });
        Alert.alert('새로 만들었어요', '이제 예전 링크로는 아무도 못 들어와요.');
      }) },
      { title: '취소', kind: 'white' },
    ],
  });
  const share = () => run(async () => { await Share.share({ message: `내 러닝 페이스, 네가 바꿔 봐. 앱 없이 바로 돼\n${url}` }); });

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <T w="heavy" size={32} style={{ letterSpacing: -1.5 }}>{'내 페이스를 바꿀\n사람을 불러요'}</T>
        <View style={[styles.url, { backgroundColor: c.card }]}><T selectable size={17} w="semibold">{url.replace(/^https?:\/\//, '')}</T></View>
        <Button kind="go" title="링크 보내기" onPress={share} disabled={busy} />
        <Button kind="white" title="링크 복사" onPress={copy} disabled={busy} />
        <Muted>주소는 새로 만들기 전까지 그대로예요. ‘페이스 방해받기’를 켜고 뛰는 동안에만 바꿀 수 있고 지금 뛰는 동네(예: 강남구 역삼동)도 보여요. 그 밖에는 ‘지금은 안 뛰는 중’으로 보여요. 친구 코드는 {code}예요.</Muted>
        <TextLink title="링크 새로 만들기" onPress={reset} disabled={busy} style={{ alignSelf: 'flex-start' }} />
        <T w="heavy" size={22} style={{ marginTop: 16 }}>인스타에 올리기</T>
        <T w="semibold">{'프로필: 프로필 편집 → 링크에 붙여넣기.\n스토리: 아래 그림을 올리고, 스티커에서 ‘링크’를 골라 점선 칸에 놓기.'}</T>
        <View style={styles.preview}><InviteCard ref={card} name={settings.nickname} icon={settings.icon} code={code} /></View>
        <Button kind="white" title="그림 저장" onPress={save} disabled={busy} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, paddingBottom: 40 },
  url: { borderRadius: 16, paddingHorizontal: 18, paddingVertical: 16 },
  preview: { alignItems: 'center', marginVertical: 6 },
});
