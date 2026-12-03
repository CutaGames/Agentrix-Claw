/**
 * T-29 (release-1203 gaps #5, coord): 需要你's line said 「有 21 件新的：21 条通知没读」 while the 通知 row said 34 (Android 562,
 * user 10; iOS E: 11 and 19). The row counted every unread notice; the line leaves out notices of things it counts on
 * their own. The row now counts what the line calls 通知, so both say the same number on both phones.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { needsYouNewLine, needsYouNoticesRowCount } from '../needsYou';
import { needsYouCountParts, parseServerNotifications, unreadServerNotifications } from '../serverNotifications';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', file), 'utf8');

describe('the 通知 row and the line on top agree', () => {
  const rows = parseServerNotifications([
    { id: 1, title: 'Desktop approval required · L2', message: 'Run tests', read: false },
    { id: 3, title: '新留言', message: 'a', read: false },
    { id: 4, title: '新留言', message: 'b', read: false },
    { id: 5, title: '新留言', message: 'c', read: true },
  ]);

  it('the row shows the notices the line names, not every unread one', () => {
    const parts = needsYouCountParts(1, rows);
    expect(unreadServerNotifications(rows)).toBe(3);
    expect(parts.notices).toBe(2);
    expect(needsYouNoticesRowCount(parts, unreadServerNotifications(rows))).toBe(2);
    expect(needsYouNewLine(parts, 'zh', false)).toContain('2 条别的通知没读');
    // Only notices: the line says 「N 条通知没读」 and the row says N.
    const plain = needsYouCountParts(0, rows.slice(1));
    expect(needsYouNewLine(plain, 'zh', false)).toBe('有 2 件新的：2 条通知没读。');
    expect(needsYouNoticesRowCount(plain, 2)).toBe(2);
  });

  it('negative: before the parts are worked out (or in a build without them) the row is as before', () => {
    expect(needsYouNoticesRowCount(null, 34)).toBe(34);
  });

  it('需要你 reads the parts for the signed-in account only, in M0 builds', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('const noticeParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, noticeUserId));');
    expect(matters).toContain('const unreadNotifications = needsYouNoticesRowCount(MOBILE_M0_ENABLED ? noticeParts : null, unreadAll);');
    expect(matters).toContain("value={unreadNotifications > 0 ? String(unreadNotifications) : undefined}");
  });
});
