/**
 * M-09 / M-22: 通知 lists what the server keeps for the account (`GET /notifications`) and marks it read there;
 * the phone no longer polls `/notifications/recent`, which the backend never had. The page has no title of its
 * own under the Inbox's, the Inbox has no dead count squares, and the page's words come in both languages.
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const apiFetch = jest.fn() as jest.MockedFunction<
  (path: string, options?: RequestInit) => Promise<any>
>;

jest.mock('../api', () => ({
  apiFetch: (p: string, options?: RequestInit) => apiFetch(p, options),
}));

import {
  fetchServerNotifications,
  markAllServerNotificationsRead,
  markServerNotificationRead,
  opensTwinLeads,
  parseServerNotifications,
  unreadServerNotifications,
  SERVER_NOTIFICATIONS_LIMIT,
} from '../serverNotifications';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

const row = {
  id: '6f1c2c1e-0000-4000-8000-000000000001',
  userId: '6f1c2c1e-0000-4000-8000-0000000000aa',
  type: 'approval',
  title: '有一笔付款等你确认',
  message: '分身想替你付 30 元',
  read: false,
  actionUrl: null,
  data: { ref: 'x' },
  approvalStatus: 'pending',
  createdAt: '2026-11-21T13:00:00.000Z',
};

describe('parseServerNotifications', () => {
  it('reads the entity rows the backend sends; `message` is the body', () => {
    expect(parseServerNotifications([row])).toEqual([
      {
        id: row.id,
        type: 'approval',
        title: '有一笔付款等你确认',
        body: '分身想替你付 30 元',
        read: false,
        createdAt: Date.parse(row.createdAt),
      },
    ]);
  });

  it('accepts a wrapped list and drops rows it cannot key', () => {
    expect(parseServerNotifications({ notifications: [row, { title: 'no id' }, null, 'x'] }).map((item) => item.id)).toEqual([
      row.id,
    ]);
    expect(parseServerNotifications({ data: [row] })).toHaveLength(1);
    expect(parseServerNotifications(undefined)).toEqual([]);
    expect(parseServerNotifications({ message: 'Unauthorized' })).toEqual([]);
  });

  it('fills what is missing with neutral values, never made-up text', () => {
    expect(parseServerNotifications([{ id: 7, read: 'yes', createdAt: 'not a date' }])).toEqual([
      { id: '7', type: 'system', title: '', body: '', read: false, createdAt: 0 },
    ]);
  });

  it('counts unread rows', () => {
    expect(unreadServerNotifications([{ read: false }, { read: true }, { read: false }])).toBe(2);
    expect(unreadServerNotifications([])).toBe(0);
  });

  it("keeps an owner alert's kind and what it is about from `data` and nothing else from it (M-14, fix7 F-2)", () => {
    const lead = { ...row, type: 'system', data: { alertKind: 'twin_lead', ref: 'lead-1', agentId: 'agent-1', dedupeKey: 'twin_lead:lead-1' } };
    expect(parseServerNotifications([lead])).toEqual([
      {
        id: row.id,
        type: 'system',
        title: '有一笔付款等你确认',
        body: '分身想替你付 30 元',
        read: false,
        createdAt: Date.parse(row.createdAt),
        alertKind: 'twin_lead',
        alertRef: 'lead-1',
      },
    ]);
    const others = parseServerNotifications([{ ...row, data: null }, { ...row, data: 'twin_lead' }, { ...row, data: { alertKind: 7 } }]);
    expect(others.map((item) => 'alertKind' in item)).toEqual([false, false, false]);
  });

  it('a 新留言 row opens the contacts Visitors left, as the server lists it or as this phone received it (M-14)', () => {
    expect(opensTwinLeads({ type: 'system', alertKind: 'twin_lead' })).toBe(true);
    expect(opensTwinLeads({ type: 'twin_lead' })).toBe(true);
    for (const other of [{ type: 'system', alertKind: 'digest' }, { type: 'system', alertKind: 'share_reply' }, { type: 'approval' }, { type: 'system' }]) {
      expect(opensTwinLeads(other)).toBe(false);
    }
  });
});

describe('server calls', () => {
  beforeEach(() => apiFetch.mockReset());

  it('reads GET /notifications with the limit', async () => {
    apiFetch.mockResolvedValueOnce([row]);
    const items = await fetchServerNotifications();
    expect(apiFetch).toHaveBeenCalledWith(`/notifications?limit=${SERVER_NOTIFICATIONS_LIMIT}`, undefined);
    expect(items.map((item) => item.id)).toEqual([row.id]);
  });

  it('marks one read and all read with PUT', async () => {
    apiFetch.mockResolvedValue({ message: 'ok' });
    await markServerNotificationRead('a/b');
    await markAllServerNotificationsRead();
    expect(apiFetch.mock.calls).toEqual([
      ['/notifications/a%2Fb/read', { method: 'PUT' }],
      ['/notifications/mark-all-read', { method: 'PUT' }],
    ]);
  });
});

describe('the phone stops polling an address the backend never had (M-22)', () => {
  it('nothing asks for /notifications/recent any more', () => {
    for (const file of [
      'App.tsx',
      'src/services/realtime.service.ts',
      'src/testing/e2e.ts',
      'src/screens/notifications/NotificationCenterScreen.tsx',
    ]) {
      expect(read(file)).not.toMatch(/notifications\/recent/);
    }
    expect(read('App.tsx')).not.toMatch(/NotificationPolling/);
    expect(read('src/services/realtime.service.ts')).not.toMatch(/NotificationPolling|pollNotifications/);
  });

  it('the push token is still registered with the server', () => {
    expect(read('App.tsx')).toMatch(/apiFetch\('\/notifications\/register'/);
  });

  it('the offline test server answers the list the page now reads', () => {
    expect(read('src/testing/e2e.ts')).toMatch(/normalizedPath === '\/notifications'\) \{\n\s+return createJsonResponse\(\[\]\);/);
  });
});

describe('通知 page (M-09)', () => {
  const page = read('src/screens/notifications/NotificationCenterScreen.tsx');
  const inbox = read('src/screens/inbox/InboxScreen.tsx');

  it("lists the server's notifications for a signed-in account, and the tab badge follows them", () => {
    expect(page).toContain('useQuery({ ...serverNotificationsQuery, enabled: signedIn })');
    expect(read('src/services/serverNotifications.ts')).toMatch(/queryFn: \(\) => fetchServerNotifications\(\)/);
    expect(page).toMatch(/const signedIn = useAuthStore\(\(state\) => state\.isAuthenticated\);/);
    expect(page).toMatch(/setUnreadCount\(unreadServerNotifications\(serverRows\)\)/);
    expect(page).toMatch(/mutationFn: markServerNotificationRead/);
    expect(page).toMatch(/mutationFn: markAllServerNotificationsRead/);
    expect(read('src/stores/notificationStore.ts')).toMatch(
      /setUnreadCount: \(count\) => set\(\{ unreadCount: Math\.max\(0, count\) \}\)/,
    );
  });

  it('a 新留言 row is marked read and opens the contacts Visitors left where the four-zone 分身 tab exists (M-14)', () => {
    expect(page).toMatch(/if \(!row\.read\) \{\n\s+if \(fromServer\) markRead\.mutate\(row\.id\);\n\s+else markLocalRead\(row\.id\);\n\s+\}/);
    expect(page).toMatch(
      /if \(opensTwinLeads\(row\) && isMobileV6FeatureEnabled\('mobile\.four_zone_ia'\)\) \{\n\s+navigation\.navigate\('Main', \{ screen: 'Twin', params: \{ screen: 'TwinLeads', params: \{ back \}, initial: false \} \}, \{ pop: true \}\);/,
    );
  });

  it('says so when the server cannot be read, and lists what this phone received instead', () => {
    expect(page).toMatch(/testID="notification-center-server-failed"/);
    expect(page).toMatch(/const rows: Row\[\] = serverRows \?\? localRows;/);
  });

  it('has no title of its own and no English-only words', () => {
    expect(page).not.toMatch(/headerTitle|>Notifications</);
    expect(page).not.toMatch(/SafeAreaView|Alert\.alert/);
    for (const english of ['Mark all read', 'No notifications yet', 'Just now', 'Try again']) {
      expect(page).toMatch(new RegExp(`t\\(\\{ en: '${english}', zh: '`));
    }
  });

  it('the Inbox lost its three count squares and the fixed 接力 0', () => {
    expect(inbox).not.toMatch(/summaryRow|summaryCard|Handoffs|接力'|approvalCount|unreadCount/);
    expect(inbox).toMatch(/<NotificationCenterScreen \/>/);
  });
});
