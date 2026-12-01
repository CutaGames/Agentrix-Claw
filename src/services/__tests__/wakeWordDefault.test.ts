/**
 * C-14 F-3 (three-end board): 设置 → 唤醒词 read 「已开启」 on a fresh install, and on a signed-in Android phone it was on for
 * real: the app listened through the microphone in the background without anyone turning it on. A new install now
 * starts with it off; a phone that already saved a choice keeps it.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }), { virtual: true });

import { resolveMobileWakeWordConfig } from '../../config/wakeWord';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the wake word starts off', () => {
  const store = read('src/stores/settingsStore.ts');

  it('a new install starts with it off', () => {
    const defaults = store.slice(store.indexOf('const DEFAULT_WAKE_WORD_CONFIG: WakeWordSettings = {'));
    expect(defaults.slice(0, defaults.indexOf('};'))).toMatch(/\n  enabled: false,\n/);
    expect(store).toContain('      wakeWordConfig: DEFAULT_WAKE_WORD_CONFIG,');
  });

  it('a saved choice is not rewritten: the stored version is unchanged', () => {
    expect(store).toContain('      version: 5,');
    expect(store).toContain('if (!persistedState || version >= 5) {\n          return persistedState;');
  });

  it('off in the settings stays off when the app reads it', () => {
    expect(resolveMobileWakeWordConfig({ enabled: false }).enabled).toBe(false);
    expect(resolveMobileWakeWordConfig({ enabled: true }).enabled).toBe(true);
  });

  it('the settings row and the background listener follow the saved switch', () => {
    const settings = read('src/screens/me/ClawSettingsScreen.tsx');
    expect(settings).toContain("{wakeWordConfig.enabled ? t({ en: 'On', zh: '已开启' }) : t({ en: 'Off', zh: '已关闭' })}");
    expect(read('App.tsx')).toMatch(/&& isAuthenticated\n\s+&& wakeWordConfig\.enabled;/);
  });
});
