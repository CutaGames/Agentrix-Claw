/**
 * Which of the app's two interface languages a device starts in.
 *
 * The input is the list the system reports through expo-localization's `getLocales()`, most preferred first. Only the
 * first entry counts: someone whose phone is in English with Chinese as a second language gets English.
 *
 * Kept free of React Native imports so it runs under the plain-node jest setup.
 */
export type AppLanguage = 'en' | 'zh';

export interface DeviceLocaleLike {
  /** 'zh', 'en', ... ; null on some emulators. */
  languageCode?: string | null;
  /** 'zh-Hans-CN', 'en-US', ... */
  languageTag?: string | null;
}

export function languageFromLocales(locales: ReadonlyArray<DeviceLocaleLike> | null | undefined): AppLanguage {
  const first = locales && locales.length > 0 ? locales[0] : null;
  const code = String(first?.languageCode || first?.languageTag || '').toLowerCase();
  return code.startsWith('zh') ? 'zh' : 'en';
}
