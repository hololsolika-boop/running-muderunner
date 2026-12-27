import { tr } from '@/lib/lang';
import { Alert } from 'react-native';

import type { Question } from '@/components/ask';
import { report, type FriendId, type Reported, type ReportReason } from '@/lib/friend';

const REASONS: [ReportReason, string][] = [['name', tr('욕이나 혐오하는 이름', "Offensive or hateful name")], ['threat', tr('협박이나 스토킹', "Threats or stalking")], ['other', tr('그 밖의 문제', "Something else")]];

/** 신고 화면. 이유를 누르면 바로 보낸다. note = 신고하면 같이 일어나는 일, done = 보낸 뒤에 할 일 */
export function reportQuestion(me: FriendId, who: Reported, note: string, done?: () => void): Question {
  const send = async (reason: ReportReason) => {
    try {
      await report(me, who, reason);
      Alert.alert(tr('신고했어요', "Reported"), tr('운영자가 확인하고, 심하면 서비스에서 내보내요.', "We'll look into it and remove them from the service if it's serious."));
      done?.();
    } catch (e) {
      Alert.alert(tr('신고를 못 보냈어요', "Couldn't send your report"), e instanceof Error ? e.message : String(e));
    }
  };
  return {
    title: tr(`${who.name}님을 신고할까요?`, `Report ${who.name}?`),
    body: tr(`${note} 이유를 누르면 바로 보내요.`, `${note} Tap a reason to send it right away.`),
    art: { pose: 'look' },
    acts: [...REASONS.map(([reason, title]) => ({ title, kind: 'plain' as const, onPress: () => void send(reason) })), { title: tr('취소', "Cancel"), kind: 'white' as const }],
  };
}
