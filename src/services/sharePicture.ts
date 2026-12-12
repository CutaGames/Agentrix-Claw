/**
 * sharePicture — saving a captured share picture to the phone's photos (E362: B1 「存到相册」, B2 「存成图片」), without
 * React Native so it can be tested. The screens pass expo-media-library in.
 *
 * Only add-only access is asked for (`requestPermissionsAsync(true)`, write only): on iOS the add-only prompt
 * (NSPhotoLibraryAddUsageDescription, Chinese in locales/zh-Hans.json), on Android nothing from 13 on and the storage
 * permission before that. The app never reads the library. Refused, nothing is saved; nothing about the picture is kept
 * or sent either way.
 */
type Copy = { zh: string; en: string };

/** The two calls of expo-media-library this needs. */
export interface PhotoLibraryWriter {
  requestPermissionsAsync(writeOnly?: boolean): Promise<{ granted: boolean }>;
  saveToLibraryAsync(localUri: string): Promise<void>;
}

export type SharePictureSaveResult = 'saved' | 'denied' | 'failed';

export async function saveSharePicture(uri: string | null | undefined, library: PhotoLibraryWriter): Promise<SharePictureSaveResult> {
  if (typeof uri !== 'string' || uri === '') return 'failed';
  let granted: boolean;
  try {
    granted = (await library.requestPermissionsAsync(true)).granted === true;
  } catch {
    return 'failed';
  }
  if (!granted) return 'denied';
  try {
    await library.saveToLibraryAsync(uri);
    return 'saved';
  } catch {
    return 'failed';
  }
}

/** A page captured as it is shown (the QR page's 存成图片): its own size, JPEG, a temporary file. */
export const SHARE_PICTURE_CAPTURE = { format: 'jpg', quality: 0.92, result: 'tmpfile' } as const;

/** What the page says after a save. */
export const SHARE_PICTURE_SAVE_WORDS: Readonly<Record<SharePictureSaveResult, Copy>> = {
  saved: { zh: '已存到相册。', en: 'Saved to your photos.' },
  denied: { zh: '没有存：请在系统设置里允许 Agentrix 存照片。', en: 'Not saved: allow Agentrix to add photos in your phone settings.' },
  failed: { zh: '没能存到相册，请再试一次。', en: 'Could not save it to your photos; please try again.' },
};
