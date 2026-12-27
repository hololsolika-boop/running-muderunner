import { tr } from '@/lib/lang';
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
  if (run === null) return <View style={[styles.fill, styles.pad, { backgroundColor: c.bg }]}><Muted>{tr('기록을 찾을 수 없어요.', "Couldn't find that run.")}</Muted></View>;

  const quotes = rankFunnyLines(run.lines ?? []);
  const quote = showQuote && quotes.length > 0 ? stickerQuote(quotes[quoteIdx % quotes.length]!, tr(56, 84)) : null;

  const capture = async (result: 'tmpfile' | 'base64' = 'tmpfile') => {
    if (!ref.current) throw new Error(tr('스티커가 아직 안 그려졌어요', "The sticker isn't ready yet"));
    return captureSticker(ref.current, size.current, result);
  };

  /** 화면에 보이는 그대로: 배경 사진이 있으면 사진까지, 없으면 투명 스티커만 */
  const captureShown = async (result: 'tmpfile' | 'base64' = 'tmpfile') => {
    if (!bg) return capture(result);
    if (!bgReady || !stage.current) throw new Error(tr('배경 사진을 아직 불러오고 있어요. 잠깐 뒤에 다시 눌러 주세요.', "Your background photo is still loading. Try again in a moment."));
    return captureStory(stage.current, result);
  };

  const run1 = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      Alert.alert(tr('잠깐 문제가 생겼어요', "Something went wrong"), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const toStory = () => run1('story', async () => {
    const uri = await capture();
    const out = await shareToInstagramStory(uri, bg);
    if (out === 'shared') return;
    Alert.alert(
      out === 'no_instagram' ? tr('인스타그램이 없어요', "Instagram isn't installed") : tr('인스타 바로 보내기가 아직 꺼져 있어요', "Direct sharing to Instagram isn't on yet"),
      bg
        ? tr('대신 사진에 저장하면 배경까지 합쳐진 한 장이 생겨요. 인스타 스토리에서 그 사진을 고르면 돼요.', "You can save it to Photos instead, with the background merged into one image. Then pick it in your Instagram story.")
        : tr('대신 스티커를 복사하거나 사진에 저장해서 스토리에 붙일 수 있어요. 복사한 뒤 스토리 편집 화면에서 길게 눌러 붙여넣기 하면 투명 스티커로 들어가요.', "You can copy the sticker or save it to Photos instead. After copying, long-press in the story editor and paste it as a transparent sticker."),
      [
        { text: tr('복사', "Copy"), onPress: () => void copy() },
        { text: tr('사진에 저장', "Save to Photos"), onPress: () => void save() },
        { text: tr('닫기', "Close"), style: 'cancel' },
      ],
    );
  });

  const save = () => run1('save', async () => {
    const ok = await saveStickerToPhotos(await captureShown());
    Alert.alert(ok ? tr('사진에 저장했어요', "Saved to Photos") : tr('사진 저장 권한이 필요해요', "Photo access needed"), ok ? (bg ? tr('배경 사진까지 합쳐서 한 장으로 저장했어요.', "Saved as one image, background included.") : tr('투명 배경 PNG라 어떤 사진 위에도 올릴 수 있어요.', "It's a transparent PNG, so it works on top of any photo.")) : tr('설정에서 사진 추가를 허용해 주세요.', "Allow adding photos in Settings."));
  });

  const copy = () => run1('copy', async () => {
    await copySticker(await captureShown('base64'));
    Alert.alert(bg ? tr('사진째로 복사했어요', "Copied with the photo") : tr('스티커를 복사했어요', "Sticker copied"), tr('인스타 스토리 편집 화면에서 길게 눌러 붙여넣기 하세요.', "Long-press in the Instagram story editor and paste."));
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
              onError={() => { setBg(null); Alert.alert(tr('사진을 불러오지 못했어요', "Couldn't load that photo"), tr('다른 사진을 골라 주세요.', "Pick another one.")); }}
            />
          ) : (
            theme === 'ink' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#e9e7e2' }]} /> : <Scene name="floor" />
          )}
          <View onLayout={(e) => { size.current = e.nativeEvent.layout; }}>
            <TrackSticker ref={ref} run={run} theme={theme} layout={layout} quote={quote} />
          </View>
        </View>

        <View style={styles.pad}>
          <Muted size={13}>{bg ? tr('보이는 그대로, 사진까지 한 장으로 저장돼요.', "Saves exactly what you see, photo included.") : tr('스티커만 투명 배경으로 저장돼요. 배경 사진을 고르면 사진까지 한 장으로 저장돼요.', "Saves just the sticker with a transparent background. Pick a photo to save them as one image.")}</Muted>
          <Segmented value={theme} onChange={setTheme} options={[
            { value: 'fire', label: tr('불꽃', "Fire") }, { value: 'white', label: tr('화이트', "White") }, { value: 'ink', label: tr('블랙', "Black") },
          ]} />
          <Segmented value={layout} onChange={setLayout} options={[
            { value: 'full', label: tr('기록 크게', "Big stats") }, { value: 'route', label: tr('경로 크게', "Big route") },
          ]} />
          {quotes.length > 0 ? (
            <View style={styles.row}>
              <Button style={{ flex: 1 }} title={showQuote ? tr('대사 빼기', "Remove quote") : tr('대사 넣기', "Add quote")} onPress={() => setShowQuote((v) => !v)} />
              <Button style={{ flex: 1 }} title={tr(`다른 대사 ${(quoteIdx % quotes.length) + 1}/${quotes.length}`, `Another quote ${(quoteIdx % quotes.length) + 1}/${quotes.length}`)} disabled={!showQuote || quotes.length < 2} onPress={() => setQuoteIdx((i) => i + 1)} />
            </View>
          ) : (
            <Muted size={13}>{tr('이번 러닝엔 스티커에 넣을 대사가 없어요.', "No quotes from this run fit on a sticker.")}</Muted>
          )}
          <View style={styles.row}>
            <Button style={{ flex: 1 }} title={bg ? tr('배경 사진 바꾸기', "Change photo") : tr('배경 사진 고르기', "Pick a photo")} onPress={() => void pickBg()} />
            {bg && <Button style={{ flex: 1 }} title={tr('배경 빼기', "Remove photo")} onPress={() => setBg(null)} />}
          </View>

          <Button kind="go" title={busy === 'story' ? tr('여는 중…', "Opening…") : tr('인스타 스토리에 올리기', "Share to Instagram story")} onPress={toStory} disabled={!!busy} />
          <View style={styles.row}>
            <Button style={{ flex: 1 }} title={tr('사진에 저장', "Save to Photos")} onPress={save} disabled={!!busy} />
            <Button style={{ flex: 1 }} title={tr('복사', "Copy")} onPress={copy} disabled={!!busy} />
            <Button style={{ flex: 1 }} title={tr('공유', "Share")} onPress={share} disabled={!!busy} />
          </View>
          {busy && <ActivityIndicator color={c.acc} />}
          {!run.track.some((s) => s.length > 1) && <T size={14} color={c.mute}>{tr('GPS 경로가 없는 기록이라 기록만 들어가요.', "This run has no GPS route, so only your stats are included.")}</T>}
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
