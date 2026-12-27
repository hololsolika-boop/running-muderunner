import { tr } from '@/lib/lang';
import { formatDistance } from '@mirun/pace-engine';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ask } from '@/components/ask';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Hero, Lane, Runner } from '@/components/night';
import { Field, SwitchRow, TextLink } from '@/components/parts';
import { reportQuestion } from '@/components/report';
import { Button, Card, Muted, T } from '@/components/ui';
import {
  addFriend, addUrl, deleteMe, hideSuggestion, loadSuggestions, lookUp, parseFriendLink, register, removeFriend, setSuggest,
  type FriendId, type FriendInfo, type FriendLink, type Suggestion,
} from '@/lib/friend';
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
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {id ? <List id={id} link={link} /> : <Start key={settings.nickname} invited={!!link} />}
    </View>
  );
}

/** 처음: 이름만 정하면 시작 */
function Start({ invited }: { invited: boolean }) {
  const { settings } = useApp();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(settings.nickname.slice(0, 8));
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const nickname = name.trim();
      await updateSettings({ friendId: await register(nickname), nickname, shareStats: true, showRunning: true });
    } catch (e) {
      Alert.alert(tr('시작하지 못했어요', "Couldn't get started"), message(e));
    } finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Hero style={{ paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <T w="heavy" size={21}>{tr('친구', "Friends")}</T>
        <View style={styles.faces}><Avatar icon="devil" code="" size={88} /><Avatar icon="rabbit" code="" size={88} /></View>
        <Runner size={230} pace={250} style={{ alignSelf: 'center' }} />
        <T w="heavy" size={31} style={{ letterSpacing: -1.5 }}>{invited ? tr('이름만 정하면\n바로 친구 할 수 있어요', "Pick a name and\nyou're friends") : tr('링크 하나로 누구나\n내 페이스를 바꿔요', "One link and anyone\ncan mess with your pace")}</T>
      </Hero>
      <View style={[styles.wrap, { gap: 14 }]}>
        <T w="semibold">{tr('친구를 추가하면 서로 뛰는 걸 앱에서 볼 수 있어요. 인스타에 링크를 올리면 앱이 없는 사람도 들어와서 내 페이스를 바꿔요.', "Add friends to see each other's runs in the app. Post your link on Instagram and even people without the app can jump in and change your pace.")}</T>
        <Muted>{tr('친구에게는 지금 뛰는 중인지와 총 거리 같은 기록 요약이 보여요. 경로와 위치는 안 보내고, 내 프로필에서 끌 수 있어요.', "Friends see whether you're running and a summary like your total distance. Your route and location are never sent, and you can turn this off in your profile.")}</Muted>
        <Field accessibilityLabel={tr('내 이름', "My name")} value={name} onChangeText={setName} placeholder={tr('보일 이름 (8글자까지)', "Name people will see (up to 8 letters)")} maxLength={8} />
        <Button kind="go" title={busy ? tr('만드는 중…', "Setting up…") : tr('시작하기', "Get started")} onPress={() => void start()} disabled={busy || !name.trim()} />
      </View>
    </ScrollView>
  );
}

