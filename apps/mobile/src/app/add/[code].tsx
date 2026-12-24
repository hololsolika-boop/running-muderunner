import { Redirect, useLocalSearchParams } from 'expo-router';

/** 초대 링크(mirun://add/코드)로 앱이 열렸을 때. 확인 없이 신청하지 않고, 친구 탭에 코드를 채워 준다 */
export default function AddFriend() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={{ pathname: '/friends', params: { add: code } }} />;
}
