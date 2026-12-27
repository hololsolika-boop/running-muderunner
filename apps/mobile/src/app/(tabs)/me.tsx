import { changeLang, getLang, tr, type Lang } from '@/lib/lang';
import type { Cue, Goal } from '@mirun/pace-engine';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AboutSection } from '@/components/about-section';
import { ask } from '@/components/ask';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Bubble, Hero } from '@/components/night';
import { Section, SwitchRow, TextLink } from '@/components/parts';
import { Button, Muted, Segmented, T } from '@/components/ui';
import { getSession } from '@/lib/session';
import type { Settings } from '@/lib/storage';
import { updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';
import { TtsSpeaker } from '@/lib/voice';

type Voice = Settings['voice'];

/** 진짜 대사를 그대로 쓴다. 대사를 바꾸면 여기 글도 같이 */
const SAMPLE: Record<Voice, Cue> = {
  calm: { type: 'too_fast', t: 0, text: tr('살짝 늦춰 볼까요.', "Ease off just a little."), clips: [{ id: 'base.calm.fast_warn.01' }], speak: true, tone: 'slow_down', mood: 'chill' },
  roast: { type: 'too_fast', t: 0, text: tr('진정해. 아무도 안 쫓아와. 아직은.', "Easy. Nobody's chasing you. Yet."), clips: [{ id: 'base.roast.fast_warn.03' }], speak: true, tone: 'slow_down', mood: 'annoyed' },
  spicy: { type: 'too_fast', t: 0, text: tr('야 시발 너무 빠른데? 브레이크 좀 밟아.', "Holy shit, slow down. Find the brakes."), clips: [{ id: 'base.spicy.fast_warn.01' }], speak: true, tone: 'slow_down', mood: 'annoyed' },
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
  const preview = useRef<TtsSpeaker | null>(null);

  useEffect(() => { return () => { preview.current?.stop(); preview.current = null; }; }, []);

  const listen = async (voice: Voice) => {
    preview.current?.stop();
    const s = new TtsSpeaker({ earcons: settings.earcons, voice });
    preview.current = s;
    await s.init();
    if (preview.current !== s) { s.stop(); return; } // 준비하는 동안 다시 눌렀거나 화면을 나갔다
    s.say(SAMPLE[voice]);
  };

  const pickVoice = (v: Voice) => {
    if (v === 'spicy' && !settings.adultConfirmed) {
      ask({
        title: tr('욕 모드, 19세 이상만', "Swearing mode, 19+ only"), body: tr('코치가 욕을 섞어서 말해요. 사람을 깎아내리는 욕은 안 하고, 상황에 대한 감탄사만 써요. 만 19세 이상이고 켜는 데 동의해요?', "Your coach will swear at you. Nothing that puts you down as a person, just swearing at the situation. Are you 19 or older and okay with turning this on?"), art: { icon: 'devil' },
        acts: [{ title: tr('19세 이상, 켤게요', "I'm 19+, turn it on"), onPress: () => void updateSettings({ adultConfirmed: true, voice: 'spicy' }) }, { title: tr('취소', "Cancel") }],
      });
      return;
    }
    void updateSettings({ voice: v });
  };

  const intervalKey = (Object.keys(INTERVALS) as IntervalKey[]).find((k) => INTERVALS[k].mild === settings.intervals.mild && INTERVALS[k].severe === settings.intervals.severe) ?? 'normal';

  const pickLang = (lang: Lang) => {
    if (getSession()) { Alert.alert(tr('지금은 뛰는 중이에요', "You're running right now"), tr('러닝을 끝내고 바꿔 주세요.', 'Finish your run first, then switch.')); return; }
    void changeLang(lang).catch(() => Alert.alert(tr('언어를 못 바꿨어요', "Couldn't switch language"), tr('앱을 껐다가 다시 켜 주세요.', 'Close the app and open it again.')));
  };

  const set = (patch: Partial<Settings>) => void updateSettings(patch);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <Hero style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 16 }}>
        <T w="heavy" size={21} style={{ marginBottom: 12 }}>{tr('나', "Me")}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('내 프로필 바꾸기', "Edit my profile")} onPress={() => router.push('/profile')} style={({ pressed }) => [styles.me, { opacity: pressed ? 0.7 : 1 }]}>
          <Avatar icon={settings.icon} code={settings.friendId?.code ?? ''} size={68} />
          <View style={{ flex: 1 }}>
            <T w="heavy" size={24} numberOfLines={1}>{settings.nickname || tr('이름 없음', "No name")}</T>
            <T size={15} w="semibold">{tr('프로필 바꾸기', "Edit profile")}</T>
          </View>
          <Icon name="next" size={22} />
        </Pressable>
      </Hero>

      <View style={{ paddingHorizontal: 20 }}>
        <Section title={tr('코치 말투', "Coach style")} first>
          <Segmented<Voice> value={settings.voice} onChange={pickVoice} options={[{ value: 'calm', label: tr('친절', "Kind") }, { value: 'roast', label: tr('놀림', "Savage") }, { value: 'spicy', label: tr('욕 (19+)', "Sweary (19+)") }]} />
          <Bubble face="coach" name={tr('코치', "Coach")} text={SAMPLE[settings.voice].text} />
          <Muted>
            {settings.voice === 'calm' ? tr('차분한 코치처럼 말해요.', "Talks like a calm coach.") : settings.voice === 'roast' ? tr('친구처럼 놀리면서 말해요. 페이스만 놀리고 외모·나이·성별은 안 건드려요.', "Teases you like a friend would. Only about your pace, never your looks, age or gender.") : tr('욕을 섞어서 말해요.', "Swears while coaching you.")}
          </Muted>
          <Muted>{tr('코치 목소리는 AI로 만든 음성이에요.', "The coach's voice is AI-generated.")}</Muted>
          <Button kind="white" title={tr('미리 듣기', "Preview")} icon={<Icon name="play" size={20} color="#000000" />} onPress={() => void listen(settings.voice)} />
          {settings.adultConfirmed && <TextLink title={tr('욕 모드 동의 취소', "Withdraw consent for swearing mode")} onPress={() => set({ adultConfirmed: false })} style={{ alignSelf: 'flex-start' }} />}
        </Section>

        <Section title={tr('잔소리 간격', "How often to nag")}>
          <Segmented<IntervalKey> value={intervalKey} onChange={(k) => set({ intervals: { ...INTERVALS[k] } })} options={[{ value: 'relaxed', label: tr('느긋', "Chill") }, { value: 'normal', label: tr('기본', "Normal") }, { value: 'tight', label: tr('빡빡', "Strict") }]} />
          <Muted>{tr(`목표 페이스 허용 범위 안이면 조용해요. 벗어나면 살짝 ${settings.intervals.mild}초, 좀 ${settings.intervals.medium}초, 많이 ${settings.intervals.severe}초마다 다시 말해요.`, `Stays quiet while you're within range of your target. When you're off, it speaks up every ${settings.intervals.mild}s if you're slightly off, ${settings.intervals.medium}s if you're off, and ${settings.intervals.severe}s if you're way off.`)}</Muted>
          <SwitchRow title={tr('말 앞 효과음', "Sound before each cue")} about={tr('빨리는 올라가는 소리, 천천히는 내려가는 소리', "Rising tone means speed up, falling tone means slow down")} value={settings.earcons} onChange={(earcons) => set({ earcons })} />
          <SwitchRow title={tr('코치 소리 끄기', "Mute coach")} about={tr('말과 효과음이 안 나와요. 달리는 중에도 끌 수 있어요.', "No talking, no sounds. You can also mute mid-run.")} value={!!settings.muted} onChange={(muted) => set({ muted })} />
        </Section>

        <Section title={tr('뛸 때 도와주기', "While you run")}>
          <SwitchRow title={tr('경사에 맞춰 목표 바꾸기', "Adjust target for hills")} about={tr('오르막에선 목표를 늦추고, 내리막에선 조금 빨라져도 봐줘요. 폰의 기압계로 재고, 없으면 GPS 고도를 써요.', "Eases your target uphill and lets you go a bit faster downhill. Uses your phone's barometer, or GPS altitude if it doesn't have one.")} value={settings.hills} onChange={(hills) => set({ hills })} />
          <SwitchRow title={tr('멈춰 서면 시간도 멈추기', "Auto-pause")} about={tr('신호등처럼 6~10초쯤 서 있으면 저절로 멈추고, 다시 움직이면 저절로 이어져요.', "Pauses by itself when you stand still for 6 to 10 seconds, like at a red light, and picks up again when you move.")} value={settings.autoPause} onChange={(autoPause) => set({ autoPause })} />
          <SwitchRow title={tr('절전 화면', "Battery saver screen")} about={tr('뛰는 중 30초 동안 안 만지면 페이스만 남은 검은 화면으로 바뀌어요. 누르면 돌아와요. 배터리가 덜 닳아요.', "If you don't touch the screen for 30 seconds mid-run, it turns black with just your pace. Tap to come back. Saves battery.")} value={settings.saver !== false} onChange={(saver) => set({ saver })} />
          <SwitchRow title={tr('기어별 비트', "Beat for each gear")} about={tr('비트 한 번에 발 한 번. 발걸음을 맞추면 목표 페이스에 저절로 가까워져요. 코치가 말할 땐 작아져요.', "One step per beat. Match your feet to it and you'll drift toward your target pace. It gets quieter when the coach talks.")} value={settings.beats} onChange={(beats) => set({ beats })} />
        </Section>

        <Section title={tr('언어', 'Language')}>
          <Segmented<Lang> value={getLang()} onChange={pickLang} options={[{ value: 'ko', label: '한국어' }, { value: 'en', label: 'English' }]} />
          <Muted>{tr('화면과 코치 목소리가 바뀌어요. 바꾸면 앱이 다시 켜져요.', 'Changes the screens and voices. The app restarts when you switch.')}</Muted>
        </Section>

        <Section title={tr('거리 단위', "Distance unit")}>
          <Segmented<'km' | 'mi'> value={p.unit ?? 'km'} onChange={(unit) => set({ profile: { ...p, unit } })} options={[{ value: 'km', label: 'km' }, { value: 'mi', label: tr('마일', "miles") }]} />
          <Muted>{tr('화면, 스티커, 코치가 읽어 주는 숫자가 바뀌어요. 다음 러닝부터 적용돼요.', "Changes the screens, stickers and the numbers your coach reads out. Applies from your next run.")}</Muted>
        </Section>

        <Section title={tr('내 목표', "My goal")}>
          <Segmented<Goal> value={p.goal} onChange={(goal) => set({ profile: { ...p, goal } })} options={[{ value: 'health', label: tr('건강', "Health") }, { value: '5k', label: '5K' }, { value: '10k', label: '10K' }, { value: 'half', label: tr('하프', "Half") }, { value: 'full', label: tr('풀', "Full") }]} />
          <T w="semibold">{tr('일주일에 며칠', "Days per week")}</T>
          <Segmented<number> value={p.daysPerWeek} onChange={(daysPerWeek) => set({ profile: { ...p, daysPerWeek } })} options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: tr(`${n}일`, `${n}`) }))} />
        </Section>

        <AboutSection />
        <Muted size={12}>{tr('폰트: Pretendard, Barlow Condensed (SIL Open Font License 1.1). 효과음과 비트는 앱에서 직접 만든 소리예요.', "Fonts: Pretendard, Barlow Condensed (SIL Open Font License 1.1). Sound effects and beats were made for this app.")}</Muted>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
