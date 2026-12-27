import { tr } from '@/lib/lang';
import { formatScore, SCORE_PARTS, weakestPart, type PaceScore } from '@mirun/pace-engine';
import { StyleSheet, View } from 'react-native';

import { Num, T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

/** 페이스 점수: 큰 숫자 하나, 다섯 항목 막대, 제일 많이 깎인 이유 한 줄 */
export function PaceScoreCard({ score }: { score: PaceScore }) {
  const c = usePalette();
  const weak = weakestPart(score);
  return (
    <View style={{ gap: 9 }}>
      <View style={styles.big} accessible accessibilityLabel={tr(`페이스 점수 ${formatScore(score.total)}점`, `Pace score ${formatScore(score.total)}`)}>
        <T w="heavy" size={19}>{tr('페이스 점수', "Pace score")}</T>
        <Num size={60} color={c.sup}>{formatScore(score.total)}</Num>
      </View>
      {SCORE_PARTS.map((p) => (
        <View key={p.key} style={styles.part} accessible accessibilityLabel={tr(`${p.name} ${score.parts[p.key]}점. ${p.about}`, `${p.name} ${score.parts[p.key]}. ${p.about}`)}>
          <T w="semibold" size={15} color={p === weak ? c.accText : c.ink} style={{ width: 50 }}>{p.name}</T>
          <View style={[styles.track, { backgroundColor: c.line }]}>
            <View style={{ width: `${score.parts[p.key]}%`, backgroundColor: p === weak ? c.acc : c.ink, borderRadius: 99 }} />
          </View>
          <Num size={23} color={p === weak ? c.accText : c.ink} style={{ width: 38, textAlign: 'right' }}>{score.parts[p.key]}</Num>
        </View>
      ))}
      <T w="semibold">{score.total === 100 ? tr('만점이에요. 이건 진짜 거의 안 나와요.', "A perfect score. That almost never happens.") : weak ? weak.tip : tr('거의 완벽했어요. 남은 건 아주 작은 흔들림뿐이에요.', "Nearly perfect. All that's left is the tiniest wobble.")}</T>
      {score.completion < 1 && <T w="semibold" color={c.mute}>{tr(`플랜을 ${Math.floor(score.completion * 100)}%만 뛰어서 그만큼 더 깎였어요.`, `You ran ${Math.floor(score.completion * 100)}% of the plan, so it cost you that much more.`)}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  big: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  part: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: 10, borderRadius: 99, overflow: 'hidden', flexDirection: 'row' },
});
