/**
 * polish-m2 (C-121 #7): on iOS a Chinese screen read 「checkbox, unchecked」 and 「In progress」 (the app bundle has no
 * Chinese localization, so React Native and UIKit used their English words). The shared checkbox, spinner and busy
 * buttons now give Chinese words on iOS in Chinese; Android and the English interface keep exactly what they had.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { A11Y_ZH_WORDS, busyA11yState, checkboxA11y, spinnerA11y } from '../a11yReadout';

const SRC = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8').replace(/\r\n/g, '\n');

describe('checkbox', () => {
  it('iOS in Chinese: a button whose value says 复选框 and the state in Chinese, no checked state', () => {
    expect(checkboxA11y(false, true, 'ios')).toEqual({
      accessibilityRole: 'button',
      accessibilityState: { disabled: false },
      accessibilityValue: { text: '复选框，未勾选' },
    });
    expect(checkboxA11y(true, true, 'ios', true)).toEqual({
      accessibilityRole: 'button',
      accessibilityState: { disabled: true },
      accessibilityValue: { text: '复选框，已勾选' },
    });
  });

  it('no English word is left in what iOS reads in Chinese', () => {
    for (const checked of [true, false]) {
      expect(checkboxA11y(checked, true, 'ios').accessibilityValue?.text).not.toMatch(/[A-Za-z]/);
      expect(checkboxA11y(checked, true, 'ios').accessibilityState).not.toHaveProperty('checked');
    }
  });

  it.each([
    [true, 'android'],
    [false, 'ios'],
    [false, 'android'],
  ])('zh=%p on %s: role checkbox and checked state, as before', (zh, os) => {
    expect(checkboxA11y(true, zh, os)).toEqual({ accessibilityRole: 'checkbox', accessibilityState: { checked: true, disabled: false } });
    expect(checkboxA11y(false, zh, os, true)).toEqual({ accessibilityRole: 'checkbox', accessibilityState: { checked: false, disabled: true } });
  });
});

describe('busy and spinner', () => {
  it('iOS in Chinese drops busy (read as the English 「busy」); the rest of the state stays', () => {
    expect(busyA11yState({ disabled: true, busy: true }, true, 'ios')).toEqual({ disabled: true });
  });

  it('otherwise the state is returned as given', () => {
    const state = { disabled: true, busy: true };
    expect(busyA11yState(state, true, 'android')).toBe(state);
    expect(busyA11yState(state, false, 'ios')).toBe(state);
  });

  it('a spinner is called 正在处理 on iOS in Chinese and nothing is added otherwise', () => {
    expect(spinnerA11y(true, 'ios')).toEqual({ accessibilityLabel: A11Y_ZH_WORDS.working });
    expect(A11Y_ZH_WORDS.working).toBe('正在处理');
    expect(spinnerA11y(true, 'android')).toEqual({});
    expect(spinnerA11y(false, 'ios')).toEqual({});
  });
});

describe('shared components use it (source guards)', () => {
  it('BusySpinner puts the label before the caller props', () => {
    const spinner = read('components/common/BusySpinner.tsx');
    expect(spinner).toContain("<ActivityIndicator {...spinnerA11y(language === 'zh', Platform.OS)} {...props} />");
  });

  it('the shared checkbox (TwinEveryoneCheck) takes its props from checkboxA11y', () => {
    const parts = read('screens/four-zone/TwinEveryoneParts.tsx');
    const check = parts.slice(parts.indexOf('export function TwinEveryoneCheck('));
    expect(check).toContain("{...checkboxA11y(checked, language === 'zh', Platform.OS, !!disabled)}");
    expect(check.slice(0, check.indexOf('</TouchableOpacity>'))).not.toContain('accessibilityRole="checkbox"');
  });

  it.each([
    'screens/four-zone/TwinEveryoneParts.tsx',
    'components/PlanDecisionCard.tsx',
    'components/StepUpSheet.tsx',
    'components/SpendApprovalCard.tsx',
    'components/AutomationProposalCard.tsx',
    'components/VoiceAnswerButton.tsx',
    'components/common/LoadingWithTimeout.tsx',
    'components/AccountExportCard.tsx',
    'components/BusinessExportCard.tsx',
    'screens/agent/BroughtInMemoriesTab.tsx',
  ])('%s spins with BusySpinner only', (rel) => {
    const text = read(rel);
    expect(text).toContain('<BusySpinner');
    expect(text).not.toContain('<ActivityIndicator');
  });

  it('buttons that say 正在处理 drop busy on iOS in Chinese', () => {
    const plan = read('components/PlanDecisionCard.tsx');
    expect(plan.split('accessibilityState={busyA11yState({').length - 1).toBe(2);
    const brought = read('screens/agent/BroughtInMemoriesTab.tsx');
    expect(brought.split('accessibilityState={busyA11yState({').length - 1).toBe(2);
    expect(brought).not.toMatch(/accessibilityState=\{\{[^}]*busy/);
  });
});
