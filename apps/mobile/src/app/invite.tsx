import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CARD_WIDTH, InviteCard } from '@/components/invite-card';
import { Button, Card, Muted, T } from '@/components/ui';
import { liveUrl } from '@/lib/friend';
import { captureSticker, saveStickerToPhotos } from '@/lib/share-sticker';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 내 링크를 인스타·카톡에 올리기 */
export default function InviteScreen() {
  const c = usePalette();
  const { settings } = useApp();
  const [busy, setBusy] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const code = settings.friendId?.code;
  if (!code) return <Redirect href="/friends" />;
  const url = liveUrl(code);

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
  const share = () => run(async () => { await Share.share({ message: `내 러닝 페이스, 네가 바꿔 봐. 앱 없이 바로 돼\n${url}` }); });

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Card style={{ gap: 10 }}>
          <T w="bold" size={17}>페이스 바꾸기 링크</T>
          <T selectable>{url.replace(/^https?:\/\//, '')}</T>
          <Button kind="go" title="링크 보내기" onPress={share} disabled={busy} />
          <Button style={{ backgroundColor: c.bg }} title="링크 복사" onPress={copy} disabled={busy} />
          <Muted>주소는 안 바뀌어요. ‘방해받으며 뛰기’로 뛰는 동안에만 바꿀 수 있고 지금 뛰는 동네(예: 강남구 역삼동)도 보여요. 그 밖에는 ‘지금은 안 뛰는 중’으로 보여요. 친구 코드는 {code}예요.</Muted>
        </Card>
        <Card style={{ gap: 10 }}>
          <T w="bold" size={17}>인스타에 올리기</T>
          <Muted>프로필: 프로필 편집 → 링크에 붙여넣기.{'\n'}스토리: 아래 그림을 올리고, 스티커에서 ‘링크’를 골라 가운데 칸에 놓기.</Muted>
          <View style={styles.preview}><InviteCard ref={card} name={settings.nickname} /></View>
          <Button style={{ backgroundColor: c.bg }} title="그림 저장" onPress={save} disabled={busy} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  preview: { alignItems: 'center' },
});
