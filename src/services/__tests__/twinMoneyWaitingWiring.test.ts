/**
 * Wiring of the bookkeeping-sheet card (D-112 #3) and of the visitor questions on 需要你 (C-79 #2 ①), read from the sources.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

describe('where the sheet shows (D-112 #3)', () => {
  it("the tab and 待我处理 read the plans' money views under the key the plan page's money card uses", () => {
    expect(read('src/screens/four-zone/twinWaitingQueries.ts')).toContain("queryKey: ['twin-huddle', 'money', huddleId],");
    expect(read('src/screens/four-zone/TwinHuddleMoneyCard.tsx')).toContain("const key = ['twin-huddle', 'money', huddleId];");
    const hook = read('src/screens/four-zone/useTwinWaiting.ts');
    expect(hook).toContain('twinMoneyCandidates(noticeRows, Date.now())');
    expect(hook).toContain('useQueries({ queries: moneyCandidates.map((huddleId) => ({ ...twinHuddleMoneyViewQuery(huddleId), enabled })) })');
    expect(hook).toContain("...(TWIN_HUDDLE_MONEY_ENABLED ? [['twin-huddle', 'money']] : []),");
    expect(hook).toContain('moneyViews: new Map(moneyCandidates.map(');
    expect(hook).toContain('for (const view of moneyViews) void view.refetch();');
  });
  it('待我处理 lists it under its own heading, and the plan page opens on the sheet', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('twinMoneys: twinWaiting.lists.moneys,');
    expect(matters).toContain("item.kind === 'twin_money'");
    expect(read('src/components/NeedsYouSection.tsx')).toContain("twin_money: { zh: '约个时间 · 记账单', en: 'Plan a time · bookkeeping sheet' },");
    const detail = read('src/screens/four-zone/TwinHuddleDetailScreen.tsx');
    expect(detail).toContain("section?: 'fill' | 'money'");
    expect(detail).toMatch(/section === 'money' \? \(\s*<View onLayout=\{\(event\) => landOnFill\(event\.nativeEvent\.layout\.y\)\}>\s*<TwinHuddleMoneyCard/);
  });
});

describe('the questions visitors asked, on 需要你 (C-79 #2 ①)', () => {
  it('are read again when the page comes into view and when the app comes back, not only on a pull', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    // A5: the referral reads follow them.
    expect(matters).toContain('    TWIN_EVERYONE_QUERY_KEY,\n    reviewKey,\n    ...(INTRODUCTIONS_ENABLED ? [REFERRALS_KEY] : []),\n  ]);');
    // FIX-6 (12-01): a pull collects its reads so the spinner stops when they finish.
    expect(matters).toContain('const reads: Promise<unknown>[] = [desktop.refetch(), everyone.refetch()];');
  });
});
