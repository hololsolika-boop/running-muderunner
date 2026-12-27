import { tr } from '@/lib/lang';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { getSession } from '@/lib/session';

/** 친구 링크(mirun://add/코드?t=…)로 앱이 열렸을 때. 아무 웹페이지나 이 주소를 열 수 있어서 바로 추가하지 않고, 친구 탭에서 한 번 확인한다 */
export default function AddFriend() {
  const { code, t } = useLocalSearchParams<{ code: string; t?: string }>();
  // 뛰는 중에 친구 탭으로 보내면 달리는 화면이 사라진다. 그대로 두고 나중에 하게 한다
  const [running] = useState(() => !!getSession()?.active);
  useEffect(() => {
    if (!running) return;
    router.back();
    Alert.alert(tr('지금은 뛰는 중이에요', "You're running right now"), tr('러닝을 끝내고 친구 링크를 다시 열어 주세요.', "Finish your run, then open the friend link again."));
  }, [running]);
  return running ? null : <Redirect href={{ pathname: '/friends', params: { add: code, t } }} />;
}
