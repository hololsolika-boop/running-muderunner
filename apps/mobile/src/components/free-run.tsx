import { FREE_PACE, unitM } from '@mirun/pace-engine';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Card, Muted, T } from '@/components/ui';
import { updateSettings, useApp } from '@/lib/store';
import { font, usePalette } from '@/lib/theme';

const STEP_S = 5;
const two = (n: number) => String(n).padStart(2, '0');

/** 그냥 뛰기: 페이스 하나만 적으면 끝. 스위치를 켜면 그것도 안 적는다 */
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
  const digits = (t: string) => t.replace(/\D/g, '').slice(0, 2);
  const box = [styles.num, { color: bad ? c.acc : c.ink, borderColor: c.line, backgroundColor: c.bg }];
  const round = (label: string, name: string, by: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} hitSlop={6} onPress={() => step(by)} style={({ pressed }) => [styles.round, { backgroundColor: c.bg, opacity: pressed ? 0.6 : 1 }]}>
      <T w="bold" size={26} style={{ lineHeight: 30 }}>{label}</T>
    </Pressable>
  );

  return (
    <Card style={{ gap: 14 }}>
      {any ? (
        <View style={{ gap: 4 }}>
          <T w="heavy" size={24}>그냥 뛰어요</T>
          <Muted>빠르다 느리다 잔소리 안 해요. 1{unit}마다 기록만 알려 줘요.</Muted>
        </View>
      ) : (
        <>
          <Muted>1{unit}를 몇 분에 뛸까요?</Muted>
          <View style={styles.pace}>
            {round('−', '5초 빠르게', -1)}
            <View style={styles.time}>
              <TextInput accessibilityLabel="분" value={min} onChangeText={(t) => change(digits(t), sec)} keyboardType="number-pad" maxLength={2} selectTextOnFocus style={box} />
              <T w="bold" size={18}>분</T>
              <TextInput accessibilityLabel="초" value={sec} onChangeText={(t) => change(min, digits(t))} onEndEditing={() => { if (/^\d?$/.test(sec)) setSec(two(Number(sec))); }} keyboardType="number-pad" maxLength={2} selectTextOnFocus style={box} />
              <T w="bold" size={18}>초</T>
            </View>
            {round('+', '5초 느리게', 1)}
          </View>
          <Muted size={13} style={{ textAlign: 'center' }}>
            {bad ? `${Math.ceil((FREE_PACE.min * per) / 60)}분에서 ${Math.floor((FREE_PACE.max * per) / 60)}분 사이로 적어 주세요.` : '워밍업도 끝나는 거리도 없어요. 벗어나면 코치가 잡아 줘요.'}
          </Muted>
        </>
      )}
      <View style={[styles.any, { borderTopColor: c.line }]}>
        <Muted style={{ flex: 1 }}>페이스 안 정하고 뛰기</Muted>
        <Switch
          accessibilityLabel="페이스 안 정하고 뛰기"
          value={any}
          onValueChange={(freeAny) => void updateSettings({ freeAny })}
          trackColor={{ true: c.acc }}
          style={{ transform: [{ scale: 0.8 }] }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  pace: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  num: { fontFamily: font.num, fontSize: 48, width: 76, height: 72, textAlign: 'center', borderWidth: 1.5, borderRadius: 14, padding: 0 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  any: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
});
