import { Alert } from 'react-native';

import { getApp, updateSettings } from './store';

/** 링크를 처음 열 때 딱 한 번: 뛰는 동네도 보인다고 알려 준다. 확인을 누르면 이어서 진행한다 */
export function noticeArea(): Promise<void> {
  if (getApp().settings.areaNoticed) return Promise.resolve();
  return new Promise((done) => {
    Alert.alert(
      '뛰는 동네도 보여요',
      '링크를 열면 들어온 누구나 지금 뛰는 동네(예: 강남구 역삼동)를 볼 수 있어요. 정확한 위치와 경로는 안 보이고, 러닝이 끝나면 사라져요.',
      [{ text: '확인', onPress: () => { void updateSettings({ areaNoticed: true }); done(); } }],
      { cancelable: false },
    );
  });
}
