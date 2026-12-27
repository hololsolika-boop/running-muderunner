import { tr } from './lang';
import { Alert } from 'react-native';

import { getApp, updateSettings } from './store';

/** 방해받으며 처음 뛸 때 딱 한 번: 남이 바꾼 페이스보다 안전이 먼저라고 알려 준다 */
export function noticeSafety(): Promise<void> {
  if (getApp().settings.safetyNoticed) return Promise.resolve();
  return new Promise((done) => {
    Alert.alert(
      tr('차부터 보고 뛰어요', "Watch for cars first"),
      tr('남이 바꾼 페이스는 안 지켜도 돼요. 찻길과 신호등에서는 무시하고, 힘들면 천천히 뛰어요. 어지럽거나 가슴이 아프면 바로 멈추세요.', "You don't have to follow a pace someone else picked. Ignore it near roads and traffic lights, and slow down if it's too much. If you feel dizzy or your chest hurts, stop right away."),
      [{ text: tr('알겠어요', "Got it"), onPress: () => { void updateSettings({ safetyNoticed: true }); done(); } }],
      { cancelable: false },
    );
  });
}
