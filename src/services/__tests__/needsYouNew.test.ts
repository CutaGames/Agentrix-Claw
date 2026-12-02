/**
 * C-95 #2 / A5-19, C-103 #4 (coord chose 甲): A's tab said 「需要你，有 5 件事」 while the page said 「4 件事要你拍板：4 件跟进」.
 * The tab counts what is new (5 unread notices); the page's line counted only the decision cards (4 follow-ups). The tab's
 * number stays; the page's line now goes on 「另有 5 件新的：5 条通知没读。」, and the tab is said 「有 5 件新的」.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { needsYouHeadline, needsYouNewLine } from '../needsYou';
import { mobileM0NeedsYouTabLabel } from '../mobileM0';
import { needsYouCount, needsYouCountParts, needsYouCountTotal, type NeedsYouCountPartsV1 } from '../serverNotifications';
import type { TwinPage } from '../twinPage';
import { needsYouNewPartsFor, useNeedsYouNewStore } from '../../stores/needsYouNewStore';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const notice = (title: string, opens?: TwinPage) => ({ read: false, title, type: 'system', ...(opens ? { opens } : {}) });
const none: NeedsYouCountPartsV1 = { approvals: 0, agentRequests: 0, asks: 0, plans: 0, finds: 0, referrals: 0, notices: 0 };

describe('the parts of the tab number', () => {
  it("add up to needsYouCount, each page once, sorted by the page it opens", () => {
    const pages: TwinPage[] = [
      { screen: 'TwinHuddleDetail', params: { id: 'h1' } },
      { screen: 'TwinHuddleDetail', params: { id: 'h1', section: 'fill' } },
      { screen: 'TwinHuddleSeriesDetail', params: { id: 's1' } },
      { screen: 'TwinHuddleFillInvite', params: { personId: 'p1' } },
      { screen: 'TwinFindDetail', params: { id: 'f1' } },
      { screen: 'TwinFindIntro', params: { bridgeId: 'b1' } },
      { screen: 'TwinReferrals', params: { id: 'r1' } },
      { screen: 'TwinAskDetail', params: { id: 'q9' } },
    ];
    const rows = [
      notice('a'),
      notice('b'),
      { read: true, title: 'old', type: 'system' },
      notice('the plan again', { screen: 'TwinHuddleDetail', params: { id: 'h1' } }),
      notice('Desktop approval required: run'),
    ];
    const parts = needsYouCountParts(2, rows, 1, ['q1', 'q2'], pages);
    expect(parts).toEqual({ approvals: 2, agentRequests: 1, asks: 3, plans: 3, finds: 2, referrals: 1, notices: 2 });
    expect(needsYouCountTotal(parts)).toBe(needsYouCount(2, rows, 1, ['q1', 'q2'], pages));
    expect(needsYouCountTotal(parts)).toBe(14);
    expect(needsYouCountParts(0, [], null, null, null)).toEqual(none);
  });
});

describe('the line under the decision cards', () => {
  it("A on staging: 4 follow-ups and 5 notices not read", () => {
    const parts = { ...none, notices: 5 };
    const newLine = needsYouNewLine(parts, 'zh', true);
    expect(newLine).toBe('另有 5 件新的：5 条通知没读。');
    expect(needsYouHeadline('4 件事要你拍板：4 件跟进。', newLine, 'zh')).toBe('4 件事要你拍板：4 件跟进。另有 5 件新的：5 条通知没读。');
    expect(mobileM0NeedsYouTabLabel(needsYouCountTotal(parts)).zh).toBe('需要你，有 5 件新的');
  });

  it('every kind, in a fixed order; English; and with no decision cards', () => {
    const parts = { approvals: 1, agentRequests: 2, asks: 1, plans: 2, finds: 1, referrals: 1, notices: 3 };
    expect(needsYouNewLine(parts, 'zh', true)).toBe(
      '另有 11 件新的：1 件电脑审批，2 条别人 Agent 的请求，1 个朋友的问题等你答，2 件约时间的事轮到你，1 件帮忙找人的事等你，1 件转介等你处理，3 条别的通知没读。',
    );
    expect(needsYouNewLine(parts, 'en', true)).toBe(
      "Also 11 new: 1 computer approval, 2 requests from other Agents, 1 friend's question to answer, 2 plans waiting for you, 1 find waiting for you, 1 referral waiting for you, 3 other unread notices.",
    );
    const alone = needsYouNewLine({ ...none, referrals: 1, notices: 1 }, 'zh', false);
    expect(alone).toBe('有 2 件新的：1 件转介等你处理，1 条别的通知没读。');
    expect(needsYouHeadline(null, alone, 'zh')).toBe(alone);
    expect(needsYouHeadline('1 件事要你拍板：1 件跟进。', null, 'zh')).toBe('1 件事要你拍板：1 件跟进。');
    expect(needsYouHeadline('1 thing needs you: 1 follow-up.', 'Also 1 new: 1 unread notice.', 'en')).toBe('1 thing needs you: 1 follow-up. Also 1 new: 1 unread notice.');
  });

  // QA-26 (12-01, qa-android q2-a60-inbox): A had 9 unread notices (the 通知 row and the notices page said 9; read on
  // staging: 9). One of them was the plan already said as 「1 件约时间的事轮到你」, so the line said 「8 条通知没读」 and read
  // as one off. The notices after another kind are now the other ones.
  it('QA-26: after another kind the notices are 「别的通知」; alone they are just 「通知」', () => {
    expect(needsYouNewLine({ ...none, plans: 1, notices: 8 }, 'zh', true)).toBe('另有 9 件新的：1 件约时间的事轮到你，8 条别的通知没读。');
    expect(needsYouNewLine({ ...none, plans: 1, notices: 1 }, 'en', true)).toBe('Also 2 new: 1 plan waiting for you, 1 other unread notice.');
    expect(needsYouNewLine({ ...none, notices: 8 }, 'zh', true)).toBe('另有 8 件新的：8 条通知没读。');
  });

  it('says nothing when the tab has no number, or none worked out yet', () => {
    expect(needsYouNewLine(none, 'zh', true)).toBeNull();
    expect(needsYouNewLine(null, 'zh', true)).toBeNull();
    expect(needsYouHeadline(null, null, 'zh')).toBeNull();
    expect(mobileM0NeedsYouTabLabel(0)).toEqual({ zh: '需要你', en: 'Needs you' });
  });
});

describe('the parts belong to one account (A5-25, C-105 #8)', () => {
  it('are read only for the account they were worked out for, and cleared with no account', () => {
    const five = { ...none, notices: 5 };
    useNeedsYouNewStore.getState().setParts('user-a', five);
    expect(needsYouNewPartsFor(useNeedsYouNewStore.getState(), 'user-a')).toEqual(five);
    expect(needsYouNewPartsFor(useNeedsYouNewStore.getState(), 'user-g')).toBeNull();
    expect(needsYouNewPartsFor(useNeedsYouNewStore.getState(), null)).toBeNull();
    useNeedsYouNewStore.getState().setParts(null, five);
    expect(useNeedsYouNewStore.getState()).toMatchObject({ userId: null, parts: null });
    useNeedsYouNewStore.getState().setParts('user-a', null);
    expect(useNeedsYouNewStore.getState()).toMatchObject({ userId: null, parts: null });
  });
});

describe('wiring', () => {
  it('the tab works the parts out from the same inputs as its number and keeps them for the page', () => {
    const hook = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const parts = on ? needsYouCountParts(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : null;');
    expect(hook).toContain('return on ? needsYouCount(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : 0;');
    expect(hook).toContain('setNewParts(userId, partsKey ? (JSON.parse(partsKey) as NeedsYouCountPartsV1) : null);');
    expect(hook).toContain('useEffect(() => () => setNewParts(null, null), [setNewParts]);');
  });

  it('需要你 puts the line after its summary, in the same calm card', () => {
    const section = read('src/components/NeedsYouSection.tsx');
    expect(section).toContain('const newParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, userId));');
    expect(section).toContain('const shown = query.isLoading ? null : needsYouHeadline(summary, needsYouNewLine(newParts, lang, summary !== null), lang);');
    expect(section).toContain('<Text style={styles.summaryText}>{shown}</Text>');
  });
});
