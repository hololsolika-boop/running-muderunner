import type { Plan } from '@mirun/pace-engine';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { beginSession } from './session';
import { getApp } from './store';

/** 못 끝낸 러닝이 남아 있으면 새로 시작하지 않는다 (덮어쓰면 그 기록이 사라진다) */
export function canStart(): boolean {
  if (!getApp().unfinished) return true;
  Alert.alert('못 끝낸 러닝이 있어요', '오늘 탭 맨 위에서 이어서 뛸지, 저장할지 먼저 골라 주세요.');
  return false;
}

/** open = 방해받으며 뛰기 */
export function startRun(plan: Plan, open: boolean): void {
  const { settings, records } = getApp();
  beginSession(plan, { ...settings, friendLive: open }, records);
  router.push('/run');
}
