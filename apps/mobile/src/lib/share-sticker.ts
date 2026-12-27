import { tr } from './lang';
import * as Clipboard from 'expo-clipboard';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import type { ComponentRef } from 'react';
import { Linking, PixelRatio, Platform, type View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/**
 * 스티커 View → 투명 PNG → 인스타 스토리 / 사진 앱 / 공유 시트 / 클립보드.
 *
 * 인스타 스토리 직행은 메타 공식 방식(iOS: instagram-stories:// + 붙여넣기 보드,
 * 안드로이드: com.instagram.share.ADD_TO_STORY 인텐트)을 react-native-share가 대신 해 준다.
 * 메타는 이때 페이스북 앱 ID를 요구한다(app.config.ts의 FACEBOOK_APP_ID).
 */

type RNShare = typeof import('react-native-share');

/**
 * react-native-share는 Expo Go에 없는 네이티브 모듈이라 파일 맨 위에서 import하면 Expo Go에서 앱이 통째로 죽는다.
 * 쓸 때만 불러오고, Expo Go(아이폰 체험용)에서는 없다고 보고 복사/사진 저장/공유 시트로 대신한다.
 */
let shareMod: RNShare | null | undefined;
function rnShare(): RNShare | null {
  if (shareMod !== undefined) return shareMod;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return (shareMod = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    shareMod = require('react-native-share') as RNShare;
  } catch {
    shareMod = null;
  }
  return shareMod;
}

/** 인스타 스토리 화면 1080px 폭 기준으로 또렷하게 */
export const STICKER_PX = 1080;

export async function captureSticker(view: ComponentRef<typeof View>, size: { width: number; height: number }, result: 'tmpfile' | 'base64' = 'tmpfile'): Promise<string> {
  // 폭만 주면 일부 플랫폼에서 비율이 찌그러져서 높이도 같이 준다
  // view-shot의 width/height는 화면 배율이 곱해져 나온다. 안 나누면 3배 폰에서 폭이 3240px이나 된다
  const width = STICKER_PX / PixelRatio.get();
  const height = (width * size.height) / size.width;
  return captureRef(view, { format: 'png', result, width, height });
}

/** 배경 사진 위에 스티커를 올린 화면을 통째로 한 장(1080x1920 JPG)으로. 사진은 투명할 필요가 없어서 JPG가 훨씬 가볍다 */
export async function captureStory(view: ComponentRef<typeof View>, result: 'tmpfile' | 'base64' = 'tmpfile'): Promise<string> {
  const k = PixelRatio.get();
  return captureRef(view, { format: 'jpg', quality: 0.95, result, width: STICKER_PX / k, height: (STICKER_PX * 16) / 9 / k });
}

export function instagramAppId(): string {
  const id = (Constants.expoConfig?.extra as { facebookAppId?: string } | undefined)?.facebookAppId;
  return typeof id === 'string' ? id.trim() : '';
}

export async function instagramInstalled(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') return !!(await rnShare()?.default.isPackageInstalled('com.instagram.android'))?.isInstalled;
    return await Linking.canOpenURL('instagram-stories://share');
  } catch {
    return false;
  }
}

export type StoryResult = 'shared' | 'no_instagram' | 'no_app_id';

/** 스티커를 인스타 스토리 편집 화면에 바로 올린다. 배경 사진을 주면 그 위에, 없으면 그라데이션 위에 */
export async function shareToInstagramStory(stickerUri: string, backgroundUri?: string | null): Promise<StoryResult> {
  const appId = instagramAppId();
  const mod = rnShare();
  if (!appId || !mod) return 'no_app_id';
  if (!(await instagramInstalled())) return 'no_instagram';
  await mod.default.shareSingle({
    social: mod.Social.InstagramStories,
    appId,
    stickerImage: stickerUri,
    ...(backgroundUri ? { backgroundImage: backgroundUri } : { backgroundTopColor: '#1b1c21', backgroundBottomColor: '#ff5a1f' }),
  });
  return 'shared';
}

/** 사진 앱에 저장. 저장만 하는 권한(읽기 없음)으로 묻는다 */
export async function saveStickerToPhotos(uri: string): Promise<boolean> {
  const perm = await requestPermissionsAsync(true, ['photo']);
  if (!perm.granted) return false;
  await Asset.create(uri);
  return true;
}

export async function shareStickerSheet(uri: string, photo = false): Promise<void> {
  await Sharing.shareAsync(uri, { ...(photo ? { mimeType: 'image/jpeg', UTI: 'public.jpeg' } : { mimeType: 'image/png', UTI: 'public.png' }), dialogTitle: tr('러닝 스티커 공유', "Share running sticker") });
}

/** 이미지를 클립보드에. 투명 PNG면 인스타 스토리 편집 화면에서 붙여넣을 때 스티커로 들어간다 */
export async function copySticker(base64: string): Promise<void> {
  await Clipboard.setImageAsync(base64);
}