/** link = 친구 링크로 앱이 열렸을 때 그 사람 */
function List({ id, link }: { id: FriendId; link: FriendLink | null }) {
  const c = usePalette();
  const { settings, records } = useApp();
  const insets = useSafeAreaInsets();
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
    try { await fn(); } catch (e) { Alert.alert(tr('잠깐 문제가 생겼어요', "Something went wrong"), message(e)); }
    await Promise.all([load(), loadPeople()]);
    setBusy(false);
  };

  const add = (to: FriendLink | null, wrong: string) => {
    if (!to) { Alert.alert(tr('친구 링크가 아니에요', "That's not a friend link"), wrong); return; }
    void act(async () => { const r = await addFriend(id, to); setCode(''); tellAdded(r); });
  };
  const paste = async () => add(parseFriendLink(await Clipboard.getStringAsync().catch(() => '')), tr('친구가 보낸 링크를 먼저 복사해 주세요.', "Copy the link your friend sent you first."));
  const share = () => {
    if (me) void Share.share({ message: tr(`미친런닝에서 친구 하자. 링크만 열면 바로 친구야\n${addUrl(id.code, me.invite)}`, `Be my friend on MIRUN. Just open the link and we're in\n${addUrl(id.code, me.invite)}`) }).catch(() => undefined);
  };
  const quit = () => ask({
    title: tr('내 정보를 지울까요?', "Delete your info?"), art: { pose: 'look' },
    body: tr('내 링크와 친구 목록이 서버에서 지워지고, 이름·성별·아이콘도 지워져요. 되돌릴 수 없어요. 러닝 기록은 그대로 남고, 처음 화면에서 프로필을 새로 만들어요.', "Your link and friends list will be deleted from the server, along with your name, gender and icon. This can't be undone. Your runs stay, and you'll set up a new profile on the first screen."),
    acts: [
      { title: tr('안 지울래', "Keep it"), kind: 'white' },
      { title: tr('지우기', "Delete"), onPress: () => void act(async () => { await deleteMe(id); await updateSettings({ friendId: undefined, liveLink: undefined, friendLive: false, nickname: '', gender: undefined, icon: undefined, profiled: false }); }) },
    ],
  });

  const by = (s: FriendInfo['status']) => me?.friends.filter((f) => f.status === s) ?? [];
  const got = by('got'), sent = by('sent');
  const friends = by('ok').sort((a, b) => Number(b.running) - Number(a.running));
  const running = friends.filter((f) => f.running).length;
  const unit = settings.profile.unit ?? 'km';
  const totalM = records.reduce((a, r) => a + r.distanceM, 0);

  /** 레인에 세울 친구: 많이 뛴 다섯 명. 많이 뛸수록 오른쪽 */
  const lane = [...friends].sort((a, b) => (a.stats?.totalM ?? 0) - (b.stats?.totalM ?? 0)).slice(-5);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} tintColor={c.ink} />}>
      <Hero style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 20 }}>
        <T w="heavy" size={21} style={{ marginBottom: 12 }}>{tr('친구', "Friends")}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('내 프로필 바꾸기', "Edit my profile")} onPress={() => router.push('/profile')} style={({ pressed }) => [styles.row, { gap: 14, opacity: pressed ? 0.7 : 1 }]}>
          <Avatar icon={settings.icon} code={id.code} size={68} />
          <View style={{ flex: 1 }}>
            <T w="heavy" size={24} numberOfLines={1}>{settings.nickname}</T>
            <T size={15} w="semibold">{formatDistance(totalM, unit, 1)}{unit}, {settings.shareStats ? tr('친구에게 기록 보임', "friends can see your stats") : tr('친구에게 기록 안 보임', "friends can't see your stats")}</T>
          </View>
          <Icon name="next" size={22} />
        </Pressable>
      </Hero>

      <View style={styles.wrap}>
        {error && <Muted>{error}</Muted>}
        {link && <FromLink id={id} link={link} busy={busy} onAdd={() => { router.setParams({ add: undefined, t: undefined }); add(link, ''); }} />}

        <Pressable accessibilityRole="button" onPress={() => router.push('/friend')} style={({ pressed }) => ({ gap: 10, opacity: pressed ? 0.7 : 1 })}>
          <View style={styles.row}>
            <T w="heavy" size={22} style={{ flex: 1 }}>{tr(`친구${me ? ` ${friends.length}명` : ''}`, `Friends${me ? ` ${friends.length}` : ''}`)}</T>
            <T w="heavy" size={15} color={running ? c.live : c.mute}>{running ? tr(`지금 ${running}명 뛰는 중`, `${running} running now`) : me && !friends.length ? tr('아직 친구가 없어요', "No friends yet") : tr('목록 보기', "See all")}</T>
            <Icon name="next" size={20} />
          </View>
          {lane.length > 0 && (
            <Lane height={150}>
              {lane.map((f, i) => (
                <View key={f.code} style={{ position: 'absolute', left: `${4 + (i * 78) / Math.max(1, lane.length - 1)}%`, top: i % 2 ? 14 : 80, opacity: f.running ? 1 : 0.6 }}>
                  <Avatar icon={f.icon} code={f.code} size={56} live={f.running} ring="#000000" />
                </View>
              ))}
            </Lane>
          )}
        </Pressable>

        {got.map((f) => (
          <Card key={f.code} style={{ gap: 14 }}>
            <View style={styles.row}>
              <Avatar icon={f.icon} code={f.code} size={52} ring={c.card} />
              <T w="heavy" size={17} style={{ flex: 1 }}>{tr(`${f.name}님이 친구 하자고 해요`, `${f.name} wants to be friends`)}</T>
            </View>
            <View style={styles.row}>
              <Button style={{ flex: 1, backgroundColor: '#3a3a3a', minHeight: 60 }} title={tr('거절', "Decline")} disabled={busy} onPress={() => void act(() => removeFriend(id, f.code))} />
              <Button kind="white" style={{ flex: 1 }} title={tr('수락', "Accept")} disabled={busy} onPress={() => void act(() => addFriend(id, f))} />
            </View>
            <TextLink title={tr('신고하기', "Report")} size={13} disabled={busy} onPress={() => ask(reportQuestion(id, { id: `app-${f.code}`, name: f.name }, tr('신고하면 이 신청은 거절돼요.', "Reporting also declines this request."), () => void act(() => removeFriend(id, f.code))))} style={{ alignSelf: 'center' }} />
          </Card>
        ))}

        <View style={{ gap: 12 }}>
          <T w="heavy" size={22}>{tr('친구 추가', "Add a friend")}</T>
          <Button kind="go" title={tr('QR로 바로 친구', "Add instantly with QR")} onPress={() => router.push('/qr')} />
          <View style={styles.row}>
            <Button style={{ flex: 1, paddingHorizontal: 6 }} title={tr('친구 링크 보내기', "Send my link")} onPress={share} disabled={!me} />
            <Button style={{ flex: 1, paddingHorizontal: 6 }} title={tr('링크 붙여넣기', "Paste a link")} onPress={() => void paste()} disabled={busy} />
          </View>
          <View style={styles.row}>
            <Field accessibilityLabel={tr('친구 코드', "Friend code")} style={{ flex: 1, fontSize: 16 }} value={code} onChangeText={setCode} placeholder={tr('친구 코드 8글자', "8-character friend code")} autoCapitalize="none" autoCorrect={false} />
            <Button style={{ minHeight: 56, width: 76 }} title={tr('추가', "Add")} onPress={() => add(parseFriendLink(code), tr('코드는 영어와 숫자 8글자예요.', "Codes are 8 letters and numbers."))} disabled={busy || !code.trim()} />
          </View>
          <Muted>{tr('QR을 찍거나 링크를 열면 수락 없이 바로 친구가 돼요.', "Scan a QR or open a link and you're friends right away, no approval needed.")}</Muted>
          {sent.map((f) => (
            <View key={f.code} style={styles.row}>
              <Muted style={{ flex: 1 }}>{tr(`${f.name}님이 수락하기를 기다리는 중`, `Waiting for ${f.name} to accept`)}</Muted>
              <TextLink title={tr('취소', "Cancel")} onPress={() => void act(() => removeFriend(id, f.code))} />
            </View>
          ))}
        </View>

        {people.length > 0 && (
          <View>
            <T w="heavy" size={22} style={{ marginBottom: 10 }}>{tr('알 수도 있는 친구', "People you may know")}</T>
            {people.map((p) => (
              <View key={p.code} style={[styles.row, styles.person, { borderTopColor: c.line }]}>
                <Avatar code={p.code} size={48} />
                <View style={{ flex: 1 }}>
                  <T w="heavy" size={17}>{p.name}</T>
                  <Muted size={13}>{tr(`${p.via.join(', ')}${p.mutual > p.via.length ? ` 외 ${p.mutual - p.via.length}명` : ''}의 친구`, `Friends with ${p.via.join(', ')}${p.mutual > p.via.length ? ` and ${p.mutual - p.via.length} more` : ''}`)}</Muted>
                </View>
                <TextLink title={tr('숨기기', "Hide")} size={13} onPress={() => void act(() => hideSuggestion(id, p.code))} />
                <Button style={{ backgroundColor: '#ffffff', minHeight: 46 }} fg="#000000" title={tr('친구 신청', "Add friend")} disabled={busy} onPress={() => add(p, '')} />
              </View>
            ))}
          </View>
        )}

        <View style={{ gap: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/invite')} style={({ pressed }) => [styles.row, styles.invite, { backgroundColor: c.acc, opacity: pressed ? 0.8 : 1 }]}>
            <View style={{ flex: 1 }}>
              <T w="heavy" size={20} color="#000000">{tr('페이스 바꾸기 링크', "Pace link")}</T>
              <T size={15} w="semibold" color="#000000">{tr('앱이 없어도 들어와서 내 페이스를 바꿔요', "Anyone can jump in and change your pace, no app needed")}</T>
            </View>
            <Icon name="share" size={26} color="#000000" />
          </Pressable>
          <Muted>{tr('‘페이스 방해받기’를 켜고 뛸 때만 열려요. 한 번 바뀌면 1분 동안은 아무도 못 바꿔요. 들어온 사람에게는 이름, 아이콘, 기어, 페이스, 거리, 시간, 코치가 한 말이 보여요. 어디서 뛰는지는 안 보이지만, 지금 밖에서 뛰는 중이라는 건 링크를 아는 누구나 알 수 있어요.', "It only opens when you run with Pace Sabotage on. After each change, nobody can change it again for 1 minute. People who join see your name, icon, gear, pace, distance, time and what the coach says. They can't see where you are, but anyone with the link can tell you're out running.")}</Muted>
        </View>

        <View>
          {me && <SwitchRow title={tr('친구의 친구에게 나를 추천', "Suggest me to friends of friends")} about={tr('내 이름과 같이 아는 친구 이름이 보여요. 신청은 내가 수락해야 친구가 돼요.', "They see your name and the friends you share. You still have to accept before you're friends.")} value={me.suggest} onChange={(on) => { patch({ suggest: on }); void act(() => setSuggest(id, on)); }} />}
          <TextLink title={tr('내 링크 없애고 정보 지우기', "Delete my link and info")} onPress={quit} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>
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
  if (who?.status === 'ok') return <Card><T w="bold" size={17}>{tr(`${who.name}님과는 이미 친구예요`, `You and ${who.name} are already friends`)}</T></Card>;
  return (
    <Card style={{ gap: 12 }}>
      <T w="heavy" size={24}>{who ? tr(`${who.name}님과 친구 할까요?`, `Be friends with ${who.name}?`) : error || tr('친구 찾는 중…', "Looking for your friend…")}</T>
      {who && <Button kind="go" title={link.invite ? tr('친구 하기', "Be friends") : tr('친구 신청', "Add friend")} disabled={busy} onPress={onAdd} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 10, gap: 28 },
  faces: { position: 'absolute', left: 24, right: 24, top: '30%', flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  person: { minHeight: 72, borderTopWidth: StyleSheet.hairlineWidth },
  invite: { borderRadius: 18, padding: 18 },
});
