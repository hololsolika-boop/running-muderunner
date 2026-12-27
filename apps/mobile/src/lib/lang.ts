import { File, Paths } from 'expo-file-system';
import { reloadAppAsync } from 'expo';
import { I18nManager, Platform, Settings } from 'react-native';
// 엔진 전체를 부르면 언어를 정하기 전에 대사가 만들어지므로 이 파일만 부른다
import { getLang, setLang, tr, type Lang } from '@mirun/pace-engine/src/lang';

export { getLang, tr, type Lang };

/**
 * 앱 언어. index.ts가 다른 화면보다 먼저 이 파일을 부른다.
 * 나 탭에서 고른 언어가 있으면 그것, 없으면 폰 언어 (한국어 폰은 한국어, 나머지는 영어).
 * 화면이 그려지기 전에 알아야 해서, 기다려야 읽히는 AsyncStorage 대신 작은 파일에 둔다.
 */
const file = () => new File(Paths.document, 'lang.txt');

function chosen(): Lang | null {
  try {
    const f = file();
    const v = f.exists ? f.textSync().trim() : '';
    return v === 'ko' || v === 'en' ? v : null;
  } catch { return null; }
}

/** 폰의 첫 번째 언어: ko-KR, en-US 같은 글자 */
function phoneLocale(): string {
  try {
    if (Platform.OS === 'ios') {
      const list: unknown = Settings.get('AppleLanguages');
      if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
    }
    const id = I18nManager.getConstants().localeIdentifier;
    if (id) return id;
  } catch { /* 아래로 */ }
  try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return 'ko-KR'; }
}

const locale = phoneLocale();
setLang(chosen() ?? (/^ko\b|^ko_/i.test(locale) ? 'ko' : 'en'));

/** 날짜를 적는 방식 */
export const DATE_LOCALE = tr('ko-KR', 'en-US');
/** 처음 켰을 때의 거리 단위. 미국·영국 폰의 영어 앱만 마일 */
export const FIRST_UNIT: 'km' | 'mi' = getLang() === 'en' && /[-_](US|GB)\b/i.test(locale) ? 'mi' : 'km';

/** 언어를 바꾸고 앱을 다시 켠다 */
export async function changeLang(lang: Lang): Promise<void> {
  if (lang === getLang()) return;
  file().write(lang);
  await reloadAppAsync('language');
}
