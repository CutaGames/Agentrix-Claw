/**
 * C-15 (small item): system dialogs on a Chinese screen had an English 「OK」. React Native's Android alert adds that word
 * itself whenever a call passes no buttons.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { ALERT_OK_TEXT, installLocalizedAlertDefault } from '../localizedAlertDefault';

type Button = { text?: string; onPress?: () => void };

function fakeAlert() {
  const calls: unknown[][] = [];
  const host = {
    alert: (title: string, message?: string, buttons?: Button[], options?: { cancelable?: boolean }) => {
      calls.push([title, message, buttons, options]);
    },
  };
  return { host, calls };
}

const ROOT = path.resolve(__dirname, '..', '..', '..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe('alerts without buttons get OK in the app language', () => {
  it('adds 确定 on a Chinese screen and OK on an English one', () => {
    let language: 'en' | 'zh' = 'zh';
    const { host, calls } = fakeAlert();
    installLocalizedAlertDefault(host, () => language);
    host.alert('标题', '内容');
    language = 'en';
    host.alert('Title');
    expect(calls).toEqual([
      ['标题', '内容', [{ text: '确定' }], undefined],
      ['Title', undefined, [{ text: 'OK' }], undefined],
    ]);
  });

  it('leaves calls that pass their own buttons alone, even an empty list', () => {
    const { host, calls } = fakeAlert();
    installLocalizedAlertDefault(host, () => 'zh');
    const buttons = [{ text: '取消' }, { text: '删除' }];
    host.alert('t', 'm', buttons, { cancelable: true });
    host.alert('t', 'm', []);
    expect(calls).toEqual([
      ['t', 'm', buttons, { cancelable: true }],
      ['t', 'm', [], undefined],
    ]);
  });

  it('wraps only once', () => {
    const { host, calls } = fakeAlert();
    installLocalizedAlertDefault(host, () => 'zh');
    installLocalizedAlertDefault(host, () => 'en');
    host.alert('t');
    expect(calls).toEqual([['t', undefined, [{ text: '确定' }], undefined]]);
  });

  it('the app installs it at start-up with the app language', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'App.tsx'), 'utf8');
    expect(app).toContain('installLocalizedAlertDefault(Alert, getCurrentLanguage);');
    expect(ALERT_OK_TEXT).toEqual({ en: 'OK', zh: '确定' });
  });

  it('no other dialog spells out an English OK button; the two left are on screens still English throughout', () => {
    const hardCoded = [...sourceFiles(path.join(ROOT, 'src')), path.join(ROOT, 'App.tsx')]
      .filter((file) => /text: ?'OK'/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
      .sort();
    expect(hardCoded).toEqual([
      'src/screens/market/CheckoutScreen.tsx',
      'src/screens/onboarding/CloudDeployScreen.tsx',
    ]);
  });

  it('the camera-unavailable note follows the app language, button included', () => {
    const bridging = fs.readFileSync(path.join(ROOT, 'src', 'services', 'deviceBridging.service.ts'), 'utf8');
    expect(bridging).toContain("const { getCurrentLanguage } = require('../stores/i18nStore');");
    expect(bridging).toContain("zh ? '相机打不开，改为打开相册。' : 'Camera unavailable — opening photo album instead.'");
    expect(bridging).toContain("[{ text: zh ? '确定' : 'OK' }]");
  });
});
