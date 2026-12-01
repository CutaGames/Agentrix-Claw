import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

describe('settings in beginner mode (C-15)', () => {
  const settings = read('src/screens/me/ClawSettingsScreen.tsx');

  it('beginner is still the default interface mode, and only beginner hides the technical rows', () => {
    expect(read('src/stores/settingsStore.ts')).toContain("uiComplexity: 'beginner' as UiComplexity,");
    expect(settings).toContain("const showTechnical = uiComplexity !== 'beginner';");
  });

  it('the wake-word switch stays for everyone; the engine, samples, sensitivity and reset sit behind the mode', () => {
    const toggle = settings.indexOf('onPress={handleToggleWakeWord}');
    const gate = settings.indexOf('{showTechnical ? (');
    const otherwise = settings.indexOf('\n          ) : (\n', gate);
    expect(toggle).toBeGreaterThan(0);
    expect(gate).toBeGreaterThan(toggle);
    expect(otherwise).toBeGreaterThan(gate);
    const technical = settings.slice(gate, otherwise);
    for (const marker of [
      "t({ en: 'Wake-word engine', zh: '唤醒词引擎' })",
      'handleRecordLocalSample',
      'handleRunLocalSelfCheck',
      'handleClearLocalModel',
      'value={String(wakeWordConfig.sensitivity)}',
      'placeholder="0.65"',
      "t({ en: 'Current runtime:', zh: '当前运行配置：' })",
      'resetWakeWordConfig();',
    ]) {
      expect(technical).toContain(marker);
    }
    expect(settings.slice(0, gate)).not.toContain('<TextInput');
    expect(settings.slice(otherwise)).not.toContain('<TextInput');
  });

  it('beginner is told the wake word and where the other options went, in both languages', () => {
    const gate = settings.indexOf('{showTechnical ? (');
    const beginner = settings.slice(settings.indexOf('\n          ) : (\n', gate), settings.indexOf('\n          )}\n', gate));
    expect(beginner).toContain('en: `The wake word is "${effectiveWakeWordConfig.displayName}". More wake-word options show up when Interface Mode is Advanced or Professional.`');
    expect(beginner).toContain('zh: `唤醒词是「${effectiveWakeWordConfig.displayName}」。更多唤醒词选项在「界面模式」选进阶或专业后显示。`');
  });

  it('the developer group (AI providers, debug logs) shows only outside beginner', () => {
    const developer = settings.slice(
      settings.indexOf("title: t({ en: 'Developer', zh: '开发者' }),"),
      settings.indexOf("title: t({ en: 'About', zh: '关于' }),"),
    );
    expect(developer).toContain('technical: true,');
    expect(developer).toContain("id: 'api'");
    expect(developer).toContain("id: 'logs'");
    expect(settings).toContain('{settingGroups.filter((group) => showTechnical || !group.technical).map((group) => (');
    expect(settings.match(/technical: true,/g)).toHaveLength(1);
  });
});
