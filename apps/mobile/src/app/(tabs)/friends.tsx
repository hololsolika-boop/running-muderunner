import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Muted, T, Tag } from '@/components/ui';
import { addFriend, deleteMe, loadMe, parseCode, register, removeFriend, rename, type FriendId, type FriendInfo, type MeInfo } from '@/lib/friend';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

const REFRESH_MS = 20_000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function Friends() {
  const c = usePalette();
  const { settings } = useApp();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const id = settings.friendId;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      {id ? <List key={add} id={id} add={add} /> : <Start />}
    </SafeAreaView>
  );
}

/** 처음: 이름만 정하면 시작 */
function Start() {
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
        <T w="bold" size={20}>링크 하나로 누구나 내 페이스를 바꿔요</T>
        <Muted>인스타에 링크를 올리면 앱이 없는 사람도 들어와서 바꿔요. 친구를 추가하면 서로 뛰는 걸 앱에서 볼 수 있어요.</Muted>
        <Input value={name} onChangeText={setName} placeholder="사람들에게 보일 이름 (8글자까지)" maxLength={8} />
        <Button kind="go" title={busy ? '만드는 중…' : '시작하기'} onPress={() => void start()} disabled={busy || !name.trim()} />
      </Card>
    </ScrollView>
  );
}

/** add = 초대 링크로 들어왔을 때 미리 채울 코드 */
function List({ id, add = '' }: { id: FriendId; add?: string }) {
  const c = usePalette();
  const { settings } = useApp();
  const [me, setMe] = useState<MeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState(add);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(settings.nickname);

  const load = useCallback(async () => {
    try { setMe(await loadMe(id)); setError(null); } catch (e) { setError(message(e)); }
  }, [id]);
  useFocusEffect(useCallback(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]));

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert('잠깐 문제가 생겼어요', message(e)); }
    await load();
    setBusy(false);
  };

  const submit = () => {
    const parsed = parseCode(code);
    if (!parsed) { Alert.alert('코드를 확인해 주세요', '친구 코드는 영어와 숫자 8글자예요.'); return; }
    void act(async () => {
      const r = await addFriend(id, parsed);
      setCode('');
      Alert.alert(r.status === 'ok' ? `${r.name} · 친구가 됐어요` : `${r.name}에게 신청했어요`, r.status === 'ok' ? '뛰는 중이면 여기서 바로 페이스를 바꿀 수 있어요.' : '상대방이 수락하면 친구가 돼요.');
    });
  };
  const unfriend = (f: FriendInfo) => Alert.alert(`${f.name} · 친구를 끊을까요?`, '서로 목록에서 사라져요. 링크를 아는 사람은 계속 들어올 수 있어요.', [
    { text: '취소', style: 'cancel' },
    { text: '끊기', style: 'destructive', onPress: () => void act(() => removeFriend(id, f.code)) },
  ]);
  const quit = () => Alert.alert('내 링크를 없앨까요?', '내 링크와 친구 목록이 서버에서 지워지고 되돌릴 수 없어요.', [
    { text: '취소', style: 'cancel' },
    { text: '지우기', style: 'destructive', onPress: () => void act(async () => { await deleteMe(id); await updateSettings({ friendId: undefined, friendLive: false }); }) },
  ]);

  const by = (s: FriendInfo['status']) => me?.friends.filter((f) => f.status === s) ?? [];
  const got = by('got'), sent = by('sent');
  const friends = by('ok').sort((a, b) => Number(b.running) - Number(a.running));

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
      <T w="heavy" size={22}>친구</T>
      {error && <Muted>{error}</Muted>}

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>내 링크</T>
        <Muted>들어온 누구나 앱 없이 내 페이스를 바꿔요. 한 번 바뀌면 1분 동안은 아무도 못 바꿔요.</Muted>
        <Button kind="go" title="링크 보내기 · 인스타에 올리기" onPress={() => router.push('/invite')} />
      </Card>

      {got.map((f) => (
        <Card key={f.code} style={{ gap: 10 }}>
          <T w="bold" size={17}>{f.name} · 친구 신청이 왔어요</T>
          <View style={styles.row}>
            <Button style={{ flex: 1, backgroundColor: c.bg }} title="거절" disabled={busy} onPress={() => void act(() => removeFriend(id, f.code))} />
            <Button style={{ flex: 1, backgroundColor: c.acc }} fg={c.onAcc} title="수락" disabled={busy} onPress={() => void act(() => addFriend(id, f.code))} />
          </View>
        </Card>
      ))}

      {friends.map((f) => (
        <Card key={f.code} style={{ gap: 10 }}>
          <View style={styles.row}>
            <T w="bold" size={18} style={{ flex: 1 }}>{f.name}</T>
            {f.running && <Tag>뛰는 중</Tag>}
          </View>
          {f.running && <Button kind="go" title="페이스 바꾸기" onPress={() => router.push({ pathname: '/control/[code]', params: { code: f.code } })} />}
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => unfriend(f)}><Muted size={13} style={{ textDecorationLine: 'underline' }}>친구 끊기</Muted></Pressable>
        </Card>
      ))}
      {me && !friends.length && <Muted>아직 친구가 없어요. 코드를 주고받아 보세요.</Muted>}

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>친구 추가</T>
        <Input value={code} onChangeText={setCode} placeholder="친구 코드 또는 링크" autoCapitalize="none" autoCorrect={false} />
        <Button style={{ backgroundColor: c.bg }} title="친구 신청" onPress={submit} disabled={busy || !code.trim()} />
        {sent.map((f) => (
          <View key={f.code} style={styles.row}>
            <Muted style={{ flex: 1 }}>{f.name} · 수락 기다리는 중</Muted>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void act(() => removeFriend(id, f.code))}><Muted style={{ textDecorationLine: 'underline' }}>취소</Muted></Pressable>
          </View>
        ))}
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <T style={{ flex: 1 }}>룰렛 시작하면 링크 저절로 열기</T>
          <Switch value={settings.friendLive} onValueChange={(friendLive) => void updateSettings({ friendLive })} trackColor={{ true: c.acc }} />
        </View>
        <Muted>꺼 두면 러닝 화면에서 누를 때만 열려요. 들어온 사람에게는 이름, 기어, 페이스, 거리, 시간이 보여요. 위치는 안 보이지만, 지금 밖에서 뛰는 중이라는 건 링크를 아는 누구나 알 수 있어요.</Muted>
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

function Input(props: React.ComponentProps<typeof TextInput>) {
  const c = usePalette();
  return <TextInput placeholderTextColor={c.mute} {...props} style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.bg }]} />;
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
