import type { AreaLevel } from '@mirun/pace-engine';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Muted, Segmented, T, Tag } from '@/components/ui';
import {
  addFriend, addUrl, deleteMe, hideSuggestion, loadMe, loadSuggestions, lookUp, parseFriendLink, register, removeFriend, rename, setSuggest,
  type FriendId, type FriendInfo, type FriendLink, type MeInfo, type Suggestion,
} from '@/lib/friend';
import { tellAdded } from '@/lib/friend-added';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const REFRESH_MS = 30_000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function Friends() {
  const c = usePalette();
  const { settings } = useApp();
  const { add, t } = useLocalSearchParams<{ add?: string; t?: string }>();
  const id = settings.friendId;
  const link = add ? parseFriendLink(`/add/${add}${t ? `/${t}` : ''}`) : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      {id ? <List id={id} link={link} /> : <Start invited={!!link} />}
    </SafeAreaView>
  );
}

/** 처음: 이름만 정하면 시작 */
function Start({ invited }: { invited: boolean }) {
  const { settings } = useApp();
  const [name, setName] = useState(settings.nickname.slice(0, 8));
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const nickname = name.trim();
      await updateSettings({ friendId: await register(nickname), nickname });
    } catch (e) {
      Alert.alert('시작하지 못했어요', message(e));
    } finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <T w="heavy" size={22}>친구</T>
      <Card style={{ gap: 12 }}>
        <T w="bold" size={20}>{invited ? '이름만 정하면 바로 친구 할 수 있어요' : '링크 하나로 누구나 내 페이스를 바꿔요'}</T>
        <Muted>친구를 추가하면 서로 뛰는 걸 앱에서 볼 수 있어요. 인스타에 링크를 올리면 앱이 없는 사람도 들어와서 내 페이스를 바꿔요.</Muted>
        <Input value={name} onChangeText={setName} placeholder="사람들에게 보일 이름 (8글자까지)" maxLength={8} />
        <Button kind="go" title={busy ? '만드는 중…' : '시작하기'} onPress={() => void start()} disabled={busy || !name.trim()} />
      </Card>
    </ScrollView>
  );
}

