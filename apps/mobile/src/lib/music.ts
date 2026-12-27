import { Alert, Linking, Platform } from 'react-native';

import type { Question } from '@/components/ask';
import { tr } from './lang';

/** 앱이 깔려 있으면 앱으로, 없으면 웹으로 연다 */
const APPS = [
  { name: 'Spotify', app: 'spotify://', web: 'https://open.spotify.com' },
  { name: 'YouTube Music', app: 'youtubemusic://', web: 'https://music.youtube.com' },
  ...(Platform.OS === 'ios' ? [{ name: 'Apple Music', app: 'music://', web: 'https://music.apple.com' }] : []),
];

async function open(app: string, web: string): Promise<void> {
  try { await Linking.openURL(app); } catch {
    await Linking.openURL(web).catch(() => Alert.alert(tr('음악 앱을 못 열었어요', "Couldn't open the music app"), tr('홈 화면에서 직접 켜 주세요.', 'Open it from your home screen.')));
  }
}

/** 노래 틀기. stops: 앱을 나가면 기록이 멈추는 폰인지 (Expo Go, 백그라운드 위치를 안 허락함) */
export const musicQuestion = (stops: boolean): Question => ({
  title: tr('노래 틀기', 'Play music'),
  art: { pose: 'look' },
  body: (Platform.OS === 'ios'
    ? tr('제일 쉬운 방법은 화면 오른쪽 위를 쓸어내려 제어 센터에서 재생을 누르는 거예요. 이 화면을 안 나가도 돼요.', 'Easiest way: swipe down from the top right and press play in Control Center. You never leave this screen.')
    : tr('알림창을 내려서 재생을 누르면 이 화면을 안 나가도 돼요.', 'Pull down your notifications and press play, and you never leave this screen.'))
    + (stops ? tr(' 음악 앱으로 나가면 그동안 기록이 쉬니까 틀고 바로 돌아오세요.', " If you switch to a music app, recording rests until you're back, so be quick.") : tr(' 코치는 노래를 안 끊고 그 위에 말해요.', ' The coach talks over your music without stopping it.')),
  acts: [
    ...APPS.map((a) => ({ title: tr(`${a.name} 열기`, `Open ${a.name}`), kind: 'white' as const, onPress: () => void open(a.app, a.web) })),
    { title: tr('닫기', 'Close'), kind: 'plain' as const },
  ],
});
