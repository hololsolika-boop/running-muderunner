import type { Cue, Goal, Level, Voice } from '@mirun/pace-engine';
import type * as Speech from 'expo-speech';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountSection } from '@/components/account-section';
import { FRIEND_URL } from '@/lib/friend';
import { Button, Card, Muted, Segmented, T } from '@/components/ui';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { listKoreanVoices, TtsSpeaker } from '@/lib/voice';

const SAMPLE: Record<Voice, Cue> = {
  calm: { type: 'too_fast', t: 0, text: '조금 빨라요. 숨 고르면서 천천히.', speak: true, tone: 'slow_down', mood: 'chill' },
  roast: { type: 'too_fast', t: 0, text: '야 너무 빠른데? 누가 쫓아와?', speak: true, tone: 'slow_down', mood: 'annoyed' },
  spicy: { type: 'too_fast', t: 0, text: '야 시발 너무 빠른데? 브레이크 좀 밟아.', speak: true, tone: 'slow_down', mood: 'annoyed' },
};

const INTERVALS = {
  normal: { mild: 9, medium: 7, severe: 5 },
  tight: { mild: 7, medium: 5, severe: 3 },
  relaxed: { mild: 12, medium: 9, severe: 7 },
} as const;
type IntervalKey = keyof typeof INTERVALS;

