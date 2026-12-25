import { rankFunnyLines, stickerQuote } from '@mirun/track-art';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Scene } from '@/components/night';
import { STICKER_WIDTH, TrackSticker, type StickerLayout, type StickerTheme } from '@/components/track-sticker';
import { Button, Muted, Segmented, T } from '@/components/ui';
import { captureSticker, captureStory, copySticker, saveStickerToPhotos, shareStickerSheet, shareToInstagramStory } from '@/lib/share-sticker';
import { loadRun, type SavedRun } from '@/lib/storage';
import { needsSample, withSample } from '@/lib/testing';
import { usePalette } from '@/lib/theme';

/**
 * 러닝 한 번의 인스타 스토리 스티커 만들기.
 * 배경 사진을 고르면 사진과 스티커가 합쳐진 스토리 한 장(9:16)으로 저장·복사·공유하고, 안 고르면 스티커만 투명 PNG로 나간다.
 * 인스타 바로 보내기는 사진과 스티커를 따로 넘겨서, 인스타 안에서 스티커를 옮길 수 있다.
 */
export default function StickerScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [run, setRun] = useState<SavedRun | null | undefined>();
  const [theme, setTheme] = useState<StickerTheme>('fire');
  const [layout, setLayout] = useState<StickerLayout>('full');
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [showQuote, setShowQuote] = useState(true);
  const [bg, setBg] = useState<string | null>(null);
  const [bgReady, setBgReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const stage = useRef<ComponentRef<typeof View>>(null);
  const size = useRef({ width: STICKER_WIDTH, height: 400 });

  useEffect(() => { void loadRun(id).then(setRun); }, [id]);

  if (run === undefined) return <View style={[styles.fill, { backgroundColor: c.bg }]} />;
  if (run === null) return <View style={[styles.fill, styles.pad, { backgroundColor: c.bg }]}><Muted>기록을 찾을 수 없어요.</Muted></View>;

  /** 시험할 때만: 거의 안 뛴 기록은 예시 경로와 숫자로 보여 준다 */
  const sample = needsSample(run);
  const quotes = rankFunnyLines(run.lines ?? []);
  const quote = showQuote && quotes.length > 0 ? stickerQuote(quotes[quoteIdx % quotes.length]!) : null;

  const capture = async (result: 'tmpfile' | 'base64' = 'tmpfile') => {
    if (!ref.current) throw new Error('스티커가 아직 안 그려졌어요');
    return captureSticker(ref.current, size.current, result);
  };

  /** 화면에 보이는 그대로: 배경 사진이 있으면 사진까지, 없으면 투명 스티커만 */
  const captureShown = async (result: 'tmpfile' | 'base64' = 'tmpfile') => {
    if (!bg) return capture(result);
    if (!bgReady || !stage.current) throw new Error('배경 사진을 아직 불러오고 있어요. 잠깐 뒤에 다시 눌러 주세요.');
    return captureStory(stage.current, result);
  };

  const run1 = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      Alert.alert('잠깐 문제가 생겼어요', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const toStory = () => run1('story', async () => {
    const uri = await capture();
    const out = await shareToInstagramStory(uri, bg);
    if (out === 'shared') return;
    Alert.alert(
      out === 'no_instagram' ? '인스타그램이 없어요' : '인스타 바로 보내기가 아직 꺼져 있어요',
      bg
        ? '대신 사진에 저장하면 배경까지 합쳐진 한 장이 생겨요. 인스타 스토리에서 그 사진을 고르면 돼요.'
        : '대신 스티커를 복사하거나 사진에 저장해서 스토리에 붙일 수 있어요. 복사한 뒤 스토리 편집 화면에서 길게 눌러 붙여넣기 하면 투명 스티커로 들어가요.',
      [
        { text: '복사', onPress: () => void copy() },
        { text: '사진에 저장', onPress: () => void save() },
        { text: '닫기', style: 'cancel' },
      ],
    );
  });

  const save = () => run1('save', async () => {
    const ok = await saveStickerToPhotos(await captureShown());
    Alert.alert(ok ? '사진에 저장했어요' : '사진 저장 권한이 필요해요', ok ? (bg ? '배경 사진까지 합쳐서 한 장으로 저장했어요.' : '투명 배경 PNG라 어떤 사진 위에도 올릴 수 있어요.') : '설정에서 사진 추가를 허용해 주세요.');
  });

  const copy = () => run1('copy', async () => {
    await copySticker(await captureShown('base64'));
    Alert.alert(bg ? '사진째로 복사했어요' : '스티커를 복사했어요', '인스타 스토리 편집 화면에서 길게 눌러 붙여넣기 하세요.');
  });

  const share = () => run1('share', async () => { await shareStickerSheet(await captureShown(), !!bg); });

  const pickBg = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (res.canceled || !res.assets[0] || res.assets[0].uri === bg) return;
    setBgReady(false);
    setBg(res.assets[0].uri);
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <View ref={stage} collapsable={false} style={[styles.stage, bg ? styles.story : styles.plain]}>
          {/* expo-image는 안드로이드에서 캡처에 안 찍힐 수 있어 기본 Image를 쓴다 */}
          {bg ? (
            <Image
              source={{ uri: bg }} style={[StyleSheet.absoluteFill, styles.photo]} resizeMode="cover" resizeMethod="resize"
              onLoad={() => setBgReady(true)}
              onError={() => { setBg(null); Alert.alert('사진을 불러오지 못했어요', '다른 사진을 골라 주세요.'); }}
            />
          ) : (
            theme === 'ink' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#e9e7e2' }]} /> : <Scene name="floor" />
          )}
          <View onLayout={(e) => { size.current = e.nativeEvent.layout; }}>
            <TrackSticker ref={ref} run={sample ? withSample(run) : run} theme={theme} layout={layout} quote={quote} />
          </View>
        </View>

        <View style={styles.pad}>
          {sample && <T size={14}>시험용이에요. 거의 안 뛴 기록이라 예시 경로와 숫자로 보여 줘요.</T>}
          <Muted size={13}>{bg ? '보이는 그대로, 사진까지 한 장으로 저장돼요.' : '스티커만 투명 배경으로 저장돼요. 배경 사진을 고르면 사진까지 한 장으로 저장돼요.'}</Muted>
          <Segmented value={theme} onChange={setTheme} options={[
            { value: 'fire', label: '불꽃' }, { value: 'white', label: '화이트' }, { value: 'ink', label: '블랙' },
          ]} />
          <Segmented value={layout} onChange={setLayout} options={[
            { value: 'full', label: '기록 크게' }, { value: 'route', label: '경로 크게' },
          ]} />
          {quotes.length > 0 ? (
            <View style={styles.row}>
              <Button style={{ flex: 1 }} title={showQuote ? '대사 빼기' : '대사 넣기'} onPress={() => setShowQuote((v) => !v)} />
              <Button style={{ flex: 1 }} title={`다른 대사 ${(quoteIdx % quotes.length) + 1}/${quotes.length}`} disabled={!showQuote || quotes.length < 2} onPress={() => setQuoteIdx((i) => i + 1)} />
            </View>
          ) : (
            <Muted size={13}>이번 러닝엔 스티커에 넣을 대사가 없어요.</Muted>
          )}
          <View style={styles.row}>
            <Button style={{ flex: 1 }} title={bg ? '배경 사진 바꾸기' : '배경 사진 고르기'} onPress={() => void pickBg()} />
            {bg && <Button style={{ flex: 1 }} title="배경 빼기" onPress={() => setBg(null)} />}
          </View>

          <Button kind="go" title={busy === 'story' ? '여는 중…' : '인스타 스토리에 올리기'} onPress={toStory} disabled={!!busy} />
          <View style={styles.row}>
            <Button style={{ flex: 1 }} title="사진에 저장" onPress={save} disabled={!!busy} />
            <Button style={{ flex: 1 }} title="복사" onPress={copy} disabled={!!busy} />
            <Button style={{ flex: 1 }} title="공유" onPress={share} disabled={!!busy} />
          </View>
          {busy && <ActivityIndicator color={c.acc} />}
          {!sample && !run.track.some((s) => s.length > 1) && <T size={14} color={c.mute}>GPS 경로가 없는 기록이라 기록만 들어가요.</T>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { padding: 20, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  stage: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  plain: { minHeight: 460, paddingVertical: 28 },
  story: { width: '100%', maxWidth: 430, aspectRatio: 9 / 16, alignSelf: 'center' },
  photo: { width: '100%', height: '100%' },
});
