import { Alert } from 'react-native';

/** 친구 추가 결과. QR, 링크, 추천, 코드가 같은 말을 쓴다 */
export function tellAdded(r: { status: 'ok' | 'sent'; name: string }, then?: () => void) {
  Alert.alert(
    r.status === 'ok' ? `${r.name}님과 친구가 됐어요` : `${r.name}님에게 신청했어요`,
    r.status === 'ok' ? '뛰는 중이면 친구 탭에서 바로 페이스를 바꿀 수 있어요.' : '상대방이 수락하면 친구가 돼요.',
    [{ text: '확인', onPress: then }],
  );
}
