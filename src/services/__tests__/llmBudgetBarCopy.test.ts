/**
 * C-121 F1 item 2 (inventory 3.1 item 3): the monthly AI usage strip names the tier in Chinese and offers 「AXP 抵扣」 only
 * where AxpCenter is registered (not in M0 builds).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { llmBudgetExhaustedChoices, llmBudgetTierLabel } from '../chatChrome';
import { mobileM0Registers } from '../mobileM0';

describe('llmBudgetTierLabel', () => {
  it('names every subscription tier in Chinese, with no Latin letters', () => {
    for (const tier of ['free', 'lite', 'plus', 'pro', 'elite', 'enterprise']) {
      const label = llmBudgetTierLabel(tier);
      expect(label.zh).not.toMatch(/[A-Za-z]/);
      expect(label.en.length).toBeGreaterThan(0);
    }
    expect(llmBudgetTierLabel('free').zh).toBe('免费版');
    expect(llmBudgetTierLabel('PRO').zh).toBe('专业版');
  });

  it('C-121 review L7: 套餐与模型 names the current tier with the same Chinese words, not Lite / Pro / Elite', () => {
    const screen = fs.readFileSync(path.join(__dirname, '../../screens/me/SubscribePlanScreen.tsx'), 'utf8');
    for (const tier of ['free', 'lite', 'plus', 'pro', 'elite', 'enterprise']) expect(screen).toContain(`${tier}: llmBudgetTierLabel('${tier}'),`);
    expect(screen).not.toMatch(/zh: '(Lite|Plus|Pro|Elite)'/);
  });

  it('says 套餐 for an unknown or missing tier instead of the raw id', () => {
    expect(llmBudgetTierLabel('gold_plus').zh).toBe('套餐');
    expect(llmBudgetTierLabel(undefined).zh).toBe('套餐');
    expect(llmBudgetTierLabel(42).en).toBe('Plan');
  });
});

describe('llmBudgetExhaustedChoices', () => {
  it('leaves out AXP in an M0 build, where AxpCenter is not registered', () => {
    const choices = llmBudgetExhaustedChoices(mobileM0Registers('AxpCenter', true));
    expect(choices.map((c) => c.key)).toEqual(['upgrade', 'byok']);
    expect(choices.every((c) => c.screen !== 'AxpCenter')).toBe(true);
    // 「AI」 is how the Chinese interface already says it (「本月 AI 额度」); no other Latin word.
    expect(choices.every((c) => !/[A-Za-z]/.test(c.label.zh.replace(/AI/g, '')))).toBe(true);
  });

  it('keeps the three choices where AxpCenter is registered (switch off, as today)', () => {
    const choices = llmBudgetExhaustedChoices(mobileM0Registers('AxpCenter', false));
    expect(choices.map((c) => c.screen)).toEqual(['AxpCenter', 'Subscribe', 'ApiKeys']);
  });

  it('the strip no longer upper-cases the tier id', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../components/summon/LlmBudgetBar.tsx'), 'utf8');
    expect(src).not.toMatch(/effective_tier\.toUpperCase\(\)/);
    expect(src).toMatch(/llmBudgetExhaustedChoices\(mobileM0Registers\('AxpCenter'\)\)/);
  });
});
