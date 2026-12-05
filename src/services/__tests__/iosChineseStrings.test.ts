/**
 * fix7 F-6 (C-121): on iOS in Chinese the passport's share link was titled 「public」, VoiceOver said "radio button" and
 * "expanded", and the camera prompt was English and still named OpenClaw.
 * - The share link title uses the web's words for every audience (StudioPassportOverlay AUDIENCE_TEXT).
 * - The iOS build declares Chinese first (CFBundleLocalizations, development region zh-Hans), so UIKit and React Native
 *   speak their own accessibility words in Chinese on a Chinese phone.
 * - Every permission prompt has a Chinese version (Expo `locales`), and none names OpenClaw.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn(), getApiConfig: () => ({ baseUrl: 'https://api.example.test/api', token: 't' }) }));

import { PASSPORT_SHARE_AUDIENCE_WORDS, passportShareTitle } from '../passportShares';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const json = (file: string) => JSON.parse(read(file));

describe('share link titles', () => {
  it('every audience in the web words, the owner label first, an unknown one 「分享链接」', () => {
    expect(passportShareTitle({ label: null, audience: 'public' }, 'zh')).toBe('公开链接');
    expect(passportShareTitle({ label: null, audience: 'partner' }, 'zh')).toBe('给伙伴');
    expect(passportShareTitle({ label: null, audience: 'agent' }, 'zh')).toBe('给另一只 Agent');
    expect(passportShareTitle({ label: null, audience: 'public' }, 'en')).toBe('Public link');
    expect(passportShareTitle({ label: '海报', audience: 'public' }, 'zh')).toBe('海报');
    expect(passportShareTitle({ label: null, audience: 'friends' }, 'zh')).toBe('分享链接');
    const web = read('frontend/components/workbench/v7/StudioPassportOverlay.tsx');
    for (const words of Object.values(PASSPORT_SHARE_AUDIENCE_WORDS)) expect(web).toContain(`label: { zh: '${words.zh}', en: '${words.en}' }`);
  });

  it('the passport screen no longer prints the raw audience', () => {
    const screen = read('src/screens/four-zone/TwinPassportScreen.tsx');
    expect(screen).toContain('{passportShareTitle(share, lang)}');
    expect(screen).not.toContain('share.label || share.audience');
  });
});

describe('the iOS build speaks Chinese', () => {
  const expo = json('app.json').expo;

  it('declares zh-Hans first, with English, and allows mixed localizations', () => {
    expect(expo.ios.infoPlist.CFBundleLocalizations).toEqual(['zh-Hans', 'en']);
    expect(expo.ios.infoPlist.CFBundleDevelopmentRegion).toBe('zh-Hans');
    expect(expo.ios.infoPlist.CFBundleAllowMixedLocalizations).toBe(true);
    expect(expo.locales).toEqual({ 'zh-Hans': './locales/zh-Hans.json', en: './locales/en.json' });
  });

  it('every permission prompt has a Chinese and an English version, and none names OpenClaw', () => {
    const zh = json('locales/zh-Hans.json').ios as Record<string, string>;
    const en = json('locales/en.json').ios as Record<string, string>;
    const usageKeys = Object.keys(expo.ios.infoPlist).filter((key) => key.endsWith('UsageDescription'));
    expect(usageKeys.length).toBeGreaterThan(5);
    for (const key of usageKeys) {
      expect(zh[key]).toMatch(/[\u4e00-\u9fff]/);
      expect(en[key]).toBeTruthy();
    }
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
    expect(zh.NSCameraUsageDescription).toContain('二维码');
    for (const text of [expo.ios.infoPlist.NSCameraUsageDescription, zh.NSCameraUsageDescription, en.NSCameraUsageDescription]) {
      expect(text).not.toMatch(/OpenClaw/i);
    }
  });

  it('the default prompts in app.json are word for word the English ones, one app name (fix7 review L-1)', () => {
    const en = json('locales/en.json').ios as Record<string, string>;
    for (const key of Object.keys(expo.ios.infoPlist).filter((name) => name.endsWith('UsageDescription'))) {
      expect([key, expo.ios.infoPlist[key]]).toEqual([key, en[key]]);
      expect(expo.ios.infoPlist[key]).not.toMatch(/Agentrix Claw/);
    }
  });
});
