/**
 * The first run's Chinese copy used half-width commas and brackets (「…选个形象,看着它在云端苏醒。」「…已保留,可直接重试。」 on
 * 诞生你的 AI). They are full-width now; this lists any zh: text in the step files that has one again.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const DIR = path.resolve(__dirname, '..', '..', 'components', 'onboarding', 'steps');
const FILES = ['BirthStep.tsx', 'FirstWordsStep.tsx', 'SettleAeonStep.tsx'];
const read = (name: string) => fs.readFileSync(path.join(DIR, name), 'utf8');
const zhTexts = (source: string) => [...source.matchAll(/zh: (['`])((?:(?!\1).)*)\1/g)].map((match) => match[2]);

describe('the first run writes Chinese punctuation in its Chinese copy', () => {
  it.each(FILES)('%s has no half-width comma or bracket in a zh: text', (name) => {
    const texts = zhTexts(read(name));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => /[,()]/.test(text.replace(/\$\{[^}]*\}/g, '')))).toEqual([]);
  });

  it('has the lines of the first step with full-width commas (O-07 wording)', () => {
    const birth = read('BirthStep.tsx');
    expect(birth).toContain("zh: '你的 Agent 在手机、网页和电脑上都是同一个，用同一个账号登录。先给它起个名字。'");
    expect(birth).toContain("zh: '名字已保留，可以直接重试。'");
  });
});
