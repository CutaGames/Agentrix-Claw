/**
 * E362 B1 / B2: saving the share picture to the phone's photos is the one new dependency the task book allows,
 * expo-media-library, at the version Expo SDK 54 ships with. The app only adds pictures, so it asks for nothing more:
 * - Android: the config plugin adds no READ_MEDIA_IMAGES / VIDEO / AUDIO (`granularPermissions: []`); a write-only
 *   request asks for nothing on Android 13 and later and for the storage permission the app already declares before that.
 * - iOS: the add-only prompt (NSPhotoLibraryAddUsageDescription) says in Chinese what is saved and when.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const json = (rel: string) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

describe('expo-media-library, the SDK 54 version', () => {
  const pkg = json('package.json');
  const lock = json('package-lock.json');

  it('is pinned to the range Expo SDK 54 ships with, in package.json and in the lockfile', () => {
    const sdk = json('node_modules/expo/bundledNativeModules.json')['expo-media-library'];
    expect(sdk).toBe('~18.2.1');
    expect(pkg.dependencies['expo-media-library']).toBe(sdk);
    expect(lock.packages[''].dependencies['expo-media-library']).toBe(sdk);
    expect(pkg.dependencies.expo).toMatch(/^\^54\./);
  });

  it('brings no package of its own into the lockfile, only its entry with the peers the app already has', () => {
    const entry = lock.packages['node_modules/expo-media-library'];
    expect(entry.version).toBe('18.2.1');
    expect(entry.integrity).toMatch(/^sha512-/);
    expect(entry.dependencies).toBeUndefined();
    expect(Object.keys(entry.peerDependencies).sort()).toEqual(['expo', 'react-native']);
    expect(Object.keys(lock.packages).filter((key) => key.includes('expo-media-library'))).toEqual(['node_modules/expo-media-library']);
  });
});

describe('what the phone asks for', () => {
  const expo = json('app.json').expo;

  it('Android: the plugin adds no permission to read photos, videos or audio', () => {
    const plugin = (expo.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === 'expo-media-library') as [string, Record<string, unknown>];
    expect(plugin).toEqual(['expo-media-library', { granularPermissions: [] }]);
    expect((expo.plugins as unknown[]).filter((p) => p === 'expo-media-library')).toEqual([]);
    for (const permission of ['READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_MEDIA_AUDIO']) {
      expect(expo.android.permissions).not.toContain(permission);
      expect(expo.android.permissions).not.toContain(`android.permission.${permission}`);
    }
  });

  it('iOS: the save prompt says in Chinese what is saved and when, and the English one matches app.json', () => {
    const zh = json('locales/zh-Hans.json').ios.NSPhotoLibraryAddUsageDescription as string;
    const en = json('locales/en.json').ios.NSPhotoLibraryAddUsageDescription as string;
    expect(zh).toBe('你点保存时，Agentrix 把分享图存进相册，不会看相册里的照片。');
    expect(en).toBe('When you tap save, Agentrix adds the share picture to your photos. It does not look at your photos.');
    expect(expo.ios.infoPlist.NSPhotoLibraryAddUsageDescription).toBe(en);
  });
});
