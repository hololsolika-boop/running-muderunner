import { tr } from '@/lib/lang';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { GenderPicker } from '@/components/gender-picker';
import { IconPicker } from '@/components/icon-picker';
import { Field, Section, SwitchRow } from '@/components/parts';
import { Muted } from '@/components/ui';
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
    if (!(await publishProfile())) Alert.alert(tr('친구에게는 아직 안 바뀌었어요', "Your friends can't see the change yet"), tr('인터넷이 연결되면 친구 탭을 열 때 다시 보내요.', "We'll send it again when you're online and open the Friends tab."));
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
      Alert.alert(tr('이름을 못 바꿨어요', "Couldn't change your name"), e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginBottom: 16 }}><Avatar icon={mine} code="" size={140} /></View>
        <Field accessibilityLabel={tr('내 이름', "My name")} value={name} onChangeText={setName} onEndEditing={() => void saveName()} maxLength={8} returnKeyType="done" placeholder={tr('이름 (8글자까지)', "Name (up to 8 letters)")} style={{ textAlign: 'center' }} />
        <Section title={tr('아이콘', "Icon")} first><IconPicker value={mine} onChange={(icon) => void change({ icon })} /></Section>
        <Section title={tr('성별', "Gender")}>
          <GenderPicker value={settings.gender} onChange={(gender) => void updateSettings({ gender })} />
          <Muted>{tr('이 폰에만 저장되고 아무에게도 안 보여요.', "Stays on this phone. Nobody else can see it.")}</Muted>
        </Section>
        {id && (
          <Section title={tr('친구에게 보이는 것', "What friends can see")}>
            <SwitchRow title={tr('내 기록 보여 주기', "Show my stats")} about={tr('총 거리, 이번 주·이번 달 거리, 횟수, 제일 긴 거리, 평균 페이스와 점수, 마지막으로 뛴 날짜가 친구에게만 보여요. 경로와 위치는 안 보내요. 끄면 서버에서도 지워요.', "Only friends see your total, weekly and monthly distance, number of runs, longest run, average pace and score, and the date of your last run. Never your route or location. Turn it off and it's deleted from the server too.")} value={!!settings.shareStats} onChange={(shareStats) => void change({ shareStats })} />
            <SwitchRow title={tr('뛰는 중일 때 알리기', "Show when I'm running")} about={tr('혼자 뛰어도 친구 목록에 초록색 ‘지금 뛰는 중’이 떠요. 어디서 뛰는지는 안 보이지만, 지금 밖에 있다는 건 친구 모두가 알 수 있어요. 끄면 페이스 방해받기를 켜고 뛸 때만 보여요.', "Friends see a green Running now on their list even when you run solo. They can't see where you are, but they'll all know you're out. Turn it off and you only show up when Pace Sabotage is on.")} value={!!settings.showRunning} onChange={(on) => void showRunning(on)} />
          </Section>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ wrap: { padding: 20, paddingBottom: 40 } });
