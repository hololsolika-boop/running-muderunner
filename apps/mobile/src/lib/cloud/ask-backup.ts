import { Alert } from 'react-native';

import { updateSettings } from '@/lib/store';

/** 로그인한 뒤 클라우드 백업 동의 받기 (GPS 경로가 들어 있어서 따로 묻는다) */
export function askCloudBackup(): void {
  Alert.alert(
    '러닝 기록 클라우드 백업',
    '러닝 기록(날짜, 거리, 시간, 페이스, 달린 경로의 GPS 위치, 코치 멘트)을 내 계정 서버에 저장해요. 폰을 바꾸거나 앱을 지워도 다시 받을 수 있어요.\n\n위치가 담긴 정보라 따로 동의를 받아요. 언제든 끌 수 있고, 계정을 삭제하면 서버 기록도 지워져요.',
    [
      { text: '나중에', style: 'cancel' },
      { text: '동의하고 켜기', onPress: () => void updateSettings({ cloudBackup: true }) },
    ],
  );
}
