import { Redirect, useLocalSearchParams } from 'expo-router';

/** 친구 링크(mirun://add/코드?t=…)로 앱이 열렸을 때. 아무 웹페이지나 이 주소를 열 수 있어서 바로 추가하지 않고, 친구 탭에서 한 번 확인한다 */
export default function AddFriend() {
  const { code, t } = useLocalSearchParams<{ code: string; t?: string }>();
  return <Redirect href={{ pathname: '/friends', params: { add: code, t } }} />;
}
