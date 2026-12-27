import { tr } from '@/lib/lang';
import { FREE_PACE, unitM } from '@mirun/pace-engine';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Num, T } from '@/components/ui';
import { updateSettings, useApp } from '@/lib/store';
import { font, usePalette } from '@/lib/theme';

const STEP_S = 5;
const two = (n: number) => String(n).padStart(2, '0');

/** 그냥 뛰기: 큰 숫자를 눌러 적거나 +, -로 바꾼다. 페이스를 아예 안 정할 수도 있다 */
export function FreeRun({ onValid }: { onValid: (ok: boolean) => void }) {
  const c = usePalette();
  const { settings } = useApp();
  const unit = settings.profile.unit ?? 'km';
  /** 고른 단위 1을 뛰는 초 ↔ 저장하는 초/km */
  const per = unitM(unit) / 1000;
  const start = Math.round((settings.freePace ?? FREE_PACE.start) * per);
  const [min, setMin] = useState(String(Math.floor(start / 60)));
  const [sec, setSec] = useState(two(start % 60));
  const any = !!settings.freeAny;

  const read = (m: string, s: string): number | null => {
    if (!/^\d{1,2}$/.test(m) || !/^\d{0,2}$/.test(s) || Number(s) > 59) return null;
    const pace = (Number(m) * 60 + Number(s)) / per;
    return pace >= FREE_PACE.min && pace <= FREE_PACE.max ? pace : null;
  };
  const change = (m: string, s: string) => {
    setMin(m);
    setSec(s);
    const pace = read(m, s);
    onValid(pace !== null);
    if (pace !== null) void updateSettings({ freePace: pace });
  };
  const step = (by: number) => {
    const now = Math.round((read(min, sec) ?? settings.freePace ?? FREE_PACE.start) * per);
    const to = Math.min(Math.floor(FREE_PACE.max * per), Math.max(Math.ceil(FREE_PACE.min * per), (Math.floor(now / STEP_S) + (by > 0 ? 1 : now % STEP_S ? 0 : -1)) * STEP_S));
    change(String(Math.floor(to / 60)), two(to % 60));
  };
  const bad = read(min, sec) === null;
  // 잘못 적고 다른 모드에 갔다 오면 칸은 저장된 값으로 돌아오므로, 시작 버튼도 같이 돌려놓는다
  useEffect(() => { onValid(true); }, [onValid]);
  const digits = (t: string) => t.replace(/\D/g, '').slice(0, 2);
  const box = [styles.num, { color: bad ? c.acc : c.ink }];
  const round = (icon: IconName, name: string, by: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} hitSlop={6} onPress={() => step(by)} style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={26} color="#000000" width={3.4} />
    </Pressable>
  );
  const swap = (freeAny: boolean, title: string) => (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void updateSettings({ freeAny })} style={styles.swap}>
      <T w="semibold" style={{ textDecorationLine: 'underline' }}>{title}</T>
    </Pressable>
  );

  if (any) {
    return (
      <>
        <T w="heavy" size={54} style={{ letterSpacing: -2.5 }}>{tr('그냥 뛰어요', "Just run")}</T>
        <T w="semibold">{tr(`잔소리 없이 1${unit}마다 기록만 알려 줘요`, `No nagging, just your split every ${unit}`)}</T>
        {swap(false, tr('페이스 정하고 뛰기', "Set a pace instead"))}
      </>
    );
  }
  return (
    <>
      <View style={styles.pace}>
        {round('minus', tr('5초 빠르게', "5 seconds faster"), -1)}
        <View style={styles.time}>
          <TextInput accessibilityLabel={tr('분', "Minutes")} maxFontSizeMultiplier={1} value={min} onChangeText={(t) => change(digits(t), sec)} keyboardType="number-pad" maxLength={2} selectTextOnFocus style={[box, { width: min.length > 1 ? 100 : 60, textAlign: 'right' }]} />
          <Num size={104} color={bad ? c.acc : c.ink}>{"'"}</Num>
          <TextInput accessibilityLabel={tr('초', "Seconds")} maxFontSizeMultiplier={1} value={sec} onChangeText={(t) => change(min, digits(t))} onEndEditing={() => { if (/^\d?$/.test(sec)) setSec(two(Number(sec))); }} keyboardType="number-pad" maxLength={2} selectTextOnFocus style={[box, { width: 104 }]} />
          <Num size={104} color={bad ? c.acc : c.ink}>{'"'}</Num>
        </View>
        {round('plus', tr('5초 느리게', "5 seconds slower"), 1)}
      </View>
      {bad && <T w="bold" color={c.accText}>{tr(`${Math.ceil((FREE_PACE.min * per) / 60)}분에서 ${Math.floor((FREE_PACE.max * per) / 60)}분 사이로 적어 주세요`, `Enter something between ${Math.ceil((FREE_PACE.min * per) / 60)} and ${Math.floor((FREE_PACE.max * per) / 60)} minutes`)}</T>}
      {!bad && unit === 'mi' && <T w="semibold">{tr('1마일을 뛰는 시간이에요', "Time per mile")}</T>}
      {swap(true, tr('페이스 안 정하고 뛰기', "Run without a pace"))}
    </>
  );
}

const styles = StyleSheet.create({
  pace: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  num: { fontFamily: font.num, fontSize: 104, height: 112, padding: 0, letterSpacing: -2 },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  swap: { minHeight: 34, justifyContent: 'center' },
});