export default function Me() {
  const c = usePalette();
  const { settings } = useApp();
  const p = settings.profile;
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const preview = useRef<TtsSpeaker | null>(null);

  useEffect(() => { void listKoreanVoices().then(setVoices); return () => preview.current?.stop(); }, []);

  const listen = async (voice: Voice, voiceId = settings.voiceId) => {
    preview.current?.stop();
    const s = new TtsSpeaker({ earcons: settings.earcons, voiceId });
    preview.current = s;
    await s.init();
    s.say(SAMPLE[voice]);
  };

  const pickVoice = (v: Voice) => {
    if (v === 'spicy' && !settings.adultConfirmed) {
      Alert.alert('욕 모드 (19+)', '코치가 욕을 섞어서 말해요. 사람을 깎아내리는 욕은 안 하고, 상황에 대한 감탄사만 써요. 만 19세 이상이고 켜는 데 동의해요?', [
        { text: '취소', style: 'cancel' },
        { text: '19세 이상, 켤게요', onPress: () => void updateSettings({ adultConfirmed: true, voice: 'spicy' }) },
      ]);
      return;
    }
    void updateSettings({ voice: v });
  };

  const intervalKey = (Object.keys(INTERVALS) as IntervalKey[]).find((k) => INTERVALS[k].mild === settings.intervals.mild && INTERVALS[k].severe === settings.intervals.severe) ?? 'normal';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <T w="heavy" size={22}>나</T>

        <Section title="코치 말투">
          <Segmented<Voice>
            value={settings.voice}
            onChange={pickVoice}
            options={[{ value: 'calm', label: '친절' }, { value: 'roast', label: '놀림' }, { value: 'spicy', label: '욕 (19+)' }]}
          />
          <Muted>
            {settings.voice === 'calm' ? '차분한 코치처럼 말해요.' : settings.voice === 'roast' ? '친구처럼 놀리면서 말해요. 페이스만 놀리고 외모·나이·성별은 안 건드려요.' : '욕을 섞어요. 심박 경고는 욕 없이 진지하게 말해요.'}
          </Muted>
          <Button title="▶ 미리 듣기" onPress={() => void listen(settings.voice)} />
          {settings.adultConfirmed && (
            <Pressable onPress={() => void updateSettings({ adultConfirmed: false })}>
              <Muted style={{ textDecorationLine: 'underline' }}>욕 모드 동의 취소</Muted>
            </Pressable>
          )}
        </Section>

        <Section title="페이스 교정 간격">
          <Segmented<IntervalKey>
            value={intervalKey}
            onChange={(k) => void updateSettings({ intervals: { ...INTERVALS[k] } })}
            options={[{ value: 'relaxed', label: '느긋' }, { value: 'normal', label: '기본' }, { value: 'tight', label: '빡빡' }]}
          />
          <Muted>
            목표 페이스 허용 범위 안이면 조용해요. 벗어나면 살짝 {settings.intervals.mild}초 · 좀 {settings.intervals.medium}초 · 많이 {settings.intervals.severe}초마다 다시 말해요.
          </Muted>
          <View style={styles.switchRow}>
            <T style={{ flex: 1 }}>말 앞 효과음 (빨리 ↑ / 천천히 ↓)</T>
            <Switch value={settings.earcons} onValueChange={(v) => void updateSettings({ earcons: v })} trackColor={{ true: c.acc }} />
          </View>
        </Section>

        <Section title="오르막·내리막">
          <View style={styles.switchRow}>
            <T style={{ flex: 1 }}>경사에 맞춰 목표 페이스 바꾸기</T>
            <Switch value={settings.hills} onValueChange={(hills) => void updateSettings({ hills })} trackColor={{ true: c.acc }} />
          </View>
          <Muted>오르막에선 같은 힘으로 뛸 수 있게 목표를 늦추고, 내리막에선 조금 빨라져도 봐줘요. 폰의 기압계로 재고, 없으면 GPS 고도를 써요.</Muted>
        </Section>

        <Section title="기어별 비트">
          <View style={styles.switchRow}>
            <T style={{ flex: 1 }}>기어가 바뀌면 비트(BPM)도 바뀌기</T>
            <Switch value={settings.beats} onValueChange={(v) => void updateSettings({ beats: v })} trackColor={{ true: c.acc }} />
          </View>
          <Muted>비트 한 번에 발 한 번. 발걸음을 비트에 맞추면 목표 페이스에 저절로 가까워져요. 코치가 말할 땐 비트가 작아져요. 비트는 앱이 직접 만든 소리예요.</Muted>
        </Section>

        {!!FRIEND_URL && <Section title="친구 조종 모드">
          <Muted>미친 페이스 룰렛 중에 링크를 보내면, 친구가 앱 없이 버튼으로 내 기어를 바꿔요. 친구 화면에 보일 내 이름:</Muted>
          <TextInput
            value={settings.nickname}
            onChangeText={(nickname) => void updateSettings({ nickname: nickname.slice(0, 12) })}
            placeholder="예: 지훈"
            placeholderTextColor={c.mute}
            maxLength={12}
            style={[styles.input, { color: c.ink, borderColor: c.line }]}
          />
          <Muted>친구가 눌러도 워밍업·빠른 구간·심박이 높을 땐 안 먹혀요. 공격은 러닝당 3번, 봐주기는 2번까지예요.</Muted>
        </Section>}

        {!!FRIEND_URL && <Section title="인스타 링크로 페이스 맡기기">
          <Muted>인스타 프로필이나 스토리에 링크를 걸면, 들어온 사람들이 투표로 내 페이스를 바꿔요. 친구 링크와 달리 주소가 안 바뀌어요.</Muted>
          <Button title={settings.crowd ? '내 링크 보기' : '내 링크 만들기'} onPress={() => router.push('/insta-link')} />
        </Section>}

        {voices.length > 1 && (
          <Section title="목소리">
            <Muted>기기에 있는 한국어 목소리예요. ‘고품질’ 목소리를 기기 설정에서 내려받으면 훨씬 자연스러워요.</Muted>
            {[{ identifier: undefined, name: '자동 (제일 좋은 목소리)', quality: undefined }, ...voices].map((v) => {
              const on = settings.voiceId === v.identifier;
              return (
                <Pressable
                  key={v.identifier ?? 'auto'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => { void updateSettings({ voiceId: v.identifier }); void listen(settings.voice, v.identifier); }}
                  style={[styles.voice, { borderColor: on ? c.acc : c.line }]}>
                  <T w={on ? 'bold' : 'regular'}>{v.name}{v.quality === 'Enhanced' ? ' · 고품질' : ''}</T>
                </Pressable>
              );
            })}
          </Section>
        )}

        <Section title="내 정보">
          <Muted>레벨</Muted>
          <Segmented<Level> value={p.level} onChange={(level) => void updateSettings({ profile: { ...p, level } })} options={[{ value: 'beginner', label: '입문' }, { value: 'intermediate', label: '중급' }, { value: 'advanced', label: '상급' }]} />
          <Muted>목표</Muted>
          <Segmented<Goal> value={p.goal} onChange={(goal) => void updateSettings({ profile: { ...p, goal } })} options={[{ value: 'health', label: '건강' }, { value: '5k', label: '5K' }, { value: '10k', label: '10K' }, { value: 'half', label: '하프' }, { value: 'full', label: '풀' }]} />
          <Muted>주에 며칠</Muted>
          <Segmented<number> value={p.daysPerWeek} onChange={(daysPerWeek) => void updateSettings({ profile: { ...p, daysPerWeek } })} options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n}일` }))} />
        </Section>

        <AccountSection />

        <Muted size={12}>폰트: Pretendard, Barlow Condensed (SIL Open Font License 1.1). 효과음과 비트는 앱에서 직접 만든 소리예요.</Muted>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 10 }}>
      <T w="bold" size={17}>{title}</T>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 18, gap: 14, paddingBottom: 40 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  voice: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
});