/** link = 친구 링크로 앱이 열렸을 때 그 사람 */
function List({ id, link }: { id: FriendId; link: FriendLink | null }) {
  const c = usePalette();
  const { settings } = useApp();
  const [me, setMe] = useState<MeInfo | null>(null);
  const [people, setPeople] = useState<Suggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(settings.nickname);

  const load = useCallback(async () => {
    try { setMe(await loadMe(id)); setError(null); } catch (e) { setError(message(e)); }
  }, [id]);
  // 추천은 친구마다 물어봐야 해서 탭을 열 때와 친구가 바뀔 때만
  const loadPeople = useCallback(async () => {
    try { setPeople(await loadSuggestions(id)); } catch { /* 없어도 되는 정보라 조용히 */ }
  }, [id]);
  useFocusEffect(useCallback(() => {
    void load();
    void loadPeople();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load, loadPeople]));

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', message(e)); }
    await Promise.all([load(), loadPeople()]);
    setBusy(false);
  };

  const add = (to: FriendLink | null, wrong: string) => {
    if (!to) { Alert.alert('친구 링크가 아니에요', wrong); return; }
    void act(async () => { const r = await addFriend(id, to); setCode(''); tellAdded(r); });
  };
  const paste = async () => add(parseFriendLink(await Clipboard.getStringAsync().catch(() => '')), '친구가 보낸 링크를 먼저 복사해 주세요.');
  const share = () => {
    if (me) void Share.share({ message: `미친런닝에서 친구 하자. 링크만 열면 바로 친구야\n${addUrl(id.code, me.invite)}` }).catch(() => undefined);
  };
  const unfriend = (f: FriendInfo) => Alert.alert(`${f.name} · 친구를 끊을까요?`, '서로 목록에서 사라져요. 링크를 아는 사람은 계속 들어올 수 있어요.', [
    { text: '취소', style: 'cancel' },
    { text: '끊기', style: 'destructive', onPress: () => void act(() => removeFriend(id, f.code)) },
  ]);
  const quit = () => Alert.alert('내 정보를 지울까요?', '내 링크와 친구 목록이 서버에서 지워지고 되돌릴 수 없어요.', [
    { text: '취소', style: 'cancel' },
    { text: '지우기', style: 'destructive', onPress: () => void act(async () => { await deleteMe(id); await updateSettings({ friendId: undefined, friendLive: false }); }) },
  ]);

  const pickArea = (linkArea: AreaLevel) => {
    if (linkArea === 'off' || linkArea === settings.linkArea) { void updateSettings({ linkArea }); return; }
    Alert.alert(
      linkArea === 'dong' ? '동 이름까지 보여 줄까요?' : '구 이름까지 보여 줄까요?',
      `링크를 연 동안 들어온 누구에게나 "${linkArea === 'dong' ? '강남구 역삼동' : '서울 강남구'}에서 뛰는 중"처럼 보여요. ${linkArea === 'dong' ? '늘 집 앞에서 출발하면 사는 동네를 알 수 있어요. ' : ''}정확한 위치와 경로는 안 보이고, 러닝이 끝나면 사라져요. 언제든 다시 끌 수 있어요.`,
      [{ text: '취소', style: 'cancel' }, { text: '보여 주기', onPress: () => void updateSettings({ linkArea }) }],
    );
  };

  const by = (s: FriendInfo['status']) => me?.friends.filter((f) => f.status === s) ?? [];
  const got = by('got'), sent = by('sent');
  const friends = by('ok').sort((a, b) => Number(b.running) - Number(a.running));

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
      <T w="heavy" size={22}>친구</T>
      {error && <Muted>{error}</Muted>}

      {link && <FromLink id={id} link={link} busy={busy} onAdd={() => { router.setParams({ add: undefined, t: undefined }); add(link, ''); }} />}

      {got.map((f) => (
        <Card key={f.code} style={{ gap: 10 }}>
          <T w="bold" size={17}>{f.name} · 친구 신청이 왔어요</T>
          <View style={styles.row}>
            <Button style={{ flex: 1, backgroundColor: c.bg }} title="거절" disabled={busy} onPress={() => void act(() => removeFriend(id, f.code))} />
            <Button style={{ flex: 1, backgroundColor: c.acc }} fg={c.onAcc} title="수락" disabled={busy} onPress={() => void act(() => addFriend(id, f))} />
          </View>
        </Card>
      ))}

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>친구 추가</T>
        <Button kind="go" title="QR로 바로 친구" onPress={() => router.push('/qr')} />
        <View style={styles.row}>
          <Button style={{ flex: 1, backgroundColor: c.bg, paddingHorizontal: 6 }} title="친구 링크 보내기" onPress={share} disabled={!me} />
          <Button style={{ flex: 1, backgroundColor: c.bg, paddingHorizontal: 6 }} title="링크 붙여넣기" onPress={() => void paste()} disabled={busy} />
        </View>
        <Muted>QR을 찍거나 링크를 열면 수락 없이 바로 친구가 돼요.</Muted>
        <View style={styles.row}>
          <View style={{ flex: 1 }}><Input value={code} onChangeText={setCode} placeholder="코드로 신청" autoCapitalize="none" autoCorrect={false} /></View>
          <Button style={{ backgroundColor: c.bg }} title="추가" onPress={() => add(parseFriendLink(code), '코드는 영어와 숫자 8글자예요.')} disabled={busy || !code.trim()} />
        </View>
        {sent.map((f) => (
          <View key={f.code} style={styles.row}>
            <Muted style={{ flex: 1 }}>{f.name} · 수락 기다리는 중</Muted>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void act(() => removeFriend(id, f.code))}><Muted style={{ textDecorationLine: 'underline' }}>취소</Muted></Pressable>
          </View>
        ))}
      </Card>

      {people.length > 0 && (
        <Card style={{ gap: 12 }}>
          <T w="bold" size={17}>알 수도 있는 친구</T>
          {people.map((p) => (
            <View key={p.code} style={styles.row}>
              <View style={{ flex: 1 }}>
                <T w="bold">{p.name}</T>
                <Muted size={13}>{p.via.join(', ')}{p.mutual > p.via.length ? ` 외 ${p.mutual - p.via.length}명` : ''}의 친구</Muted>
              </View>
              <Button style={{ backgroundColor: c.acc }} fg={c.onAcc} title="친구 신청" disabled={busy} onPress={() => add(p, '')} />
              <Pressable accessibilityRole="button" accessibilityLabel={`${p.name} 추천 숨기기`} hitSlop={8} onPress={() => void act(() => hideSuggestion(id, p.code))}><Muted size={13} style={{ textDecorationLine: 'underline' }}>숨기기</Muted></Pressable>
            </View>
          ))}
        </Card>
      )}

      {friends.map((f) => (
        <Card key={f.code} style={{ gap: 10 }}>
          <View style={styles.row}>
            <T w="bold" size={18} style={{ flex: 1 }}>{f.name}</T>
            {f.running && <Tag>뛰는 중</Tag>}
            <Pressable accessibilityRole="button" accessibilityLabel={`${f.name} 친구 끊기`} hitSlop={8} onPress={() => unfriend(f)}><Muted size={13} style={{ textDecorationLine: 'underline' }}>끊기</Muted></Pressable>
          </View>
          {f.running && <Button kind="go" title="페이스 바꾸기" onPress={() => router.push({ pathname: '/control/[code]', params: { code: f.code } })} />}
        </Card>
      ))}
      {me && !friends.length && <Muted>아직 친구가 없어요. 옆에 있으면 QR, 멀리 있으면 링크가 제일 빨라요.</Muted>}

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>페이스 바꾸기 링크</T>
        <Muted>친구가 아니어도, 앱이 없어도 들어와서 내 페이스를 바꿔요. 한 번 바뀌면 1분 동안은 아무도 못 바꿔요.</Muted>
        <Button style={{ backgroundColor: c.bg }} title="링크 보내기 · 인스타에 올리기" onPress={() => router.push('/invite')} />
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <T style={{ flex: 1 }}>룰렛 시작하면 링크 저절로 열기</T>
          <Switch value={settings.friendLive} onValueChange={(friendLive) => void updateSettings({ friendLive })} trackColor={{ true: c.acc }} />
        </View>
        <Muted>꺼 두면 러닝 화면에서 누를 때만 열려요. 들어온 사람에게는 이름, 기어, 페이스, 거리, 시간이 보여요. 정확한 위치와 경로는 안 보이지만, 지금 밖에서 뛰는 중이라는 건 링크를 아는 누구나 알 수 있어요.</Muted>
        <T>링크에 동네 이름 보이기</T>
        <Segmented value={settings.linkArea} onChange={pickArea} options={[
          { value: 'off', label: '안 보임' }, { value: 'gu', label: '구까지' }, { value: 'dong', label: '동까지' },
        ]} />
        <Muted>{settings.linkArea === 'off' ? '어디서 뛰는지 안 보여요.' : `"${settings.linkArea === 'dong' ? '강남구 역삼동' : '서울 강남구'}에서 뛰는 중"처럼 보여요. 다음 러닝부터 적용돼요.`}</Muted>
        {me && (
          <>
            <View style={styles.row}>
              <T style={{ flex: 1 }}>친구의 친구에게 나를 추천</T>
              <Switch value={me.suggest} onValueChange={(on) => { setMe({ ...me, suggest: on }); void act(() => setSuggest(id, on)); }} trackColor={{ true: c.acc }} />
            </View>
            <Muted>내 이름과 같이 아는 친구 이름이 보여요. 신청은 내가 수락해야 친구가 돼요.</Muted>
          </>
        )}
        <T>내 이름</T>
        <Input
          value={name}
          onChangeText={setName}
          maxLength={8}
          onEndEditing={() => {
            const nickname = name.trim();
            if (!nickname) setName(settings.nickname);
            else if (nickname !== settings.nickname) void act(async () => { await rename(id, nickname); await updateSettings({ nickname }); });
          }}
        />
        <Pressable accessibilityRole="button" hitSlop={8} onPress={quit}><Muted size={13} style={{ textDecorationLine: 'underline' }}>내 링크 없애고 정보 지우기</Muted></Pressable>
      </Card>
    </ScrollView>
  );
}

/** 친구 링크를 열고 들어왔을 때 맨 위에 뜨는 확인 */
function FromLink({ id, link, busy, onAdd }: { id: FriendId; link: FriendLink; busy: boolean; onAdd: () => void }) {
  const [who, setWho] = useState<{ name: string; status: FriendInfo['status'] | null } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    lookUp(id, link.code).then((w) => { if (on) setWho(w); }, (e: unknown) => { if (on) setError(message(e)); });
    return () => { on = false; };
  }, [id, link.code]);
  if (who?.status === 'ok') return <Card><T w="bold" size={17}>{who.name}님과는 이미 친구예요</T></Card>;
  return (
    <Card style={{ gap: 12 }}>
      <T w="bold" size={20}>{who ? `${who.name}님과 친구 할까요?` : error || '친구 찾는 중…'}</T>
      {who && <Button kind="go" title={link.invite ? '친구 하기' : '친구 신청'} disabled={busy} onPress={onAdd} />}
    </Card>
  );
}

function Input(props: React.ComponentProps<typeof TextInput>) {
  const c = usePalette();
  return <TextInput placeholderTextColor={c.mute} {...props} style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.bg }]} />;
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
