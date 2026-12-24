import * as Clipboard from 'expo-clipboard';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CARD_WIDTH, CrowdCard } from '@/components/crowd-card';
import { Button, Card, Muted, T } from '@/components/ui';
import { createCrowdLink, crowdUrl, friendEnabled } from '@/lib/friend';
import { captureSticker, saveStickerToPhotos, shareStickerSheet } from '@/lib/share-sticker';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 인스타에 걸어 두는 링크를 만들고, 링크 스티커를 붙일 스토리 그림을 내보낸다 */
export default function InstaLinkScreen() {
  const c = usePalette();
  const { settings } = useApp();
  const [busy, setBusy] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const link = settings.crowd;
  const url = link ? crowdUrl(link) : '';

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('잠깐 문제가 생겼어요', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const create = () => run(async () => { await updateSettings({ crowd: await createCrowdLink() }); });
  const renew = () => Alert.alert('새 링크로 바꿀까요?', '지금 링크로 들어온 사람은 더 이상 내 러닝을 못 봐요. 인스타에 걸어 둔 링크도 새로 바꿔야 해요.', [
    { text: '취소', style: 'cancel' },
    { text: '바꾸기', style: 'destructive', onPress: create },
  ]);
  const copy = () => run(async () => {
    await Clipboard.setStringAsync(url);
    Alert.alert('링크를 복사했어요', '인스타에 붙여넣으면 돼요.');
  });
  const capture = () => {
    if (!card.current) throw new Error('그림이 아직 안 그려졌어요');
    return captureSticker(card.current, { width: CARD_WIDTH, height: (CARD_WIDTH * 16) / 9 });
  };
  const save = () => run(async () => {
    const ok = await saveStickerToPhotos(await capture());
    Alert.alert(ok ? '사진에 저장했어요' : '사진 저장 권한이 필요해요', ok ? '스토리에 올리고 가운데 칸에 링크 스티커를 붙이세요.' : '설정에서 사진 추가를 허용해 주세요.');
  });
  const share = () => run(async () => { await shareStickerSheet(await capture()); });

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        {!friendEnabled() ? <Muted>조종 서버가 아직 꺼져 있어요.</Muted> : !link ? (
          <>
            <T w="heavy" size={24}>내 페이스, 인스타에 맡기기</T>
            <Muted>링크를 하나 만들어 인스타에 걸어 두세요. 미친 페이스 룰렛을 뛸 때 링크를 열면, 들어온 사람들이 20초씩 투표해서 제일 많이 나온 쪽으로 내 페이스가 바뀌어요.</Muted>
            <Button kind="go" title={busy ? '만드는 중…' : '내 링크 만들기'} onPress={create} disabled={busy} />
          </>
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <T w="bold" size={17}>내 링크</T>
              <T selectable size={15}>{url.replace(/^https?:\/\//, '')}</T>
              <Button kind="go" title="링크 복사" onPress={copy} disabled={busy} />
            </Card>

            <Card style={{ gap: 10 }}>
              <T w="bold" size={17}>스토리에 올리기</T>
              <Muted>그림을 저장해서 스토리에 올린 뒤, 스티커에서 ‘링크’를 골라 복사한 주소를 붙여넣고 가운데 칸에 놓으세요.</Muted>
              <View style={styles.preview}><CrowdCard ref={card} name={settings.nickname} /></View>
              <View style={styles.row}>
                <Button style={{ flex: 1, backgroundColor: c.bg }} title="사진에 저장" onPress={save} disabled={busy} />
                <Button style={{ flex: 1, backgroundColor: c.bg }} title="공유" onPress={share} disabled={busy} />
              </View>
            </Card>

            <Card style={{ gap: 6 }}>
              <T w="bold" size={17}>프로필에 걸기</T>
              <Muted>인스타 프로필 편집 → 링크 → 외부 링크 추가에 붙여넣으세요. 한 번 걸어 두면 계속 써요.</Muted>
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.row}>
                <T style={{ flex: 1 }}>룰렛 시작하면 저절로 열기</T>
                <Switch value={settings.crowdAuto} onValueChange={(crowdAuto) => void updateSettings({ crowdAuto })} trackColor={{ true: c.acc }} />
              </View>
              <Muted>꺼 두면 러닝 화면의 ‘📣 인스타 링크 열기’를 누를 때만 열려요.</Muted>
              <T>보여 줄 이름</T>
              <TextInput
                value={settings.nickname}
                onChangeText={(nickname) => void updateSettings({ nickname: nickname.slice(0, 12) })}
                placeholder="예: 지훈"
                placeholderTextColor={c.mute}
                maxLength={12}
                style={[styles.input, { color: c.ink, borderColor: c.line }]}
              />
              <Muted>링크를 연 동안 이름, 기어, 페이스, 거리가 보여요. 위치와 지도는 안 보여요. 다만 지금 밖에서 뛰는 중이라는 건 누구나 알 수 있어요.</Muted>
            </Card>

            <Button title="새 링크로 바꾸기" onPress={renew} disabled={busy} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  preview: { alignItems: 'center', borderRadius: 14, overflow: 'hidden' },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
