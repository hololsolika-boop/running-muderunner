import { rankFunnyLines, stickerQuote } from '@mirun/track-art';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { STICKER_WIDTH, TrackSticker, type StickerLayout, type StickerTheme } from '@/components/track-sticker';
import { Button, Muted, Segmented, T } from '@/components/ui';
import { captureSticker, copySticker, saveStickerToPhotos, shareStickerSheet, shareToInstagramStory } from '@/lib/share-sticker';
import { loadRun, type SavedRun } from '@/lib/storage';
import { usePalette } from '@/lib/theme';

/**
 * 러닝 한 번의 인스타 스토리 스티커 만들기.
 * 미리보기 뒤 배경(고른 사진 또는 어두운 판)은 스티커에 안 찍히고, 스티커만 투명 PNG로 나간다.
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
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const size = useRef({ width: STICKER_WIDTH, height: 400 });

  useEffect(() => { void loadRun(id).then(setRun); }, [id]);

  if (run === undefined) return <View style={[styles.fill, { backgroundColor: c.bg }]} />;
  if (run === null) return <View style={[styles.fill, styles.pad, { backgroundColor: c.bg }]}><Muted>기록을 찾을 수 없어요.</Muted></View>;

  const quotes = rankFunnyLines(run.lines ?? []);
  const quote = showQuote && quotes.length > 0 ? stickerQuote(quotes[quoteIdx % quotes.length]!) : null;

  const capture = async (result: 'tmpfile' | 'base64' = 'tmpfile') => {
    if (!ref.current) throw new Error('스티커가 아직 안 그려졌어요');
    return captureSticker(ref.current, size.current, result);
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
      '대신 스티커를 복사하거나 사진에 저장해서 스토리에 붙일 수 있어요. 복사한 뒤 스토리 편집 화면에서 길게 눌러 붙여넣기 하면 투명 스티커로 들어가요.',
      [
        { text: '복사', onPress: () => void copy() },
        { text: '사진에 저장', onPress: () => void save() },
        { text: '닫기', style: 'cancel' },
      ],
    );
  });

  const save = () => run1('save', async () => {
    const ok = await saveStickerToPhotos(await capture());
    Alert.alert(ok ? '사진에 저장했어요' : '사진 저장 권한이 필요해요', ok ? '투명 배경 PNG라 어떤 사진 위에도 올릴 수 있어요.' : '설정에서 사진 추가를 허용해 주세요.');
  });

  const copy = () => run1('copy', async () => {
    await copySticker(await capture('base64'));
    Alert.alert('스티커를 복사했어요', '인스타 스토리 편집 화면에서 길게 눌러 붙여넣기 하세요.');
  });

  const share = () => run1('share', async () => { await shareStickerSheet(await capture()); });

  const pickBg = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (!res.canceled && res.assets[0]) setBg(res.assets[0].uri);
  };

  return (
    <SafeAreaView edges={['bottom']} style={[styles.fill, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        <View style={styles.stage}>
          {bg ? <Image source={{ uri: bg }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme === 'ink' ? '#e9e7e2' : '#2a2b31' }]} />
          )}
          <View onLayout={(e) => { size.current = e.nativeEvent.layout; }}>
            <TrackSticker ref={ref} run={run} theme={theme} layout={layout} quote={quote} />
          </View>
        </View>

        <View style={styles.pad}>
          <Muted size={13}>뒤 배경은 미리보기용이에요. 스티커는 투명 배경 PNG로 나가요.</Muted>
          <Segmented value={theme} onChange={setTheme} options={[
            { value: 'fire', label: '불꽃' }, { value: 'white', label: '화이트' }, { value: 'ink', label: '블랙' },
          ]} />
          <Segmented value={layout} onChange={setLayout} options={[
            { value: 'full', label: '기록 크게' }, { value: 'route', label: '경로 크게' },
          ]} />
          {quotes.length > 0 ? (
            <View style={styles.row}>
              <Button style={{ flex: 1 }} title={showQuote ? '멘트 빼기' : '멘트 넣기'} onPress={() => setShowQuote((v) => !v)} />
              <Button style={{ flex: 1 }} title={`다른 멘트 (${(quoteIdx % quotes.length) + 1}/${quotes.length})`} disabled={!showQuote || quotes.length < 2} onPress={() => setQuoteIdx((i) => i + 1)} />
            </View>
          ) : (
            <Muted size={13}>이번 러닝엔 스티커에 넣을 코치 멘트가 없어요.</Muted>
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
          {!run.track.some((s) => s.length > 1) && <T size={14} color={c.mute}>GPS 경로가 없는 기록이라 기록만 들어가요.</T>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { padding: 18, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  stage: { minHeight: 460, alignItems: 'center', justifyContent: 'center', paddingVertical: 28, overflow: 'hidden' },
});
