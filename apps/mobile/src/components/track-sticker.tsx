import { tr } from '@/lib/lang';
import { formatDuration, formatHeight, formatPace, formatScore, isExVoice, unitM, type Unit } from '@mirun/pace-engine';
import { useApp } from '@/lib/store';
import { routeArt, routeBox } from '@mirun/track-art';
import { useMemo, type ComponentRef, type Ref } from 'react';
import { StyleSheet, Text as RNText, View, type TextProps, type TextStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { Face, Logo } from '@/components/night';
import type { SavedRun } from '@/lib/storage';
import { font } from '@/lib/theme';

/**
 * 인스타 스토리용 투명 배경 스티커. 이 View를 그대로 PNG로 찍는다(react-native-view-shot).
 * 배경색을 절대 넣지 않아야 투명하게 나온다. 미리보기 배경은 바깥 화면이 깐다.
 *
 * 경로는 실제 GPS 트랙을 북쪽이 위인 진짜 모양 그대로 그려서 러닝마다 모양이 다르다.
 * 상자 높이도 코스 모양을 따라 바뀐다(동서로 긴 코스는 납작, 남북으로 긴 코스는 길쭉).
 * 맨 위에는 MIRUN 로고가 들어간다. 검은 테두리가 있어서 트랙이든 밝은 사진이든 묻히지 않는다.
 *
 * 글꼴: Pretendard(한글), Barlow Condensed(숫자) 둘 다 OFL이라 상업 이용 가능.
 * 이모지는 넣지 않는다(기기 이모지 폰트를 이미지로 구워 배포하지 않기 위해).
 */
export type StickerTheme = 'fire' | 'white' | 'ink';
export type StickerLayout = 'full' | 'route';

export const STICKER_WIDTH = 320;

const THEMES: Record<StickerTheme, { route: string; text: string; sub: string; bubble: string; bubbleText: string; shadow: boolean }> = {
  fire: { route: '#ff5a1f', text: '#ffffff', sub: 'rgba(255,255,255,0.86)', bubble: '#ff5a1f', bubbleText: '#ffffff', shadow: true },
  white: { route: '#ffffff', text: '#ffffff', sub: 'rgba(255,255,255,0.86)', bubble: '#ffffff', bubbleText: '#121212', shadow: true },
  ink: { route: '#121212', text: '#121212', sub: 'rgba(18,18,18,0.75)', bubble: '#121212', bubbleText: '#ffffff', shadow: false },
};

const SHADOW: TextStyle = { textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };

/** 그림으로 나가는 글씨라, 폰의 글자 크기 설정이 커도 똑같이 그린다 */
function Text(props: TextProps) { return <RNText allowFontScaling={false} {...props} />; }

export interface TrackStickerProps {
  run: SavedRun;
  theme: StickerTheme;
  layout: StickerLayout;
  /** null이면 멘트 말풍선을 뺀다 */
  quote: string | null;
  ref?: Ref<ComponentRef<typeof View>>;
}

export function TrackSticker({ run, theme, layout, quote, ref }: TrackStickerProps) {
  const th = THEMES[theme];
  const W = STICKER_WIDTH;
  const r = run.record;
  const unit = useApp().settings.profile.unit ?? 'km';
  const dist = r.distanceM / unitM(unit);
  const pace = r.distanceM > 0 ? formatPace(r.durationS / (r.distanceM / 1000), unit) : '-';
  const time = formatDuration(r.durationS);
  /** 고도를 잰 기록만 경사 변화를 넣는다. 안 잰 기록에 0m라고 쓰면 거짓말이 된다 */
  const hills = r.elevationGainM !== undefined && run.track.some((s) => s.filter((p) => p.alt != null).length > 1);
  const score = run.report.score ? { label: tr('페이스 점수', "Pace score"), value: formatScore(run.report.score.total) }
    : run.report.score === undefined && run.report.compliance > 0 ? { label: tr('페이스 지킴', "On pace"), value: `${run.report.compliance}` } : null;
  /** 전 애인 모드면 앱과 똑같은 노란 말풍선 */
  const ex = isExVoice(run.voice) ? run.voice : null;

  const art = useMemo(() => {
    // 9:16 스토리 한 장에 다 들어가게, 로고 자리만큼 경로의 최대 높이를 줄여 둔다
    const h = layout === 'route' ? routeBox(run.track, W, 220, 310) : routeBox(run.track, W, 150, 230);
    return routeArt(run.track, { width: W, height: h, padding: 18 });
  }, [run.track, layout, W]);

  const txt = (style: TextStyle): TextStyle[] => [style, { color: th.text }, th.shadow ? SHADOW : {}];

  return (
    <View ref={ref} collapsable={false} style={[styles.root, { width: W }]}>
      <Logo width={300} style={styles.logo} />
      {art && (
        <Svg width={art.width} height={art.height} viewBox={`0 0 ${art.width} ${art.height}`}>
          {th.shadow && (
            <G opacity={0.3}>
              {art.paths.map((d, i) => <Path key={i} d={d} stroke="#000" strokeWidth={12} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
            </G>
          )}
          {art.gaps.map((d, i) => (
            <Path key={`g${i}`} d={d} stroke={th.route} strokeWidth={4} strokeDasharray="1 9" strokeLinecap="round" fill="none" />
          ))}
          {art.paths.map((d, i) => (
            <Path key={i} d={d} stroke={th.route} strokeWidth={6.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {!art.loop && <Circle cx={art.start.x} cy={art.start.y} r={6} fill={theme === 'ink' ? '#ffffff' : '#121212'} stroke={th.route} strokeWidth={3.5} />}
          <Circle cx={art.end.x} cy={art.end.y} r={7.5} fill={th.route} stroke={theme === 'ink' ? '#ffffff' : '#121212'} strokeWidth={2.5} />
        </Svg>
      )}

      {layout === 'full' ? (
        <View style={styles.stats}>
          <View style={styles.big}>
            <Text style={txt(styles.bigNum)}>{dist.toFixed(2)}</Text>
            <Text style={txt(styles.bigUnit)}>{unit}</Text>
            {/* 경사 변화가 셋째 칸을 쓰면 점수는 거리 오른쪽 빈자리로 */}
            {hills && score && <View style={styles.side}><Stat {...score} unit={tr('점', "pts")} size={26} style={txt} /></View>}
          </View>
          <View style={[styles.row, hills && styles.spread]}>
            <Stat label={tr('시간', "Time")} value={time} fill={!hills} style={txt} />
            <Stat label={tr('평균 페이스', "Average pace")} value={pace} fill={!hills} style={txt} />
            {hills ? <Hills gainM={r.elevationGainM ?? 0} lossM={r.elevationLossM} unit={unit} color={th.text} style={txt} />
              : score && <Stat {...score} unit={tr('점', "pts")} fill style={txt} />}
          </View>
        </View>
      ) : (
        <Text style={[...txt(styles.oneLine), { marginTop: 6 }]} numberOfLines={1}>
          {dist.toFixed(2)}{unit}  {time}  {pace}/{unit}
        </Text>
      )}

      {quote && (ex ? (
        <View style={styles.exRow}>
          <Face name={ex} size={42} />
          <View style={{ flexShrink: 1, gap: 3 }}>
            <Text style={txt(styles.exName)}>{ex === 'exf' ? tr('전여친', "Ex-girlfriend") : tr('전남친', "Ex-boyfriend")}</Text>
            <View style={styles.exBubble}>
              <Text style={[styles.quote, { fontFamily: font.heavy, color: '#000000' }]} numberOfLines={3} lineBreakStrategyIOS="hangul-word">{quote}</Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.quoteWrap}>
          <View style={[styles.tail, { backgroundColor: th.bubble }]} />
          <View style={[styles.bubble, { backgroundColor: th.bubble }]}>
            <Text style={[styles.quote, { color: th.bubbleText }]} numberOfLines={3} lineBreakStrategyIOS="hangul-word">{quote}</Text>
          </View>
        </View>
      ))}

      <Text style={[...txt(styles.foot), { color: th.sub }]} numberOfLines={1}>
        {stamp(r.startedAt)}
      </Text>
    </View>
  );
}

type Txt = (s: TextStyle) => TextStyle[];

function Stat({ label, value, unit, size, fill, style }: { label: string; value: string; unit?: string; size?: number; fill?: boolean; style: Txt }) {
  return (
    <View style={fill && { flex: 1 }}>
      <Text style={style(styles.label)} numberOfLines={1}>{label}</Text>
      <Text style={[...style(styles.num), size ? { fontSize: size } : null]} numberOfLines={1}>
        {value}
        {/* 숫자 글꼴(Barlow)엔 한글이 없어서 단위는 Pretendard로 */}
        {unit && <Text style={styles.unit}>{unit}</Text>}
      </Text>
    </View>
  );
}

/** 오른 높이와 내려온 높이. 숫자 글꼴에 화살표가 없어서 세모는 그림으로 그린다 */
function Hills({ gainM, lossM, unit, color, style }: { gainM: number; lossM?: number; unit: Unit; color: string; style: Txt }) {
  const up = formatHeight(gainM, unit);
  const down = lossM === undefined ? null : formatHeight(lossM, unit);
  // 산을 뛰어 자릿수가 늘어도 한 줄에 들어가게 글자를 줄인다
  const digits = `${up}${down ?? ''}`.replace(/\D/g, '').length;
  const fontSize = digits <= 4 ? 32 : digits <= 6 ? 26 : 20;
  const num = [...style(styles.num), { fontSize }];
  return (
    <View>
      <Text style={style(styles.label)} numberOfLines={1}>{tr('경사 변화', "Elevation")}</Text>
      <View style={styles.hills}>
        <Tri d="M5 0 L10 9 L0 9 Z" color={color} />
        <Text style={num}>{down === null ? up : up.replace(/\D/g, '')}</Text>
        {down !== null && <Tri d="M0 0 L10 0 L5 9 Z" color={color} left={7} />}
        {down !== null && <Text style={num}>{down}</Text>}
      </View>
    </View>
  );
}

function Tri({ d, color, left = 0 }: { d: string; color: string; left?: number }) {
  return <Svg width={10} height={9} viewBox="0 0 10 9" style={{ marginLeft: left, marginRight: 2 }}><Path d={d} fill={color} /></Svg>;
}

const DAYS = [tr('일', "Sun"), tr('월', "Mon"), tr('화', "Tue"), tr('수', "Wed"), tr('목', "Thu"), tr('금', "Fri"), tr('토', "Sat")];
function stamp(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const when = h < 5 ? tr('새벽', "before dawn") : h < 11 ? tr('아침', "morning") : h < 14 ? tr('점심', "midday") : h < 18 ? tr('오후', "afternoon") : h < 22 ? tr('저녁', "evening") : tr('밤', "night");
  return tr(`${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일 ${when}`, `${DAYS[d.getDay()]} ${when}, ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
}

const styles = StyleSheet.create({
  root: { alignItems: 'stretch', paddingHorizontal: 4, paddingVertical: 6 },
  logo: { alignSelf: 'center', marginBottom: 2 },
  stats: { paddingHorizontal: 14, marginTop: 2 },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  bigNum: { fontFamily: font.num, fontSize: 84, lineHeight: 88, letterSpacing: -1 },
  bigUnit: { fontFamily: font.num, fontSize: 30, lineHeight: 34 },
  row: { flexDirection: 'row', gap: 8, marginTop: 2 },
  spread: { justifyContent: 'space-between' },
  side: { marginLeft: 'auto', alignSelf: 'flex-end', marginBottom: 6 },
  hills: { flexDirection: 'row', alignItems: 'center' },
  label: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
  num: { fontFamily: font.num, fontSize: 32, lineHeight: 36 },
  unit: { fontFamily: font.heavy, fontSize: 18 },
  oneLine: { fontFamily: font.num, fontSize: 30, lineHeight: 34, textAlign: 'center' },
  quoteWrap: { marginTop: 14, paddingHorizontal: 10 },
  exRow: { flexDirection: 'row', gap: 10, marginTop: 14, paddingHorizontal: 10 },
  exName: { fontFamily: font.semibold, fontSize: 13, lineHeight: 18 },
  exBubble: { alignSelf: 'flex-start', backgroundColor: '#ffdd33', borderRadius: 18, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  tail: { position: 'absolute', top: -6, left: 34, width: 16, height: 16, borderRadius: 3, transform: [{ rotate: '45deg' }] },
  bubble: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11 },
  quote: { fontFamily: font.bold, fontSize: 17, lineHeight: 24 },
  foot: { fontFamily: font.bold, fontSize: 12, lineHeight: 16, marginTop: 12, paddingHorizontal: 14, letterSpacing: 0.4 },
});
