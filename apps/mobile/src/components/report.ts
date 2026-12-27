import { Alert } from 'react-native';

import type { Question } from '@/components/ask';
import { report, type FriendId, type Reported, type ReportReason } from '@/lib/friend';

const REASONS: [ReportReason, string][] = [['name', '욕이나 혐오하는 이름'], ['threat', '협박이나 스토킹'], ['other', '그 밖의 문제']];

/** 신고 화면. 이유를 누르면 바로 보낸다. note = 신고하면 같이 일어나는 일, done = 보낸 뒤에 할 일 */
export function reportQuestion(me: FriendId, who: Reported, note: string, done?: () => void): Question {
  const send = async (reason: ReportReason) => {
    try {
      await report(me, who, reason);
      Alert.alert('신고했어요', '운영자가 확인하고, 심하면 서비스에서 내보내요.');
      done?.();
    } catch (e) {
      Alert.alert('신고를 못 보냈어요', e instanceof Error ? e.message : String(e));
    }
  };
  return {
    title: `${who.name}님을 신고할까요?`,
    body: `${note} 이유를 누르면 바로 보내요.`,
    art: { pose: 'look' },
    acts: [...REASONS.map(([reason, title]) => ({ title, kind: 'plain' as const, onPress: () => void send(reason) })), { title: '취소', kind: 'white' as const }],
  };
}
