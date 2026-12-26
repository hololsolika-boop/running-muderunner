import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Scene } from '@/components/night';
import { TextLink } from '@/components/parts';
import { QrCode } from '@/components/qr-code';
import { QrScanner } from '@/components/qr-scanner';
import { Button, Muted, Segmented, T } from '@/components/ui';
import { addFriend, addUrl, loadMe, newInvite, parseFriendLink, type FriendId } from '@/lib/friend';
import { tellAdded } from '@/lib/friend-added';
import { captureSticker, saveStickerToPhotos } from '@/lib/share-sticker';
import { useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const CARD = { width: 280, height: 350 };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 내 QR 보여 주기와 친구 QR 찍기 */
export default function QrScreen() {
  const c = usePalette();
  const { settings } = useApp();
  const [tab, setTab] = useState<'mine' | 'scan'>('mine');
  const id = settings.friendId;
  if (!id) return <Redirect href="/friends" />;
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {tab === 'mine' && <Scene name="floor" />}
      <ScrollView contentContainerStyle={styles.wrap}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'mine', label: '내 QR' }, { value: 'scan', label: '친구 QR 찍기' }]} />
        {tab === 'mine' ? <Mine id={id} name={settings.nickname} icon={settings.icon} /> : <Scan id={id} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Mine({ id, name, icon }: { id: FriendId; name: string; icon?: string }) {
  const [invite, setInvite] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    let on = true;
    loadMe(id).then((m) => { if (on) setInvite(m.invite); }, (e: unknown) => { if (on) setError(message(e)); });
    return () => { on = false; };
  }, [id]);
  if (!invite) return <Muted>{error || 'QR 만드는 중…'}</Muted>;
  const url = addUrl(id.code, invite);

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', message(e)); } finally { setBusy(false); }
  };
  const save = () => run(async () => {
    if (!card.current) return;
    const ok = await saveStickerToPhotos(await captureSticker(card.current, CARD));
    Alert.alert(ok ? '사진에 저장했어요' : '사진 저장 권한이 필요해요', ok ? '인스타나 카톡에 올리면 찍은 사람이 바로 친구가 돼요.' : '설정에서 사진 추가를 허용해 주세요.');
  });
  const reset = () => Alert.alert('QR과 링크를 새로 만들까요?', '예전 QR과 링크로는 바로 친구가 될 수 없어요. 지금 친구들은 그대로예요.', [
    { text: '취소', style: 'cancel' },
    { text: '새로 만들기', onPress: () => void run(async () => setInvite((await newInvite(id)).invite)) },
  ]);

  return (
    <>
      <View ref={card} collapsable={false} style={styles.card}>
        <View style={styles.who}><Avatar icon={icon} code={id.code} size={40} /><T maxFontSizeMultiplier={1} w="heavy" size={22} color="#000000" numberOfLines={1}>{name}</T></View>
        <QrCode value={url} size={232} />
        <T maxFontSizeMultiplier={1} w="bold" size={14} color="#000000">찍으면 바로 친구, 미친런닝</T>
      </View>
      <T w="semibold" style={{ textAlign: 'center' }}>폰 기본 카메라로 찍어도 돼요. 찍은 사람은 수락 없이 바로 친구가 돼요.</T>
      <Button kind="go" title="친구 링크 보내기" disabled={busy} onPress={() => void run(() => Share.share({ message: `미친런닝에서 친구 하자. 링크만 열면 바로 친구야\n${url}` }))} />
      <Button kind="white" title="QR 그림 저장" disabled={busy} onPress={() => void save()} />
      <TextLink title="QR과 링크 새로 만들기" color="#ffffff" onPress={reset} style={{ alignSelf: 'center' }} />
    </>
  );
}

function Scan({ id }: { id: FriendId }) {
  const [note, setNote] = useState('');
  // 카메라는 같은 QR을 계속 보내므로 하나를 처리하는 동안과 방금 본 것은 무시한다
  const busy = useRef(false);
  const seen = useRef('');
  const read = async (text: string) => {
    if (busy.current || text === seen.current) return;
    busy.current = true;
    seen.current = text;
    const link = parseFriendLink(text);
    if (!link) setNote('친구 QR이 아니에요.');
    else {
      setNote('친구 추가하는 중…');
      try {
        tellAdded(await addFriend(id, link), () => router.back());
      } catch (e) {
        setNote(message(e));
        seen.current = ''; // 인터넷이 잠깐 끊긴 거면 다시 비추면 된다
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    busy.current = false;
  };
  return (
    <>
      <QrScanner onRead={(text) => void read(text)} />
      {!!note && <T w="bold" style={{ textAlign: 'center' }}>{note}</T>}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 14, paddingBottom: 40 },
  card: { ...CARD, alignSelf: 'center', backgroundColor: '#fff', borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 16 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
