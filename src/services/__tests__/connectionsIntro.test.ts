/**
 * C-85 #3 ⑥ (iOS, F): 「我的 → 连接」 for an account the feature is not open for said 「还没有连接任何应用。这项功能还没对你的账号开放。」
 * under a paragraph about signing in on Composio's page and pulling to refresh afterwards.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { composioConnectionsIntroShown } from '../composioConnect';
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
describe('the 连接 page intro', () => {
  it('goes when the feature is not open for the account, or the server has no connection set up', () => {
    expect(composioConnectionsIntroShown('not_found', undefined)).toBe(false);
    expect(composioConnectionsIntroShown(null, false)).toBe(false);
  });
  it('stays for someone who can connect, while loading and after another failure', () => {
    expect(composioConnectionsIntroShown(null, true)).toBe(true);
    expect(composioConnectionsIntroShown(null, undefined)).toBe(true);
    expect(composioConnectionsIntroShown('busy', undefined)).toBe(true);
  });
  it('the page shows it only through that check', () => {
    const page = read('src/screens/four-zone/MyConnectionsScreen.tsx');
    expect(page).toContain('{composioConnectionsIntroShown(failure, data?.configured) ? (');
    expect(page).toContain('testID="my-connections-intro"');
  });
});
