import { formatDistance } from '@mirun/pace-engine';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Button, Card, Muted, T } from '@/components/ui';
import {
  addFriend, addUrl, deleteMe, hideSuggestion, loadSuggestions, lookUp, parseFriendLink, register, removeFriend, setSuggest,
  type FriendId, type FriendInfo, type FriendLink, type Suggestion,
} from '@/lib/friend';
import { noticeArea } from '@/lib/area-notice';
import { tellAdded } from '@/lib/friend-added';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { useMeInfo } from '@/lib/use-me-info';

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
      await updateSettings({ friendId: await register(nickname), nickname, shareStats: true });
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
        <Muted>친구에게는 총 거리 같은 기록 요약도 보여요. 경로와 위치는 안 보내고, 내 프로필에서 끌 수 있어요.</Muted>
        <Input value={name} onChangeText={setName} placeholder="사람들에게 보일 이름 (8글자까지)" maxLength={8} />
        <Button kind="go" title={busy ? '만드는 중…' : '시작하기'} onPress={() => void start()} disabled={busy || !name.trim()} />
      </Card>
    </ScrollView>
  );
}

/** link = 친구 링크로 앱이 열렸을 때 그 사람 */
function List({ id, link }: { id: FriendId; link: FriendLink | null }) {
  const c = usePalette();
  const { settings, records } = useApp();
  const { me, error, load, patch } = useMeInfo(id);
  const [people, setPeople] = useState<Suggestion[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  // 추천은 친구마다 물어봐야 해서 탭을 열 때와 친구가 바뀔 때만
  const loadPeople = useCallback(async () => {
    try { setPeople(await loadSuggestions(id)); } catch { /* 없어도 되는 정보라 조용히 */ }
  }, [id]);
  useFocusEffect(useCallback(() => { void loadPeople(); }, [loadPeople]));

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
  const quit = () => Alert.alert('내 정보를 지울까요?', '내 링크와 친구 목록이 서버에서 지워지고 되돌릴 수 없어요.', [
    { text: '취소', style: 'cancel' },
    { text: '지우기', style: 'destructive', onPress: () => void act(async () => { await deleteMe(id); await updateSettings({ friendId: undefined, friendLive: false }); }) },
  ]);

  const by = (s: FriendInfo['status']) => me?.friends.filter((f) => f.status === s) ?? [];
  const got = by('got'), sent = by('sent');
  const friends = by('ok').sort((a, b) => Number(b.running) - Number(a.running));
  const running = friends.filter((f) => f.running).length;
  const unit = settings.profile.unit ?? 'km';
  const totalM = records.reduce((a, r) => a + r.distanceM, 0);

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}>
      <T w="heavy" size={22}>친구</T>
      {error && <Muted>{error}</Muted>}

      {link && <FromLink id={id} link={link} busy={busy} onAdd={() => { router.setParams({ add: undefined, t: undefined }); add(link, ''); }} />}

      <Pressable accessibilityRole="button" accessibilityLabel="내 프로필 바꾸기" onPress={() => router.push('/profile')} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Card style={styles.row}>
          <Avatar icon={settings.icon} code={id.code} size={56} />
          <View style={{ flex: 1 }}>
            <T w="heavy" size={20} numberOfLines={1}>{settings.nickname}</T>
            <Muted size={13}>{formatDistance(totalM, unit, 1)}{unit} · {settings.shareStats ? '친구에게 기록 보임' : '친구에게 기록 안 보임'}</Muted>
          </View>
          <Muted size={13}>프로필 바꾸기</Muted>
        </Card>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push('/friend')} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Card style={styles.row}>
          <View style={{ flex: 1 }}>
            <T w="bold" size={17}>친구 목록{me ? ` ${friends.length}명` : ''}</T>
            {running > 0 ? <T w="bold" size={13} color={c.live}>지금 {running}명 뛰는 중</T> : <Muted size={13}>{me && !friends.length ? '아직 친구가 없어요' : '지금 뛰는 친구는 없어요'}</Muted>}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {friends.slice(0, 4).map((f, i) => (
              <View key={f.code} style={[styles.stack, { marginLeft: i ? -12 : 0, borderColor: c.card, zIndex: 4 - i }]}>
                <Avatar icon={f.icon} code={f.code} size={36} live={f.running} ring={c.card} />
              </View>
            ))}
          </View>
          <T w="bold" size={20} color={c.mute}>›</T>
        </Card>
      </Pressable>

      {got.map((f) => (
        <Card key={f.code} style={{ gap: 10 }}>
          <View style={styles.row}>
            <Avatar icon={f.icon} code={f.code} ring={c.card} />
            <T w="bold" size={17} style={{ flex: 1 }}>{f.name} · 친구 신청이 왔어요</T>
          </View>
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

      <Card style={{ gap: 10 }}>
        <T w="bold" size={17}>페이스 바꾸기 링크</T>
        <Muted>친구가 아니어도, 앱이 없어도 들어와서 내 페이스를 바꿔요. 한 번 바뀌면 1분 동안은 아무도 못 바꿔요.</Muted>
        <Button style={{ backgroundColor: c.bg }} title="링크 보내기 · 인스타에 올리기" onPress={() => router.push('/invite')} />
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <T style={{ flex: 1 }}>룰렛 시작하면 링크 저절로 열기</T>
          <Switch value={settings.friendLive} onValueChange={(friendLive) => void (async () => { if (friendLive) await noticeArea(); await updateSettings({ friendLive }); })()} trackColor={{ true: c.acc }} />
        </View>
        <Muted>꺼 두면 러닝 화면에서 누를 때만 열려요. 들어온 사람에게는 이름, 기어, 페이스, 거리, 시간과 지금 뛰는 동네(예: 강남구 역삼동)가 보여요. 정확한 위치와 경로는 안 보이지만, 지금 밖에서 뛰는 중이라는 건 링크를 아는 누구나 알 수 있어요.</Muted>
        {me && (
          <>
            <View style={styles.row}>
              <T style={{ flex: 1 }}>친구의 친구에게 나를 추천</T>
              <Switch value={me.suggest} onValueChange={(on) => { patch({ suggest: on }); void act(() => setSuggest(id, on)); }} trackColor={{ true: c.acc }} />
            </View>
            <Muted>내 이름과 같이 아는 친구 이름이 보여요. 신청은 내가 수락해야 친구가 돼요.</Muted>
          </>
        )}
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
  stack: { borderWidth: 2, borderRadius: 20 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
