/**
 * fix7 item 11 (C-121, devpass F-12 … F-18): small wording and screen-reader fixes found on the phones.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn(), getApiConfig: () => ({ baseUrl: 'https://api.example.test/api', token: 't' }) }));

import { localMonthDayTime } from '../localTime';
import { MY_IMPORT_PROMISES, MY_IMPORT_UNDO_ON_PHONE, myImportPromises } from '../myImportWords';
import { spendBudgetValueText } from '../spendApproval';
import { withdrawalAmountProblem } from '../agentWithdrawals';
import { ownerFollowUpCopy } from '../ownerGoals';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

describe('F-12 one kind of time on the income page', () => {
  it('order cards and ledger lines print the same local time, never the raw UTC string', () => {
    const iso = '2026-12-03T03:37:00.000Z';
    const local = new Date(iso).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    expect(localMonthDayTime(iso, 'zh')).toBe(local);
    expect(localMonthDayTime('not a time', 'zh')).toBe('not a time');
    const screen = read('src/screens/four-zone/TwinIncomeScreen.tsx');
    expect(screen).toContain('localMonthDayTime(order.updatedAt, language)');
    expect(screen).not.toContain("order.updatedAt.slice(0, 16).replace('T', ' ')");
    expect(read('src/screens/four-zone/TwinIncomeLedger.tsx')).toContain('const when = (iso: string) => localMonthDayTime(iso, language);');
  });
});

describe('F-13 带入与备份 says an item can be deleted in the memory center', () => {
  it('with the memory center list on; the web undo as before without it', () => {
    expect(myImportPromises(true).at(-1)).toEqual(MY_IMPORT_UNDO_ON_PHONE);
    expect(myImportPromises(true).at(-1)?.zh).toContain('记忆中心');
    expect(myImportPromises(false)).toBe(MY_IMPORT_PROMISES);
    expect(read('src/screens/four-zone/MyImportScreen.tsx')).toContain('myImportPromises(MEMORY_BROUGHT_IN_ENABLED).map(');
  });
});

describe('F-14 the budget card says 0 where the note says 0', () => {
  it('a limit of 0 reads 0.00 美元, not 「—」; an unset value is 「—」', () => {
    expect(spendBudgetValueText(0, 'zh')).toBe('0.00 美元');
    expect(spendBudgetValueText(2000, 'zh')).toBe('20.00 美元');
    expect(spendBudgetValueText(null, 'zh')).toBe('—');
    expect(spendBudgetValueText(-5, 'zh')).toBe('—');
    const card = read('src/components/SpendBudgetCard.tsx');
    expect(card).toContain('{spendBudgetValueText(view[field], lang)}');
    expect(card).toContain('有一项上限是 0 美元');
  });
});

describe('F-15 分身首页 no longer says income shows up here', () => {
  it('points at 收入与回执 instead', () => {
    const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
    expect(home).not.toContain('有了数据才会显示在这里');
    expect(home).toContain('收入和订单在上面的「收入与回执」里');
  });
});

describe('F-16 a filled-in amount is not told to enter an amount', () => {
  it('only the minimum for 0.25; the full sentence only when nothing could be read', () => {
    expect(withdrawalAmountProblem('25', '25')).toEqual({ zh: '最少提 10.00。', en: 'The least you can withdraw is 10.00.' });
    expect(withdrawalAmountProblem(null, '25')?.zh).toBe('请输入金额，最少 10.00。');
  });
});

describe('F-17 Android reads a radio as checked', () => {
  it('every radio on the phone sets checked together with selected', () => {
    const files = ['src/components', 'src/screens/four-zone'].flatMap((dir) =>
      fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.tsx')).map((f) => `${dir}/${f}`),
    );
    let radios = 0;
    for (const file of files) {
      const text = read(file);
      let at = text.indexOf('accessibilityRole="radio"');
      while (at >= 0) {
        radios += 1;
        const around = text.slice(at, at + 260);
        const state = /accessibilityState=\{\{([^}]*)\}\}/.exec(around)?.[1] ?? '';
        expect({ file, checked: /checked/.test(state) }).toEqual({ file, checked: true });
        at = text.indexOf('accessibilityRole="radio"', at + 1);
      }
    }
    expect(radios).toBeGreaterThanOrEqual(20);
  });
});

describe('F-18 no 「线索两天没回：」 with nothing after it', () => {
  it('a lead without a message reads as on 需要你', () => {
    const lead = (title: string | null) => ({ cardId: 'lead_no_reply:l1', kind: 'lead_no_reply', refId: 'l1', agentAccountId: 'a', dueAt: '2026-10-07T03:00:00.000Z', title }) as never;
    expect(ownerFollowUpCopy(lead(null), (iso) => iso).zh).toBe('有一条线索两天没回');
    expect(ownerFollowUpCopy(lead('  '), (iso) => iso).zh).toBe('有一条线索两天没回');
    expect(ownerFollowUpCopy(lead('Do you take students?'), (iso) => iso).zh).toBe('线索两天没回：Do you take students?');
  });
});
