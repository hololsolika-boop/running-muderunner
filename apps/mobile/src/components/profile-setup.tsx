import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { GenderPicker } from '@/components/gender-picker';
import { IconPicker } from '@/components/icon-picker';
import { Button, Muted, T } from '@/components/ui';
import { rename } from '@/lib/friend';
import { iconFor } from '@/lib/icons';
import type { Gender } from '@/lib/storage';
import { publishProfile, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** 맨 처음 한 번: 이름 · 성별 · 아이콘 만들기. 가입 화면이 뜨는 빌드에서는 그다음에 나온다 */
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
        Alert.alert('이름은 아직 안 바뀌었어요', '인터넷이 연결되면 내 프로필에서 다시 바꿔 주세요.');
      }
    }
    await updateSettings({ nickname: saved, gender, icon, profiled: true });
    void publishProfile();
  };

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 24 }]} keyboardShouldPersistTaps="handled">
          <T w="heavy" size={28} style={{ textAlign: 'center' }}>너 누구야?</T>
          <View style={{ alignItems: 'center' }}><Avatar icon={icon} code="" size={112} /></View>

          <View style={styles.field}>
            <T w="bold" size={17}>이름</T>
            <TextInput
              accessibilityLabel="이름"
              value={name}
              onChangeText={setName}
              maxLength={8}
              returnKeyType="done"
              placeholder="8글자까지"
              placeholderTextColor={c.mute}
              style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.bg }]}
            />
            <Muted size={13}>친구와 링크로 들어온 사람에게 보여요.</Muted>
          </View>

          <View style={styles.field}>
            <T w="bold" size={17}>성별</T>
            <GenderPicker value={gender} onChange={setGender} />
            <Muted size={13}>이 폰에만 저장되고 아무에게도 안 보여요.</Muted>
          </View>

          <View style={styles.field}>
            <T w="bold" size={17}>아이콘</T>
            <IconPicker value={icon} onChange={setIcon} />
          </View>
        </ScrollView>
        <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
          <Button kind="go" title="시작하기" onPress={() => void start()} disabled={busy || !name.trim()} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 18, paddingBottom: 24, gap: 22 },
  field: { gap: 10 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18 },
  foot: { paddingHorizontal: 18, paddingTop: 10 },
});
