import { tr } from '@/lib/lang';
import { formatDuration, formatPace, friendPace, hillPace, isExVoice, runTitle, segmentTitle, type Effort, type RunReport, formatDistance, perUnit } from '@mirun/pace-engine';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, BackHandler, Linking, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskSheet, type Question } from '@/components/ask';
import { Icon, type IconName } from '@/components/icon';
import { Bubble, Fade, Pose, Scene } from '@/components/night';
import { PaceTrack } from '@/components/pace-track';
import { PauseScreen } from '@/components/pause-screen';
import { PaceScoreCard } from '@/components/pace-score';
import { TextLink } from '@/components/parts';
import { reportQuestion } from '@/components/report';
import { RouteMap } from '@/components/route-map';
import { SAVER_AFTER_MS, SaverScreen } from '@/components/saver-screen';
import { Button, Muted, Num, T } from '@/components/ui';
import { Watchers } from '@/components/watchers';
import { musicQuestion } from '@/lib/music';
import { liveUrl, type Reported } from '@/lib/friend';
import { readyToOpen } from '@/lib/open-run';
import { clearSession, getSession, MIN_RUN_M, type RunSession } from '@/lib/session';
import { getApp, refreshRecords, refreshUnfinished, updateSettings, useApp } from '@/lib/store';
import { usePalette } from '@/lib/theme';

export default function RunScreen() {
  const session = getSession();
  if (!session) return <Redirect href="/" />;
  return <Live session={session} />;
}

const EFFORTS: { v: Effort; label: string }[] = [
  { v: 1, label: tr('아주 쉬움', "Very easy") },
  { v: 2, label: tr('쉬움', "Easy") },
  { v: 3, label: tr('적당히 힘듦', "Somewhat hard") },
  { v: 4, label: tr('힘듦', "Hard") },
  { v: 5, label: tr('한계', "All out") },
];

