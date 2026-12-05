/**
 * fix7 F-2 (C-121): 需要你's line, its 通知 row and the tab agreed (D 35 / 34 / 35, E 26 / 24 / 26), but the 通知 page said
 * 41 and 32 unread. The row left out every notice of a computer approval, of another Agent's request and of a referral
 * waiting for me, also when that thing was already handled and no longer listed on 需要你. Now only the notices of things
 * 需要你 really lists are left out, and the page says how many of its unread ones those are:
 *   page unread = 通知 row + notices of listed things;  tab = 通知 row + listed things (each once).
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import {
  needsYouNoticesRowCount,
  notificationsListedOnNeedsYou,
  notificationsUnreadLine,
} from '../needsYou';
import { isListedReferralNotice, referralPagesWaiting } from '../referralSteps';
import {
  needsYouCount,
  needsYouCountParts,
  needsYouCountTotal,
  parseServerNotifications,
  unreadServerNotifications,
} from '../serverNotifications';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', file), 'utf8').replace(/\r\n/g, '\n');
const at = (minutes: number) => new Date(Date.parse('2026-12-03T04:00:00Z') + minutes * 60_000).toISOString();

const rows = parseServerNotifications([
  // a referral waiting for my approval (listed) and one already handled (not listed any more)
  { id: 1, title: '有一个转介等你批准', message: 'x', read: false, createdAt: at(1), data: { alertKind: 'introduction_approval', ref: 'int-waiting' } },
  { id: 2, title: '有一个转介等你批准', message: 'x', read: false, createdAt: at(2), data: { alertKind: 'introduction_approval', ref: 'int-done' } },
  { id: 3, title: '有人把客户转给你', message: 'x', read: false, createdAt: at(3), data: { alertKind: 'introduction_received', ref: 'int-done-2' } },
  // a request from another Agent still undecided (listed) and one decided
  { id: 4, title: 'Agent request', message: 'x', read: false, createdAt: at(4), data: { alertKind: 'agent_request', ref: 'rcpt-open' } },
  { id: 5, title: 'Agent request', message: 'x', read: false, createdAt: at(5), data: { alertKind: 'agent_request', ref: 'rcpt-decided' } },
  // two computer approval notices, one approval still waits (the newer notice is its)
  { id: 6, title: 'Desktop approval required · L2', message: 'old', read: false, createdAt: at(6) },
  { id: 7, title: 'Desktop approval required · L1', message: 'new', read: false, createdAt: at(7) },
  // plain notices, one read
  { id: 8, title: '新留言', message: 'a', read: false, createdAt: at(8) },
  { id: 9, title: '新留言', message: 'b', read: true, createdAt: at(9) },
]);

const referralPages = referralPagesWaiting([{ id: 'int-waiting', role: 'introducer', status: 'c_consented' }] as never)!;
const badgeRows = rows.filter((row) => !isListedReferralNotice(row, referralPages));

describe('the 通知 row leaves out only the notices of things 需要你 lists', () => {
  it('keeps the data.ref of an owner alert', () => {
    expect(rows.map((row) => row.alertRef ?? null)).toEqual(['int-waiting', 'int-done', 'int-done-2', 'rcpt-open', 'rcpt-decided', null, null, null, null]);
  });

  it('a referral notice is left out only while its referral is listed', () => {
    expect(rows.map((row) => isListedReferralNotice(row, referralPages))).toEqual([true, false, false, false, false, false, false, false, false]);
    expect(isListedReferralNotice({ alertKind: 'introduction_approval' }, referralPages)).toBe(false);
    expect(isListedReferralNotice({ alertKind: 'introduction_replied', alertRef: 'int-waiting' }, referralPages)).toBe(false);
  });

  it('the parts: one approval, one request, one referral listed; every other unread notice is a notice', () => {
    const parts = needsYouCountParts(1, badgeRows, ['rcpt-open'], null, referralPages);
    expect(parts).toEqual({ approvals: 1, agentRequests: 1, asks: 0, plans: 0, finds: 0, referrals: 1, notices: 5 });
    // notices: the two handled referrals, the decided request, the older approval notice, the new message.
    const unread = unreadServerNotifications(rows);
    expect(unread).toBe(8);
    expect(needsYouNoticesRowCount(parts, unread)).toBe(5);
    // page = row + notices of listed things (approval 7, request 4, referral 1).
    expect(notificationsListedOnNeedsYou(parts, unread)).toBe(3);
    expect(needsYouNoticesRowCount(parts, unread) + notificationsListedOnNeedsYou(parts, unread)).toBe(unread);
    // tab = row + listed things.
    expect(needsYouCountTotal(parts)).toBe(5 + 3);
    expect(needsYouCount(1, badgeRows, ['rcpt-open'], null, referralPages)).toBe(8);
  });

  it('nothing listed: no notice is left out, the row equals the page', () => {
    const parts = needsYouCountParts(0, rows, [], null, []);
    expect(parts.notices).toBe(unreadServerNotifications(rows));
    expect(notificationsListedOnNeedsYou(parts, unreadServerNotifications(rows))).toBe(0);
  });

  it('as before: a count instead of ids leaves out every request notice; nothing read yet leaves them all in', () => {
    expect(needsYouCountParts(0, rows, 1, null, null).notices).toBe(8 - 2);
    expect(needsYouCountParts(0, rows, null, null, null).notices).toBe(8);
    // more approvals waiting than notices: every approval notice is left out, never fewer than none
    expect(needsYouCountParts(5, rows, null, null, null).notices).toBe(8 - 2);
  });

  it('the page says how many of its unread notices are about things on 需要你, and only then', () => {
    expect(notificationsUnreadLine(8, 3)).toEqual({ zh: '8 条未读，其中 3 条说的是「需要你」里列着的事', en: '8 unread, 3 of them about things listed on Needs you' });
    expect(notificationsUnreadLine(8, 0)).toEqual({ zh: '8 条未读', en: '8 unread' });
    expect(notificationsUnreadLine(2, 5)).toEqual({ zh: '2 条未读', en: '2 unread' });
    expect(notificationsListedOnNeedsYou(null, 8)).toBe(0);
  });

  it('wired: the badge passes the request ids and drops only listed referral notices; the page reads the parts of this account in M0 builds', () => {
    const hook = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const requestsWaiting = requests.data ? needsYouAgentRequestIds(requests.data.requests, requests.data.relationships, kept, Date.now()) : null;');
    expect(hook).toContain('.filter((row) => !isListedReferralNotice(row, referralPages));');
    const page = read('src/screens/notifications/NotificationCenterScreen.tsx');
    expect(page).toContain('const noticeParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, noticeUserId));');
    expect(page).toContain('const listedOnNeedsYou = notificationsListedOnNeedsYou(MOBILE_M0_ENABLED && fromServer ? noticeParts : null, unread);');
    expect(page).toContain('{t(notificationsUnreadLine(unread, listedOnNeedsYou))}');
  });
});
