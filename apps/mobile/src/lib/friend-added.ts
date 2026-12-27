import { tr } from './lang';
import { Alert } from 'react-native';

/** 친구 추가 결과. QR, 링크, 추천, 코드가 같은 말을 쓴다 */
export function tellAdded(r: { status: 'ok' | 'sent'; name: string }, then?: () => void) {
  Alert.alert(
    r.status === 'ok' ? tr(`${r.name}님과 친구가 됐어요`, `You and ${r.name} are friends now`) : tr(`${r.name}님에게 신청했어요`, `Request sent to ${r.name}`),
    r.status === 'ok' ? tr('뛰는 중이면 친구 탭에서 바로 페이스를 바꿀 수 있어요.', "When they're running, you can change their pace from the Friends tab.") : tr('상대방이 수락하면 친구가 돼요.', "You'll be friends once they accept."),
    [{ text: tr('확인', "OK"), onPress: then }],
  );
}
