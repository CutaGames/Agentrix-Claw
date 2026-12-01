/**
 * C-15 F-7 (11-22): with the app set to English, the first run still showed 诞生你的 AI / 灵魂的第一句话 /
 * 连接你的电脑 / 安家永曜城 in Chinese and spoke the opening line in Chinese. The steps (and the pairing card they share
 * with the Me page) now follow the app language; Chinese stays the default.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { buildBirthMomentLine, formatBirthMoment } from '../onboarding/birthMomentLine';
import { buildWeatherGarnishLine } from '../onboarding/weatherGarnish';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const FIRST_RUN_FILES = [
  'src/components/onboarding/StepScaffold.tsx',
  'src/components/onboarding/steps/BirthStep.tsx',
  'src/components/onboarding/steps/FirstWordsStep.tsx',
  'src/components/onboarding/steps/ConnectDesktopStep.tsx',
  'src/components/onboarding/steps/SettleAeonStep.tsx',
  'src/components/desktop/DesktopBanner.tsx',
];

const HAN = /[\u4e00-\u9fff]/;

/** Code lines (comments removed) that still carry Chinese outside a `zh:` entry. */
function unpairedChinese(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ''));
  return code
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .filter((line) => HAN.test(line) && !/\bzh: ['"`]/.test(line));
}

describe('first-run lines in English', () => {
  const at2013 = new Date(2026, 5, 4, 20, 13);

  it('the birth-moment line has an English form, and Chinese stays the default', () => {
    expect(formatBirthMoment(at2013, 'en')).toBe('June 4, 2026, 20:13');
    expect(buildBirthMomentLine(at2013, undefined, 'en')).toBe('At this moment, June 4, 2026, 20:13, you gave me a soul.');
    expect(buildBirthMomentLine(at2013, ' Spark ', 'en')).toBe(
      "I'm Spark. At this moment, June 4, 2026, 20:13, you gave me a soul.",
    );
    expect(buildBirthMomentLine(at2013, '小灵')).toBe('我是小灵。我在 2026年6月4日 20:13 这一刻,被你赋予了灵魂。');
  });

  it('the weather line has an English form, and Chinese stays the default', () => {
    expect(buildWeatherGarnishLine({ weatherCode: 61, temperatureC: 12.4 }, 'en')).toBe(
      "It looks like rain where you are. Take an umbrella if you go out. It's about 12°C now.",
    );
    expect(buildWeatherGarnishLine({ weatherCode: 0, temperatureC: 33 }, 'en')).toBe(
      "It's sunny and a bit hot where you are. Drink plenty of water. It's about 33°C now.",
    );
    expect(buildWeatherGarnishLine({ weatherCode: 3, temperatureC: Number.NaN }, 'en')).toBe(
      "It's rather cloudy where you are. Keep an eye on the weather.",
    );
    expect(buildWeatherGarnishLine({ weatherCode: 61, temperatureC: 12.4 })).toContain('(现在约 12℃)');
  });
});

describe('first-run screens follow the app language', () => {
  it.each(FIRST_RUN_FILES)('%s has no Chinese outside a zh: entry', (file) => {
    expect(unpairedChinese(read(file))).toEqual([]);
  });

  it.each(FIRST_RUN_FILES)('%s gives every zh: entry an en: twin', (file) => {
    const src = read(file);
    const zh = (src.match(/\bzh: ['"`]/g) ?? []).length;
    const en = (src.match(/\ben: ['"`]/g) ?? []).length;
    expect(zh).toBeGreaterThan(0);
    expect(en).toBe(zh);
  });

  it('the opening lines are written and spoken in the app language', () => {
    const words = read('src/components/onboarding/steps/FirstWordsStep.tsx');
    expect(words).toContain('buildBirthMomentLine(new Date(), petName ?? undefined, language)');
    expect(words).toContain('getWeatherGarnish(undefined, language)');
    expect(words).not.toContain("lang: 'zh'");
  });

  it('the server check-in message, which is Chinese only, is not shown in English', () => {
    expect(read('src/components/onboarding/steps/SettleAeonStep.tsx')).toContain(
      "const serverMsg = language === 'zh' ? checkinMsg : null;",
    );
  });
});
