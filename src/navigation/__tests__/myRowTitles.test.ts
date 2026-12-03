/**
 * C-14 F-2 (three-end board): six pages opened from 我的 had titles that did not match the row tapped (钱包与预算 opened
 * 「钱包」, 权限与急停 opened 「授权中枢」, …), and 「其他待批准」 on 需要你 opened 「通知」. A page a row opens now carries
 * that row's words from the shared catalog, and the 需要你 row is named after the page it opens.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { NAV_CATALOG } from '../navCatalog';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const stack = read('src/navigation/MeStackNavigator.tsx');
const routes = read('src/navigation/four-zone/fourZoneRoutes.ts');

function myRowScreens(): Array<[string, string]> {
  const start = routes.indexOf('\n  my: {\n');
  const block = routes.slice(start, routes.indexOf('\n  },\n', start));
  return Array.from(block.matchAll(/^\s+(\w+): (?:[A-Z_]+ \? )?\{ tab: 'My', screen: '(\w+)' \}/gm), (m) => [m[1], m[2]]);
}

describe('pages opened from 我的 carry the words of the row tapped', () => {
  it('finds the rows that open a page', () => {
    expect(myRowScreens().map(([row]) => row)).toEqual(
      expect.arrayContaining(['identity', 'connections', 'devices', 'wallet', 'permissions', 'plan', 'appearance', 'settings']),
    );
  });

  it('every such page is titled from its row in the shared catalog', () => {
    for (const [row, screen] of myRowScreens()) {
      if (row === 'home') continue;
      expect(NAV_CATALOG.my.tabs.some((tab) => tab.id === row)).toBe(true);
      const line = stack.split('\n').find((l) => l.includes(`<Stack.Screen name="${screen}" `));
      if (line !== undefined) {
        expect(line).toContain(`options={{ title: t(myRowTitle('${row}')) }}`);
        continue;
      }
      // A screen with its own header options (权限与急停's back, C-89 #6) is written over several lines.
      const start = stack.indexOf(`        name="${screen}"\n`);
      expect(start).toBeGreaterThan(-1);
      expect(stack.slice(start, stack.indexOf('/>\n', stack.indexOf('})}', start)))).toContain(`title: t(myRowTitle('${row}')),`);
    }
  });

  it('the title helper reads the catalog', () => {
    expect(stack).toContain("import { navZone, type NavLabel } from './navCatalog';");
    expect(stack).toContain("return navZone('my').tabs.find((tab) => tab.id === row)?.label ?? navZone('my').label;");
    expect(stack).not.toMatch(/zh: '授权中枢'|zh: '连接的应用'|zh: '订阅' \}|zh: '钱包' \}|zh: '记忆' \}|zh: '设置' \}/);
  });

  it('the catalog words the pages now show', () => {
    const label = (row: string) => NAV_CATALOG.my.tabs.find((tab) => tab.id === row)?.label.zh;
    expect(['identity', 'connections', 'wallet', 'permissions', 'plan', 'settings'].map(label)).toEqual([
      '身份与记忆',
      '连接',
      '钱包与预算',
      '权限与急停',
      '套餐与模型',
      '设置与隐私',
    ]);
  });
});

describe('the 需要你 row that opens the notifications says so', () => {
  const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
  const inbox = read('src/screens/inbox/InboxScreen.tsx');

  it('is named 通知 like the page, and counts unread notifications', () => {
    const row = matters.slice(matters.indexOf("label={t({ en: 'Notifications', zh: '通知' })}"));
    expect(row.slice(0, row.indexOf('/>'))).toContain("onPress={() => navigation.navigate('Inbox')}");
    // T-29 (release-1203 gaps #5): the row counts what the line on top calls 「条通知没读」; all unread is the fallback.
    expect(matters).toContain('const unreadAll = useNotificationStore((state) => state.unreadCount);');
    expect(matters).toContain('const unreadNotifications = needsYouNoticesRowCount(MOBILE_M0_ENABLED ? noticeParts : null, unreadAll);');
    expect(matters).not.toContain('其他待批准');
    expect(inbox).toContain("{t({ en: 'Notifications', zh: '通知' })}");
  });
});
