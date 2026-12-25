import type { Cue, Goal } from '@mirun/pace-engine';
import type * as Speech from 'expo-speech';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountSection } from '@/components/account-section';
import { ask } from '@/components/ask';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Bubble, Hero } from '@/components/night';
import { Section, SwitchRow, TextLink } from '@/components/parts';
import { Button, Muted, Segmented, T } from '@/components/ui';
import type { Settings } from '@/lib/storage';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { listKoreanVoices, TtsSpeaker } from '@/lib/voice';

type Voice = Settings['voice'];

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
  const insets = useSafeAreaInsets();
  const p = settings.profile;
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const preview = useRef<TtsSpeaker | null>(null);

  useEffect(() => { void listKoreanVoices().then(setVoices); return () => { preview.current?.stop(); preview.current = null; }; }, []);

  const listen = async (voice: Voice, voiceId = settings.voiceId) => {
    preview.current?.stop();
    const s = new TtsSpeaker({ earcons: settings.earcons, voiceId });
    preview.current = s;
    await s.init();
    if (preview.current !== s) { s.stop(); return; } // 준비하는 동안 다른 목소리를 눌렀거나 화면을 나갔다
    s.say(SAMPLE[voice]);
  };

  const pickVoice = (v: Voice) => {
    if (v === 'spicy' && !settings.adultConfirmed) {
      ask({
        title: '욕 모드, 19세 이상만', body: '코치가 욕을 섞어서 말해요. 사람을 깎아내리는 욕은 안 하고, 상황에 대한 감탄사만 써요. 만 19세 이상이고 켜는 데 동의해요?', art: { icon: 'devil' },
        acts: [{ title: '19세 이상, 켤게요', onPress: () => void updateSettings({ adultConfirmed: true, voice: 'spicy' }) }, { title: '취소' }],
      });
      return;
    }
    void updateSettings({ voice: v });
  };

  const intervalKey = (Object.keys(INTERVALS) as IntervalKey[]).find((k) => INTERVALS[k].mild === settings.intervals.mild && INTERVALS[k].severe === settings.intervals.severe) ?? 'normal';

  const set = (patch: Partial<Settings>) => void updateSettings(patch);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <Hero style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 16 }}>
        <T w="heavy" size={21} style={{ marginBottom: 12 }}>나</T>
        <Pressable accessibilityRole="button" accessibilityLabel="내 프로필 바꾸기" onPress={() => router.push('/profile')} style={({ pressed }) => [styles.me, { opacity: pressed ? 0.7 : 1 }]}>
          <Avatar icon={settings.icon} code={settings.friendId?.code ?? ''} size={68} />
          <View style={{ flex: 1 }}>
            <T w="heavy" size={24} numberOfLines={1}>{settings.nickname || '이름 없음'}</T>
            <T size={15} w="semibold">프로필 바꾸기</T>
          </View>
          <Icon name="next" size={22} />
        </Pressable>
      </Hero>

      <View style={{ paddingHorizontal: 20 }}>
        <Section title="코치 말투" first>
          <Segmented<Voice> value={settings.voice} onChange={pickVoice} options={[{ value: 'calm', label: '친절' }, { value: 'roast', label: '놀림' }, { value: 'spicy', label: '욕 (19+)' }]} />
          <Bubble face="coach" name="코치" text={SAMPLE[settings.voice].text} />
          <Muted>
            {settings.voice === 'calm' ? '차분한 코치처럼 말해요.' : settings.voice === 'roast' ? '친구처럼 놀리면서 말해요. 페이스만 놀리고 외모·나이·성별은 안 건드려요.' : '욕을 섞어요. 심박 경고는 욕 없이 진지하게 말해요.'}
          </Muted>
          <Button kind="white" title="미리 듣기" icon={<Icon name="play" size={20} color="#000000" />} onPress={() => void listen(settings.voice)} />
          {settings.adultConfirmed && <TextLink title="욕 모드 동의 취소" onPress={() => set({ adultConfirmed: false })} style={{ alignSelf: 'flex-start' }} />}
        </Section>

        <Section title="잔소리 간격">
          <Segmented<IntervalKey> value={intervalKey} onChange={(k) => set({ intervals: { ...INTERVALS[k] } })} options={[{ value: 'relaxed', label: '느긋' }, { value: 'normal', label: '기본' }, { value: 'tight', label: '빡빡' }]} />
          <Muted>목표 페이스 허용 범위 안이면 조용해요. 벗어나면 살짝 {settings.intervals.mild}초, 좀 {settings.intervals.medium}초, 많이 {settings.intervals.severe}초마다 다시 말해요.</Muted>
          <SwitchRow title="말 앞 효과음" about="빨리는 올라가는 소리, 천천히는 내려가는 소리" value={settings.earcons} onChange={(earcons) => set({ earcons })} />
          <SwitchRow title="코치 소리 끄기" about="심박 경고는 그래도 말해요" value={!!settings.muted} onChange={(muted) => set({ muted })} />
        </Section>

        <Section title="뛸 때 도와주기">
          <SwitchRow title="경사에 맞춰 목표 바꾸기" about="오르막에선 목표를 늦추고, 내리막에선 조금 빨라져도 봐줘요. 폰의 기압계로 재고, 없으면 GPS 고도를 써요." value={settings.hills} onChange={(hills) => set({ hills })} />
          <SwitchRow title="멈춰 서면 시간도 멈추기" about="신호등처럼 6~10초쯤 서 있으면 저절로 멈추고, 다시 움직이면 저절로 이어져요." value={settings.autoPause} onChange={(autoPause) => set({ autoPause })} />
          <SwitchRow title="기어별 비트" about="비트 한 번에 발 한 번. 발걸음을 맞추면 목표 페이스에 저절로 가까워져요. 코치가 말할 땐 작아져요." value={settings.beats} onChange={(beats) => set({ beats })} />
        </Section>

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
                  onPress={() => { set({ voiceId: v.identifier }); void listen(settings.voice, v.identifier); }}
                  style={[styles.voice, { backgroundColor: on ? '#ffffff' : c.card }]}>
                  <T w="heavy" color={on ? '#000000' : c.ink} style={{ flex: 1 }}>{v.name}{v.quality === 'Enhanced' ? ', 고품질' : ''}</T>
                  <Icon name="play" size={20} color={on ? '#000000' : '#ffffff'} />
                </Pressable>
              );
            })}
          </Section>
        )}

        <Section title="거리 단위">
          <Segmented<'km' | 'mi'> value={p.unit ?? 'km'} onChange={(unit) => set({ profile: { ...p, unit } })} options={[{ value: 'km', label: 'km' }, { value: 'mi', label: '마일' }]} />
          <Muted>화면, 스티커, 코치가 읽어 주는 숫자가 바뀌어요. 다음 러닝부터 적용돼요.</Muted>
        </Section>

        <Section title="내 목표">
          <Segmented<Goal> value={p.goal} onChange={(goal) => set({ profile: { ...p, goal } })} options={[{ value: 'health', label: '건강' }, { value: '5k', label: '5K' }, { value: '10k', label: '10K' }, { value: 'half', label: '하프' }, { value: 'full', label: '풀' }]} />
          <T w="semibold">일주일에 며칠</T>
          <Segmented<number> value={p.daysPerWeek} onChange={(daysPerWeek) => set({ profile: { ...p, daysPerWeek } })} options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n}일` }))} />
        </Section>

        <AccountSection />
        <Muted size={12}>폰트: Pretendard, Barlow Condensed (SIL Open Font License 1.1). 효과음과 비트는 앱에서 직접 만든 소리예요.</Muted>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  voice: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 14, paddingHorizontal: 16 },
});
