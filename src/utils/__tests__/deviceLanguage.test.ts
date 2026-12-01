import * as fs from 'fs';
import * as path from 'path';
import { languageFromLocales } from '../deviceLanguage';

describe('languageFromLocales', () => {
  it('starts in Chinese when the first system locale is Chinese', () => {
    expect(languageFromLocales([{ languageCode: 'zh', languageTag: 'zh-Hans-CN' }])).toBe('zh');
    expect(languageFromLocales([{ languageCode: 'zh', languageTag: 'zh-TW' }])).toBe('zh');
    expect(languageFromLocales([{ languageCode: null, languageTag: 'zh-Hant-HK' }])).toBe('zh');
    expect(languageFromLocales([{ languageCode: 'ZH' }])).toBe('zh');
  });

  it('starts in English for any other first locale', () => {
    expect(languageFromLocales([{ languageCode: 'en', languageTag: 'en-US' }])).toBe('en');
    expect(languageFromLocales([{ languageCode: 'ja', languageTag: 'ja-JP' }])).toBe('en');
  });

  it('counts only the first locale', () => {
    const en = { languageCode: 'en', languageTag: 'en-US' };
    const zh = { languageCode: 'zh', languageTag: 'zh-Hans-CN' };
    expect(languageFromLocales([en, zh])).toBe('en');
    expect(languageFromLocales([zh, en])).toBe('zh');
  });

  it('falls back to English when the system reports nothing usable', () => {
    expect(languageFromLocales([])).toBe('en');
    expect(languageFromLocales(null)).toBe('en');
    expect(languageFromLocales(undefined)).toBe('en');
    expect(languageFromLocales([{ languageCode: null, languageTag: null }])).toBe('en');
    expect(languageFromLocales([{}])).toBe('en');
  });
});

// The store pulls in React Native, so it cannot be loaded here; this pins how it reads the system language.
// `NativeModules.I18nManager.localeIdentifier` is empty under the new architecture and made Chinese phones start in English.
describe('i18nStore reads the system language through expo-localization', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'stores', 'i18nStore.ts'), 'utf8');

  it('uses getLocales()', () => {
    expect(source).toMatch(/languageFromLocales\(getLocales\(\)\)/);
    expect(source).toMatch(/from 'expo-localization'/);
  });

  it('no longer reads it from NativeModules', () => {
    expect(source).not.toMatch(/import\s*\{[^}]*NativeModules[^}]*\}\s*from 'react-native'/);
    expect(source).not.toMatch(/I18nManager\?\.localeIdentifier/);
    expect(source).not.toMatch(/SettingsManager\?\.settings/);
  });
});
