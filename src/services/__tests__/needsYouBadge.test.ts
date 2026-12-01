/**
 * M-13: in M0 builds the number on 需要你 is the computer approvals waiting for an answer plus unread notifications, a
 * computer approval counted once, and 我的 shows none. Reading a notice or answering an approval takes it off.
 */
import { jest, describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import type { MobileDesktopApproval } from '../desktopSync';
import { computerApprovalsWaiting } from '../mattersPending';
import { mobileM0NeedsYouTabLabel } from '../mobileM0';
import { isComputerApprovalNotice, needsYouCount, parseServerNotifications } from '../serverNotifications';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.parse('2026-11-22T03:00:00Z');

function approval(overrides: Partial<MobileDesktopApproval>): MobileDesktopApproval {
  return {
    approvalId: 'appr-1',
    deviceId: 'desk-1',
    taskId: 'task-1',
    title: 'Run tests',
    description: 'npm test',
    riskLevel: 'L1',
    status: 'pending',
    requestedAt: '2026-11-22T02:50:00Z',
    expiresAt: '2026-11-22T03:10:00Z',
    ...overrides,
  };
}

describe('the number on 需要你 (M-13)', () => {
  it('adds the approvals waiting to the unread notifications', () => {
    const rows = parseServerNotifications([
      { id: 1, title: '时间收齐了，来选吧', message: 'Pick a time.', read: false, data: { kind: 'twin_huddle', huddleId: 'h1' } },
      { id: 2, title: '新留言', message: 'Someone left a message.', read: false, data: { alertKind: 'twin_lead' } },
      { id: 3, title: 'Agent task completed', message: 'done', read: true },
    ]);
    expect(needsYouCount(1, rows)).toBe(3);
    expect(needsYouCount(0, [])).toBe(0);
  });

  it('counts a computer approval once: the notification it also writes is left out', () => {
    const rows = parseServerNotifications([{ id: 4, type: 'system', title: 'Desktop approval required · L2', message: 'Run tests', read: false }]);
    expect(rows.map(isComputerApprovalNotice)).toEqual([true]);
    expect(needsYouCount(1, rows)).toBe(1);
    expect(read('backend/src/modules/desktop-sync/desktop-sync.service.ts')).toContain(
      'title: `Desktop approval required · ${saved.riskLevel}`,',
    );
  });

  it('goes down once a notice has been read', () => {
    expect(needsYouCount(0, parseServerNotifications([{ id: 5, title: '新留言', message: 'x', read: false }]))).toBe(1);
    expect(needsYouCount(0, parseServerNotifications([{ id: 5, title: '新留言', message: 'x', read: true }]))).toBe(0);
  });

  it('counts a computer approval while it waits, not once it is answered or past its time', () => {
    const approvals = [
      approval({ approvalId: 'a1' }),
      approval({ approvalId: 'a2', expiresAt: '2026-11-22T02:59:00Z' }),
      approval({ approvalId: 'a3', status: 'approved' }),
      approval({ approvalId: 'a4', status: 'rejected' }),
      approval({ approvalId: ' ' }),
    ];
    expect(computerApprovalsWaiting(approvals, NOW)).toBe(1);
    expect(computerApprovalsWaiting(undefined, NOW)).toBe(0);
  });

  it('says the number to a screen reader', () => {
    expect(mobileM0NeedsYouTabLabel(0)).toEqual({ zh: '需要你', en: 'Needs you' });
    // C-103 #4 (A5-19 甲): the number counts what is new, as the line on 需要你 says.
    expect(mobileM0NeedsYouTabLabel(1)).toEqual({ zh: '需要你，有 1 件新的', en: 'Needs you, 1 new' });
    expect(mobileM0NeedsYouTabLabel(3)).toEqual({ zh: '需要你，有 3 件新的', en: 'Needs you, 3 new' });
  });

  it('M0 builds put it on 需要你 and none on 我的; other builds keep the old numbers', () => {
    const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(nav).toContain('badge={MOBILE_M0_ENABLED ? needsYou : approvals}');
    expect(nav).toContain('badge={MOBILE_M0_ENABLED ? undefined : unread}');
    expect(nav).toContain('tabBarAccessibilityLabel: MOBILE_M0_ENABLED ? t(mobileM0NeedsYouTabLabel(needsYou)) : t(NAV_CATALOG.matters.label),');
  });

  it('is read where the tab bar is, from the lists 通知 and 需要你 read, and again when the app comes back', () => {
    const hook = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const on = MOBILE_M0_ENABLED && signedIn;');
    expect(hook).toContain('useQuery({ ...serverNotificationsQuery, enabled: on })');
    expect(hook).toContain(
      "if (state === 'active') void readAgain(queryClient, [SERVER_NOTIFICATIONS_QUERY_KEY, DESKTOP_STATE_KEY, AGENT_REQUESTS_QUERY_KEY, NEEDS_YOU_QUERY_KEY]);",
    );
    // A5: the referrals waiting for my approval count with the twin pages, and their notice is left out once the list is read.
    expect(hook).toContain('return on ? needsYouCount(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : 0;');
    expect(read('src/screens/notifications/NotificationCenterScreen.tsx')).toContain(
      'useQuery({ ...serverNotificationsQuery, enabled: signedIn })',
    );
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('queryKey: DESKTOP_STATE_KEY,');
    expect(matters).toContain('if (MOBILE_M0_ENABLED && desktop.data) setApprovalCount(approvalsWaiting);');
    expect(matters).toContain('...(MOBILE_M0_ENABLED ? [SERVER_NOTIFICATIONS_QUERY_KEY, DESKTOP_STATE_KEY, AGENT_REQUESTS_QUERY_KEY, NEEDS_YOU_QUERY_KEY] : []),');
  });
});
