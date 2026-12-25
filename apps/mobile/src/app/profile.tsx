import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { GenderPicker } from '@/components/gender-picker';
import { IconPicker } from '@/components/icon-picker';
import { Card, Muted, T } from '@/components/ui';
import { rename, setRunning } from '@/lib/friend';
import { iconFor } from '@/lib/icons';
import { publishProfile, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 나: 아이콘, 이름, 성별. 친구 기능을 시작했으면 기록 공개도 */
export default function Profile() {
  const c = usePalette();
  const { settings } = useApp();
  const id = settings.friendId;
  const [name, setName] = useState(settings.nickname);
  const mine = iconFor(settings.icon, id?.code ?? '').id;

  const change = async (patch: { icon?: string; shareStats?: boolean }) => {
    await updateSettings(patch);
    if (!(await publishProfile())) Alert.alert('친구에게는 아직 안 바뀌었어요', '인터넷이 연결되면 친구 탭을 열 때 다시 보내요.');
  };
  const showRunning = async (on: boolean) => {
    await updateSettings({ showRunning: on });
    if (id && !on) await setRunning(id, false).catch(() => undefined); // 남아 있어도 10분이면 저절로 꺼진다
  };
  const saveName = async () => {
    const nickname = name.trim();
    if (!nickname) { setName(settings.nickname); return; }
    if (nickname === settings.nickname) return;
    try {
      if (id) await rename(id, nickname);
      await updateSettings({ nickname });
    } catch (e) {
      setName(settings.nickname);
      Alert.alert('이름을 못 바꿨어요', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center' }}><Avatar icon={mine} code="" size={112} /></View>
        <TextInput
          accessibilityLabel="내 이름"
          value={name}
          onChangeText={setName}
          onEndEditing={() => void saveName()}
          maxLength={8}
          returnKeyType="done"
          placeholder="이름 (8글자까지)"
          placeholderTextColor={c.mute}
          style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.bg }]}
        />

        <Card style={{ gap: 10 }}>
          <T w="bold" size={17}>성별</T>
          <GenderPicker value={settings.gender} onChange={(gender) => void updateSettings({ gender })} />
          <Muted>이 폰에만 저장되고 아무에게도 안 보여요.</Muted>
        </Card>

        <Card style={{ gap: 12 }}>
          <T w="bold" size={17}>아이콘</T>
          <IconPicker value={mine} onChange={(icon) => void change({ icon })} />
        </Card>

        {id && (
          <>
            <Card style={{ gap: 10 }}>
              <View style={styles.row}>
                <T style={{ flex: 1 }}>친구에게 내 기록 보여 주기</T>
                <Switch value={settings.shareStats} onValueChange={(shareStats) => void change({ shareStats })} trackColor={{ true: c.acc }} />
              </View>
              <Muted>총 거리, 이번 주·이번 달 거리, 러닝 횟수, 제일 긴 거리, 제일 빠른 평균 페이스, 평균 페이스 점수, 마지막으로 뛴 날짜가 친구에게만 보여요. 경로와 위치는 안 보내요. 끄면 서버에서도 지워요.</Muted>
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.row}>
                <T style={{ flex: 1 }}>뛰는 중일 때 친구에게 알리기</T>
                <Switch value={settings.showRunning} onValueChange={(on) => void showRunning(on)} trackColor={{ true: c.acc }} />
              </View>
              <Muted>혼자 뛰어도 친구 목록에 초록색 ‘지금 뛰는 중’이 떠요. 어디서 뛰는지는 안 보이지만, 지금 밖에 있다는 건 친구 모두가 알 수 있어요. 끄면 방해받으며 뛸 때만 보여요.</Muted>
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