function Live({ session }: { session: RunSession }) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { settings: { profile: { unit = 'km' }, saver = true } } = useApp();
  const s = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [opening, setOpening] = useState(false);
  const [ending, setEnding] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [showMap, setShowMap] = useState(() => !getApp().settings.hideRunMap);
  /** 방금 막은 사람. 막기 자리에 신고가 잠깐 남는다 */
  const [blocked, setBlocked] = useState<Reported | null>(null);
  const [showWho, setShowWho] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<{ report: RunReport; id: string } | null | 'short'>(null);

  useEffect(() => { void session.start(); }, [session]);

  // 화면이 꺼져도 기록되는 폰이면 보통 때처럼 꺼지게 둔다 (배터리의 대부분은 화면이 쓴다). 안 되는 폰(Expo Go 등)만 켜 둔다
  const lit = s.status !== 'finished' && !(s.status !== 'locating' && s.status !== 'countdown' && s.trackingMode === 'background');
  useEffect(() => {
    if (!lit) return;
    void activateKeepAwakeAsync('run').catch(() => undefined);
    return () => { void deactivateKeepAwake('run').catch(() => undefined); };
  }, [lit]);

  // 30초 동안 안 만지면 절전 화면
  const [resting, setResting] = useState(false);
  const touchedAt = useRef(0);
  const canRest = saver && !resting && s.status === 'running' && !ending && !showWho && !question && !result;
  useEffect(() => {
    if (!canRest) return;
    touchedAt.current = Date.now();
    const id = setInterval(() => { if (Date.now() - touchedAt.current >= SAVER_AFTER_MS) setResting(true); }, 3000);
    return () => clearInterval(id);
  }, [canRest]);
  const wake = () => { touchedAt.current = Date.now(); setResting(false); };
  // 안드로이드 뒤로 가기로 달리는 화면이 닫혀 버리지 않게. 위에 다른 화면이 떠 있으면 그 화면은 닫힌다
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []));

  const closeWho = useCallback(() => setShowWho(false), []);
  const closing = useRef(false);
  const close = async (goTo?: string) => {
    if (closing.current) return; // 두 번 누르면 화면이 두 번 닫힌다
    closing.current = true;
    clearSession();
    try {
      await refreshRecords();
      await refreshUnfinished();
    } catch { /* 목록을 못 읽어도 화면은 닫는다 */ }
    router.back();
    if (goTo) router.push(goTo as '/history/[id]' | '/sticker/[id]');
  };

  const finish = async (effort?: Effort) => {
    try {
      const out = await session.finish(effort);
      setResult(out ? { report: out.report, id: out.saved.record.id } : 'short');
    } catch {
      Alert.alert(tr('저장하지 못했어요', "Couldn't save"), tr('기록은 아직 남아 있어요. 폰 저장 공간을 확인하고 다시 눌러 주세요.', "Your run is still here. Check your phone's storage and try again."), [
        { text: tr('나중에', "Later"), style: 'cancel', onPress: () => void close() },
        { text: tr('다시 저장', "Save again"), onPress: () => void finish(effort) },
      ]);
    }
  };

  const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
  const end = () => { session.pause(); setEnding(true); };

  /** 달리는 화면은 따로 떠 있는 창이라 신고 화면을 여기서 직접 띄운다 */
  const reportOne = (who: Reported) => {
    const id = getApp().settings.friendId;
    if (id) setQuestion(reportQuestion(id, who, tr('상대에게는 신고했다고 알리지 않아요.', "They won't be told you reported them."), () => setBlocked(null)));
  };
  const reportSheet = question && <AskSheet q={question} onClose={() => setQuestion(null)} />;

  const voice = session.voice;
  const ex = isExVoice(voice);
  const speaker = { face: ex ? voice : 'coach', name: !ex ? tr('코치', "Coach") : voice === 'exf' ? tr('전여친', "Ex-girlfriend") : tr('전남친', "Ex-boyfriend"), tone: ex ? 'ex' : 'plain' } as const;

  if (result === 'short') {
    return (
      <View style={[styles.fill, { backgroundColor: c.bg }]}>
        <Stage pose="look" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <T w="heavy" size={28} style={styles.tight}>{tr('너무 짧아서 저장 안 했어요', "Too short to save")}</T>
          <T w="semibold" size={17}>{tr(`${MIN_RUN_M}m 넘게 뛰면 기록돼요.`, `Runs over ${MIN_RUN_M}m get recorded.`)}</T>
          <Button kind="go" title={tr('닫기', "Close")} onPress={() => void close()} style={{ marginTop: 16 }} />
        </View>
      </View>
    );
  }
  if (result) {
    const last = s.lastCue?.type === 'finish' ? s.lastCue.text : null;
    return (
      <View style={styles.fill}>
      <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
        <View style={{ paddingTop: insets.top + 8 }}>
          <Scene name="floor" />
          <Fade style={{ top: '40%', bottom: 0 }} />
          <T w="heavy" size={21} style={{ paddingHorizontal: 20 }}>{tr('수고했어요', "Nice work")}</T>
          <Pose name="lie" size={210} style={{ alignSelf: 'center', marginTop: -6 }} />
          <View style={styles.finish}>
            <View style={[styles.baseline, { flexShrink: 1 }]}>
              <Num size={s.distanceM >= 10_000 ? 104 : 128}>{formatDistance(s.distanceM, unit)}</Num>
              <Num size={42}>{unit}</Num>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Muted>{tr('시간', "Time")}</Muted><Num size={32}>{formatDuration(s.elapsedS)}</Num>
              <Muted>{tr('평균', "Average")}</Muted><Num size={32}>{formatPace(s.live.avgPace ?? NaN, unit)}</Num>
            </View>
          </View>
        </View>
        <View style={styles.pad}>
          {result.report.score ? <PaceScoreCard score={result.report.score} /> : <Muted>{s.live.segment.anyPace ? tr('페이스를 안 정하고 뛰어서 점수는 없어요.', "No score, since you ran without a pace.") : tr('페이스 점수는 3분 넘게 뛰어야 나와요.', "You need to run over 3 minutes to get a pace score.")}</Muted>}
          {result.report.highlights.map((h, i) => <T key={i} w="semibold">{h}</T>)}
          {last && <Bubble {...speaker} text={last} />}
          <Button kind="go" title={tr('인스타 스티커 만들기', "Make an Instagram sticker")} onPress={() => void close(`/sticker/${result.id}`)} style={{ marginTop: 10 }} />
          <View style={styles.row}>
            <Button style={styles.fill} title={tr('기록 보기', "See details")} onPress={() => void close(`/history/${result.id}`)} />
            <Button style={styles.fill} title={tr('닫기', "Close")} onPress={() => void close()} />
          </View>
          {s.people.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <T w="heavy" size={19}>{tr('내 페이스를 바꾼 사람', "Who messed with your pace")}</T>
              {s.people.map((p) => (
                <View key={p.id + p.name} style={[styles.person, { borderTopColor: c.line }]}>
                  <T w="semibold" numberOfLines={1} style={styles.fill}>{p.name}</T>
                  <TextLink title={tr('신고하기', "Report")} onPress={() => reportOne(p)} />
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      {reportSheet}
      </View>
    );
  }

  if (s.status === 'ready' || s.status === 'locating' || s.status === 'countdown') {
    // 되살린 러닝은 여기서 그만둬도 저장해 둔 기록이 남는다
    const cancel = () => { if (s.restored) session.leave(); else session.discard(); void close(); };
    if (s.countdown !== null) {
      return (
        <View style={[styles.fill, { backgroundColor: c.bg }]} accessible accessibilityLiveRegion="assertive" accessibilityLabel={`${s.countdown}`}>
          <Scene name={s.countdown >= 3 ? 'count3' : s.countdown === 2 ? 'count2' : 'count1'} />
          <View style={[styles.sheet, { alignItems: 'center', paddingBottom: insets.bottom + 12 }]}>
            <Pose name="set" size={Math.round(Math.min(280, height * 0.33))} />
            <T w="heavy" size={26}>{s.restored ? tr('이어서 출발!', "Back at it!") : tr('곧 출발!', "Here we go!")}</T>
            <Pressable accessibilityRole="button" onPress={cancel} style={styles.under}><T w="semibold" style={styles.underline}>{tr('취소', "Cancel")}</T></Pressable>
          </View>
        </View>
      );
    }
    return (
      <View style={[styles.fill, { backgroundColor: c.bg }]}>
        <Stage pose="look" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <T w="heavy" size={40} style={styles.tight}>{s.error ? tr('출발을 못 했어요', "Couldn't start") : tr('GPS 잡는 중', "Finding GPS")}</T>
          <T w="semibold" size={17}>
            {s.error ?? (s.here?.acc != null ? tr(`지금 오차 ${Math.round(s.here.acc)}m예요. 35m 안으로 들어오면 바로 출발해요. 시간은 아직 안 가요.`, `Accuracy is ${Math.round(s.here.acc)}m right now. We'll start once it's under 35m. The clock isn't running yet.`) : tr('하늘이 보이는 곳이면 더 빨라요. 시간은 아직 안 가요.', "It's faster with a clear view of the sky. The clock isn't running yet."))}
          </T>
          <View style={{ height: 8 }} />
          {s.error && <Button kind="go" title={tr('다시 시도', "Try again")} onPress={() => void session.start()} />}
          <View style={styles.row}>
            {s.error && <Button style={styles.fill} title={tr('설정 열기', "Open Settings")} onPress={() => void Linking.openSettings()} />}
            {!s.error && s.status === 'locating' && <Button kind="white" style={{ flex: 2 }} title={tr('기다리지 않고 출발', "Start without waiting")} onPress={() => session.skipLocating()} />}
            <Button style={[styles.fill, !s.error && { minHeight: 60 }]} title={tr('취소', "Cancel")} onPress={cancel} />
          </View>
          {!s.error && <Pressable accessibilityRole="button" onPress={() => setQuestion(musicQuestion(true))} style={styles.under}><T w="semibold" style={styles.underline}>{tr('노래 먼저 틀기', 'Play music first')}</T></Pressable>}
        </View>
        {reportSheet}
      </View>
    );
  }

  if (ending) {
    return (
      <SafeAreaView style={[styles.fill, { backgroundColor: c.bg }]}>
        <ScrollView contentContainerStyle={styles.pad}>
          <T w="heavy" size={34} style={styles.tight}>{tr('오늘 얼마나\n힘들었어요?', "How hard\nwas that?")}</T>
          <T w="semibold" color={c.mute}>{tr('다음 추천이 여기에 맞춰져요.', "Your next pick is based on this.")}</T>
          {EFFORTS.map((e) => (
            <Pressable key={e.v} accessibilityRole="button" accessibilityLabel={tr(`${e.label}, 5단계 중 ${e.v}`, `${e.label}, ${e.v} out of 5`)} onPress={() => void finish(e.v)} style={({ pressed }) => [styles.effort, { backgroundColor: c.card, opacity: pressed ? 0.6 : 1 }]}>
              <View style={[styles.effortBar, { width: `${e.v * 20}%`, backgroundColor: c.acc }]} />
              <T w="heavy" size={20}>{e.label}</T>
              <Num size={34}>{e.v}</Num>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => void finish()} style={styles.under}><T w="semibold" style={styles.underline}>{tr('모르겠어요, 알아서 추정해 줘요', "Not sure, just estimate it")}</T></Pressable>
          <View style={styles.row}>
            <Button style={styles.fill} title={tr('계속 뛸래', "Keep running")} onPress={() => { setEnding(false); session.resume(); }} />
            <Button style={styles.fill} title={tr('저장 안 하고 버리기', "Discard without saving")} onPress={() => setDiscarding(true)} />
          </View>
        </ScrollView>
        {discarding && (
          <AskSheet
            onClose={() => setDiscarding(false)}
            q={{
              title: tr('정말 버릴까요?', "Really throw it away?"), body: tr(`${formatDistance(s.distanceM, unit)}${unit}, ${formatDuration(s.elapsedS)} 기록이 사라지고 되돌릴 수 없어요.`, `${formatDistance(s.distanceM, unit)}${unit} in ${formatDuration(s.elapsedS)} will be gone for good.`), art: { pose: 'lie' },
              acts: [{ title: tr('안 버릴래', "Keep it"), kind: 'white' }, { title: tr('버리기', "Throw away"), onPress: () => { session.discard(); void close(); } }],
            }}
          />
        )}
      </SafeAreaView>
    );
  }

  const seg = s.live.segment;
  const lastPick = s.crew?.last && friendPace(s.crew.last.move);
  const cue = s.lastCue;

  const shareLink = async (code: string) => {
    await Share.share({ message: tr(`나 지금 뛰는 중. 내 페이스 네가 바꿔 봐. 앱 없이 바로 돼\n${liveUrl(code, getApp().settings.liveLink)}`, `I'm running right now and you control my pace. No app needed\n${liveUrl(code, getApp().settings.liveLink)}`) }).catch(() => undefined);
  };
  /** 되돌릴 수 있으니 뛰면서 한 번에 되게 묻지 않는다 */
  const friendsOnly = (on: boolean) => {
    tap();
    if (!session.friendsOnly(on)) Alert.alert(tr('연결이 잠깐 끊겼어요', "Connection dropped for a moment"), tr('조금 뒤에 다시 눌러 주세요.', "Try again in a moment."));
  };
  const linkPressed = async () => {
    const code = getApp().settings.friendId?.code;
    if (s.crew && code) {
      const { only } = s.crew;
      setQuestion({
        title: only ? tr('친구만 보는 중이에요', "Friends only") : tr('링크가 열려 있어요', "Your link is open"), art: { pose: 'look' },
        body: only ? tr('모르는 사람에게는 안 뛰는 중으로 보여요. 이번 러닝이 끝나면 풀려요.', "Strangers will see you as not running. This resets after this run.") : tr('링크로 들어온 누구나 내 페이스를 보고 바꿀 수 있어요. 어디서 뛰는지는 안 보여요.', "Anyone with the link can see your pace and change it. They can't see where you are."),
        acts: [
          only ? { title: tr('모르는 사람도 다시 받기', "Let strangers back in"), onPress: () => friendsOnly(false) } : { title: tr('모르는 사람 다 내보내기', "Kick out all strangers"), onPress: () => friendsOnly(true) },
          { title: tr('링크 보내기', "Send link"), kind: 'white', onPress: () => void shareLink(code) },
          { title: tr('이번 러닝은 링크 닫기', "Close the link for this run"), kind: 'white', onPress: () => session.closeLink() },
          { title: tr('취소', "Cancel"), kind: 'plain' },
        ],
      });
      return;
    }
    if (opening) return;
    setOpening(true);
    try {
      const id = await readyToOpen();
      session.openLink(id);
      await shareLink(id.code);
    } catch (e) {
      Alert.alert(tr('링크를 못 열었어요', "Couldn't open the link"), e instanceof Error ? e.message : String(e));
    } finally { setOpening(false); }
  };
  const { currentPace: pace, paceBand: band, grade } = s.live;
  // 그냥 뛰기는 끝이 없고, 전 애인 뛰어옴은 언제 바뀔지 비밀이라 진행 막대가 없다
  const noBar = session.plan.mode === 'free' || session.plan.surprise;
  /** 인터벌의 쉬는 시간이면 남은 초 */
  const restS = !s.planDone && seg.kind === 'jog' && seg.durationS !== undefined ? Math.ceil(seg.durationS * (1 - s.live.segmentProgress)) : null;
  /** 맞출 페이스가 없음: 안 정했거나, 플랜을 다 뛰고 더 뛰는 중 */
  const loose = !!seg.anyPace || s.planDone;
  const off = !loose && seg.kind !== 'jog' && pace != null && !s.paceSettling && (pace < band.fast - seg.tolerance || pace > band.slow + seg.tolerance);
  const pct = Math.round(Math.abs(grade) * 100);
  const hill = pct >= 2 ? (grade > 0 ? 'up' : 'down') : null;
  /** 언덕을 반영한 지금 목표 */
  const target = hill === 'up' ? hillPace(band) : s.live.targetPace;
  const gap = pace === null ? 0 : Math.round(perUnit(Math.abs(pace - target), unit));

  /** 맨 위 색 판: 지금 뭘 하면 되는지 한마디. 주황 = 벗어남, 하늘 = 괜찮음, 하양 = 맞출 게 없음 */
  const plate = restS !== null ? { color: c.sup, text: tr('걸어도 돼요', "You can walk"), top: tr('다시 뛰기까지', "Next rep in"), sub: tr('서 있어도 돼요', "Standing is fine too") }
    : loose ? { color: '#ffffff', text: hill ? tr(`${hill === 'up' ? '오르막' : '내리막'} ${pct}%`, `${hill === 'up' ? 'Uphill' : 'Downhill'} ${pct}%`) : tr('마음대로 뛰는 중', "Running free"), top: tr('목표 없음', "No target"), sub: tr(`1${unit}마다 기록만`, `Just splits every ${unit}`) }
      : {
        ...(off && s.live.closing ? { color: c.sup, text: pace !== null && pace > target ? tr('좋아요, 조금만 더', 'Good, a bit more') : tr('좋아요, 그대로 늦춰요', 'Good, keep easing') }
          : off ? { color: c.acc, text: tr(`${gap}초 ${pace > target ? '느려요' : '빨라요'}`, `${gap}s ${pace > target ? 'too slow' : 'too fast'}`) }
          : hill ? { color: c.sup, text: tr(`${hill === 'up' ? '오르막' : '내리막'} ${pct}%`, `${hill === 'up' ? 'Uphill' : 'Downhill'} ${pct}%`) }
            : pace === null || s.paceSettling ? { color: '#ffffff', text: tr('페이스 재는 중', "Reading your pace") }
              : { color: c.sup, text: seg.kind === 'jog' ? tr('편하게 가요', "Take it easy") : tr('딱 좋아요', "Right on") }),
        top: segmentTitle(seg).name,
        sub: hill === 'up' ? tr(`${formatPace(s.live.targetPace, unit)}에서 ${formatPace(target, unit)}로 늦춤`, `Eased from ${formatPace(s.live.targetPace, unit)} to ${formatPace(target, unit)}`) : tr(`목표 ${formatPace(target, unit)} ±${Math.round(perUnit(seg.tolerance, unit))}초`, `Target ${formatPace(target, unit)} ±${Math.round(perUnit(seg.tolerance, unit))}s`),
      };
  const gps = s.gpsWeak ? (s.here ? tr('GPS가 약해요. 하늘이 보이는 곳으로 가 주세요', "GPS is weak. Move somewhere with open sky") : tr('GPS 잡는 중이에요. 하늘이 보이는 곳으로 가 주세요', "Finding GPS. Move somewhere with open sky"))
    : s.crew ? (s.crew.online ? tr(`${s.crew.only ? '친구만 ' : ''}${s.crew.watching}명 보는 중, 누군지 보기`, `${s.crew.watching} ${s.crew.only ? 'friends ' : ''}watching, see who`) : tr('링크 연결 중', "Connecting link")) : tr('GPS 정상', "GPS is good");
  const small = height < 740;
  const digits = Math.round(Math.min(small ? 132 : 180, width * 0.46));

  const byFriend = cue?.type === 'friend' && s.crew?.last;
  const talk = cue?.type === 'hr_high' ? { face: 'coach', name: tr('심박 경고', "Heart rate alert"), tone: 'alert' } as const
    : byFriend ? { face: 'coach', name: tr(`${byFriend.name}님이 바꿨어요`, `${byFriend.name} changed it`), tone: 'plain' } as const : speaker;

  const tool = (icon: IconName, name: string, on: boolean, press: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={press} style={({ pressed }) => [styles.tool, on && { backgroundColor: '#ffffff' }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={25} color={on ? '#000000' : '#ffffff'} />
    </Pressable>
  );

  if (resting && s.status === 'running' && !showWho && !question) {
    return <SaverScreen s={s} unit={unit} plate={plate} restS={restS} onWake={wake} />;
  }

  return (
    <View onTouchStart={() => { touchedAt.current = Date.now(); }} style={[styles.fill, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole={s.crew ? 'button' : undefined} accessibilityHint={s.crew ? tr('누가 보고 있는지 보기', "See who's watching") : undefined}
          disabled={!s.crew} onPress={() => setShowWho(true)} style={({ pressed }) => [{ flex: 1, minHeight: 46, justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
          <T w="heavy" size={17} numberOfLines={1}>{runTitle(session.plan)}</T>
          <T size={13} w={s.gpsWeak ? 'bold' : 'regular'} color={s.gpsWeak ? c.accText : c.mute} numberOfLines={2} style={s.crew?.online && !s.gpsWeak && styles.underline}>{gps}</T>
        </Pressable>
        {tool('music', tr('노래 틀기', 'Play music'), false, () => setQuestion(musicQuestion(s.trackingMode !== 'background')))}
        {tool('pin', showMap ? tr('지도 닫기', "Close map") : tr('지도 보기', "Open map"), showMap, () => { setShowMap(!showMap); void updateSettings({ hideRunMap: showMap }); })}
        {tool(s.muted ? 'mute' : 'sound', s.muted ? tr('코치 소리 켜기', "Unmute coach") : tr('코치 소리 끄기', "Mute coach"), s.muted, () => { session.setMuted(!s.muted); void updateSettings({ muted: !s.muted }); })}
        {s.friendAvailable && tool('share', s.crew ? tr('내 링크 관리', "Manage my link") : opening ? tr('링크 여는 중', "Opening link") : tr('링크 다시 열기', "Reopen link"), false, () => void linkPressed())}
      </View>

      <View style={[styles.plate, { backgroundColor: plate.color, minHeight: small ? 60 : 74 }]}>
        <T w="heavy" size={small ? 27 : 32} color="#000000" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, letterSpacing: -1.2 }}>{plate.text}</T>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          <T w="heavy" size={15} color="#000000" numberOfLines={1}>{plate.top}</T>
          <T w="semibold" size={14} color="#000000" numberOfLines={1}>{plate.sub}</T>
        </View>
        {!noBar && <View style={[styles.progress, { width: `${Math.round(s.live.segmentProgress * 100)}%` }]} />}
      </View>

      <View accessible accessibilityLabel={restS !== null ? tr(`다시 뛰기까지 ${restS}초`, `${restS} seconds until the next rep`) : tr(`지금 페이스 ${formatPace(pace ?? NaN, unit)}`, `Current pace ${formatPace(pace ?? NaN, unit)}`)}>
        <Num size={digits} style={{ textAlign: 'center', letterSpacing: -4 }}>{restS !== null ? formatDuration(restS) : formatPace(pace ?? NaN, unit)}</Num>
      </View>

      <View style={[styles.view, showMap && { maxHeight: 420 }]}>
        {showMap
          ? <RouteMap track={s.track} live rev={Math.floor(s.elapsedS / 3)} here={s.here} style={styles.fill} />
          : <PaceTrack pace={pace} target={target} tolerance={seg.tolerance} mode={restS !== null ? 'rest' : loose || seg.kind === 'jog' ? 'free' : 'target'} />}
      </View>

      <View style={styles.stats}>
        <Stat label={tr(`거리 (${unit})`, `Distance (${unit})`)} value={formatDistance(s.distanceM, unit)} />
        <Stat label={tr('시간', "Time")} value={formatDuration(s.elapsedS)} />
        <Stat label={tr('평균', "Average")} value={formatPace(s.live.avgPace ?? NaN, unit)} />
      </View>

      <View style={styles.talk}>
        <View style={{ flex: 1 }}><Bubble {...talk} text={cue?.text ?? tr('출발!', "Go!")} narrow={!!s.crew?.last || !!blocked} /></View>
        {(s.crew?.last || blocked) && (
          <View style={{ gap: 8 }}>
            {s.crew?.last && (
              <Pressable accessibilityRole="button" accessibilityLabel={tr(`${s.crew.last.name}님 막기`, `Block ${s.crew.last.name}`)} onPress={() => setBlocked(session.blockLast())} style={[styles.block, { backgroundColor: c.card }]}>
                <T w="bold" size={13} numberOfLines={1}>{s.crew.last.name}</T>
                <T w="bold" size={13} color={c.accText}>{tr('막기', "Block")}</T>
              </Pressable>
            )}
            {!s.crew?.last && blocked && (
              <Pressable accessibilityRole="button" accessibilityLabel={tr(`막은 ${blocked.name}님 신고하기`, `Report ${blocked.name}, who you blocked`)} onPress={() => reportOne(blocked)} style={[styles.block, { backgroundColor: c.card }]}>
                <T w="bold" size={13} color={c.mute}>{tr('막았어요', "Blocked")}</T>
                <T w="bold" size={13} color={c.accText}>{tr('신고', "Report")}</T>
              </Pressable>
            )}
            {s.crew && !s.crew.only && (
              <Pressable accessibilityRole="button" accessibilityLabel={tr('모르는 사람 다 내보내기', "Kick out all strangers")} onPress={() => friendsOnly(true)} style={[styles.block, { backgroundColor: c.card }]}>
                <T w="bold" size={13}>{tr('모르는 사람', "Strangers")}</T>
                <T w="bold" size={13} color={c.accText}>{tr('다 내보내기', "Kick all")}</T>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {(s.planDone || s.trackingMode === 'foreground' || s.beat || lastPick) && (
        <T size={13} w="semibold" color={s.planDone ? c.sup : c.mute} numberOfLines={1} style={{ paddingHorizontal: 20 }}>
          {s.planDone ? tr('오늘 플랜 끝! 더 뛰어도 되고, 끝내도 돼요.', "Today's plan is done! Keep going or call it.")
            : s.trackingMode === 'foreground' ? tr('이 기기에선 화면이 켜져 있어야 기록돼요.', "On this device, the screen has to stay on to record.")
              : lastPick && s.crew?.last ? tr(`마지막으로 바꾼 사람: ${s.crew.last.name}, ${lastPick.name}`, `Last change: ${s.crew.last.name}, ${lastPick.name}`)
                : s.beat ? tr(`${s.beat.bpm} BPM, 발을 비트에 맞춰요`, `${s.beat.bpm} BPM, step to the beat`) : ''}
        </T>
      )}

      <View style={[styles.row, { paddingHorizontal: 20 }]}>
        <Button kind="white" style={{ flex: 2 }} title={tr('멈추기', "Pause")} disabled={s.status !== 'running'} onPress={() => { tap(); session.pause(); }} />
        <Button kind="dark" style={styles.fill} title={tr('끝내기', "Finish")} onPress={end} />
      </View>
      {showWho && s.crew && (
        <Watchers
          crew={s.crew} onClose={closeWho} onReport={reportOne} onFriendsOnly={friendsOnly}
          onBlock={(p) => { tap(); if (!session.block(p)) Alert.alert(tr('연결이 잠깐 끊겼어요', "Connection dropped for a moment"), tr('조금 뒤에 다시 눌러 주세요.', "Try again in a moment.")); }}
        />
      )}
      {s.status === 'paused' && <PauseScreen s={s} unit={unit} voice={voice} onResume={() => { tap(); wake(); session.resume(); }} onEnd={end} />}
      {reportSheet}
    </View>
  );
}

/** 밤 트랙 위에 졸라맨이 서 있는 배경 (GPS 기다릴 때, 너무 짧을 때) */
function Stage({ pose }: { pose: 'look' }) {
  const { height, width } = useWindowDimensions();
  const size = Math.round(Math.min(300, height * 0.36));
  return (
    <>
      <Scene name="track" />
      <Pose name={pose} size={size} style={{ position: 'absolute', top: height * 0.16, left: (width - size) / 2 }} />
      <Fade style={{ top: '48%', bottom: 0 }} />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted>{label}</Muted>
      <Num size={42}>{value}</Num>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { padding: 20, gap: 12 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, gap: 8 },
  tight: { letterSpacing: -1.5 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  finish: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: -30 },
  effort: { height: 64, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  effortBar: { position: 'absolute', left: 0, bottom: 0, height: 7 },
  under: { minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 10, minHeight: 54 },
  tool: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, overflow: 'hidden' },
  progress: { position: 'absolute', left: 0, bottom: 0, height: 6, backgroundColor: '#000000' },
  // 말풍선이 네 줄이 되면 레인이 줄어들어서 아래 버튼이 화면 밖으로 안 밀린다
  view: { flex: 1, minHeight: 60, maxHeight: 260, overflow: 'hidden' },
  stats: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 8 },
  talk: { minHeight: 104, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 6 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 6 },
  block: { minHeight: 48, maxWidth: 96, borderRadius: 14, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
});
