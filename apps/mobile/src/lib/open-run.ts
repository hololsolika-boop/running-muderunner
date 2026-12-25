import { noticeArea, noticeSafety } from './area-notice';
import { register, type FriendId } from './friend';
import { getApp, updateSettings } from './store';

/** 방해받으며 뛰려면 필요한 것: 안전 안내와 동네가 보인다는 안내 확인, 내 링크 (없으면 만든다). 인터넷이 안 되면 던진다 */
export async function readyToOpen(): Promise<FriendId> {
  await noticeSafety();
  await noticeArea();
  const { settings } = getApp();
  if (settings.friendId) return settings.friendId;
  const nickname = settings.nickname.trim().slice(0, 8) || '러너';
  const friendId = await register(nickname);
  await updateSettings({ friendId, nickname });
  return friendId;
}
