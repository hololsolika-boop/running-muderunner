import { tr } from '@/lib/lang';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { GenderPicker } from '@/components/gender-picker';
import { IconPicker } from '@/components/icon-picker';
import { Field } from '@/components/parts';
import { Button, Muted, T } from '@/components/ui';
import { rename } from '@/lib/friend';
import { iconFor } from '@/lib/icons';
import type { Gender } from '@/lib/storage';
import { publishProfile, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 맨 처음 한 번: 이름 · 성별 · 아이콘 만들기. 시작 화면 다음에 나온다 */
export function ProfileSetup() {
  const { settings } = useApp();
  return settings.profiled ? null : <Form />;
}

function Form() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { settings } = useApp();
  const id = settings.friendId;
  const [name, setName] = useState(settings.nickname);
  const [gender, setGender] = useState<Gender | undefined>(settings.gender);
  const [icon, setIcon] = useState<string>(iconFor(settings.icon, id?.code ?? '').id);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    const nickname = name.trim();
    if (!nickname || busy) return;
    setBusy(true);
    let saved = nickname;
    // 이미 친구 기능을 쓰던 사람은 서버의 이름도 같이 바꾼다. 인터넷이 안 돼도 앱은 쓸 수 있게 넘어간다
    if (id && nickname !== settings.nickname) {
      try { await rename(id, nickname); } catch {
        saved = settings.nickname || nickname;
        Alert.alert(tr('이름은 아직 안 바뀌었어요', "Your name hasn't changed yet"), tr('인터넷이 연결되면 내 프로필에서 다시 바꿔 주세요.', "Change it again in My profile once you're online."));
      }
    }
    await updateSettings({ nickname: saved, gender, icon, profiled: true });
    void publishProfile();
  };

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 24 }]} keyboardShouldPersistTaps="handled">
          <T w="heavy" size={34} style={{ textAlign: 'center', letterSpacing: -1 }}>{tr('너 누구야?', "Who are you?")}</T>
          <View style={{ alignItems: 'center' }}><Avatar icon={icon} code="" size={124} /></View>

          <View style={styles.field}>
            <T w="heavy" size={17}>{tr('이름', "Name")}</T>
            <Field
              accessibilityLabel={tr('이름', "Name")}
              value={name}
              onChangeText={setName}
              maxLength={8}
              returnKeyType="done"
              placeholder={tr('8글자까지', "Up to 8 letters")}
            />
            <Muted>{tr('친구와 링크로 들어온 사람에게 보여요.', "Friends and people who join by link will see this.")}</Muted>
          </View>

          <View style={styles.field}>
            <T w="heavy" size={17}>{tr('성별', "Gender")}</T>
            <GenderPicker value={gender} onChange={setGender} />
            <Muted>{tr('이 폰에만 저장되고 아무에게도 안 보여요.', "Stays on this phone. Nobody else can see it.")}</Muted>
          </View>

          <View style={styles.field}>
            <T w="heavy" size={17}>{tr('아이콘', "Icon")}</T>
            <IconPicker value={icon} onChange={setIcon} />
          </View>
        </ScrollView>
        <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
          <Button kind="go" title={tr('시작하기', "Get started")} onPress={() => void start()} disabled={busy || !name.trim()} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingBottom: 24, gap: 22 },
  field: { gap: 10 },
  foot: { paddingHorizontal: 20, paddingTop: 10 },
});
