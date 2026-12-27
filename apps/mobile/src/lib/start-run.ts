import { tr } from './lang';
import type { Plan } from '@mirun/pace-engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { friendEnabled } from './friend';
import { readyToOpen } from './open-run';
import { beginSession, getSession } from './session';
import { getApp, useApp } from './store';

/**
 * 러닝 시작. 오늘 탭에서 고른 대로 혼자(open = false) 또는 방해받으며(open = true) 뛴다.
 * 방해받으며면 링크부터 준비하고, 러닝이 출발하면 링크가 저절로 열린다.
 */
export function useStart() {
  const open = useApp().settings.friendLive && friendEnabled();
  const [busy, setBusy] = useState(false);

  /** 링크가 준비된 뒤에 할 일 */
  const withLink = async (then: () => void) => {
    if (busy) return;
    setBusy(true);
    try { await readyToOpen(); then(); } catch (e) {
      Alert.alert(tr('링크를 못 만들었어요', "Couldn't make the link"), tr(`${e instanceof Error ? e.message : String(e)} 급하면 ‘페이스 방해받기’를 끄고 시작해요.`, `${e instanceof Error ? e.message : String(e)} If you're in a hurry, turn off Pace Sabotage and start.`));
    } finally { setBusy(false); }
  };

  const start = (plan: Plan) => {
    const { unfinished } = getApp();
    if (unfinished) { // 새로 시작하면 그 기록이 사라진다
      Alert.alert(tr('못 끝낸 러닝이 있어요', "You have an unfinished run"), tr('오늘 탭 맨 위에서 이어서 뛸지, 저장할지 먼저 골라 주세요.', "At the top of the Today tab, choose whether to keep running or save it first."));
      return;
    }
    const go = () => {
      const now = getSession();
      // 뛰는 중인데 다른 화면에 와 있었으면, 새로 시작해서 지우지 않고 뛰던 화면으로 돌아간다
      if (now?.active) { router.push('/run'); return; }
      if (now && Date.now() - now.madeAt < 1500) return; // 시작을 두 번 눌렀다
      const { settings, records } = getApp(); // 방금 만든 링크까지 들어간 설정
      beginSession(plan, { ...settings, friendLive: open }, records);
      router.push('/run');
    };
    if (open) void withLink(go); else go();
  };

  return { open, busy, withLink, start };
}
