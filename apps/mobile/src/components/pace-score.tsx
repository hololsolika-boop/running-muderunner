import { formatScore, SCORE_PARTS, weakestPart, type PaceScore } from '@mirun/pace-engine';
import { StyleSheet, View } from 'react-native';

import { Card, Muted, Num, T } from '@/components/ui';
import { usePalette } from '@/lib/theme';

/** 페이스 점수: 큰 숫자 하나, 다섯 항목 막대, 제일 많이 깎인 이유 한 줄 */
export function PaceScoreCard({ score }: { score: PaceScore }) {
  const c = usePalette();
  const weak = weakestPart(score);
  return (
    <Card style={{ gap: 10 }}>
      <View accessible accessibilityLabel={`페이스 점수 ${formatScore(score.total)}점`}>
        <Muted>페이스 점수</Muted>
        <View style={styles.big}>
          <Num size={76} color={c.acc}>{formatScore(score.total)}</Num>
          <T w="bold" size={18}>점</T>
        </View>
      </View>
      {SCORE_PARTS.map((p) => (
        <View key={p.key} style={styles.part} accessible accessibilityLabel={`${p.name} ${score.parts[p.key]}점. ${p.about}`}>
          <T w="semibold" size={14} style={{ width: 48 }}>{p.name}</T>
          <View style={[styles.track, { backgroundColor: c.line }]}>
            <View style={{ width: `${score.parts[p.key]}%`, backgroundColor: p === weak ? c.acc : c.ink, borderRadius: 99 }} />
          </View>
          <Num size={20} style={{ width: 34, textAlign: 'right' }}>{score.parts[p.key]}</Num>
        </View>
      ))}
      <Muted>{score.total === 100 ? '만점이에요. 이건 진짜 거의 안 나와요.' : weak ? weak.tip : '거의 완벽했어요. 남은 건 아주 작은 흔들림뿐이에요.'}</Muted>
      {score.completion < 1 && <Muted>플랜을 {Math.floor(score.completion * 100)}%만 뛰어서 그만큼 더 깎였어요.</Muted>}
    </Card>
  );
}

const styles = StyleSheet.create({
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 8, borderRadius: 99, overflow: 'hidden', flexDirection: 'row' },
});
