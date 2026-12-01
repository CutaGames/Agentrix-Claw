/**
 * C-85 #3 ① / C-86 #11 / C-89 #6 (iOS, F, G and B): on 「我的 → 权限与急停」 the back arrow and the swipe from the left
 * edge left the page standing, the first tap sending its scroll back to the top; Android went back, and tapping the
 * 我的 tab (a JS pop) went back on iOS too. The native pop did not reach the JS route, which put the page back.
 * - Back on this page is a JS goBack (like 元神, `soul-core-back`), not the native arrow.
 * - The page has no pull-to-refresh any more: UIRefreshControl is the one native piece only this 我的 page had, and the
 *   scroll jumping to the top is what it does when its page is added back to the window. It reads again on every opening.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const screen = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
const stack = read('src/navigation/MeStackNavigator.tsx');

describe('权限与急停 lets back through on iOS', () => {
  const block = stack.slice(stack.indexOf('        name="SovereigntyControlPlane"'), stack.indexOf('<Stack.Screen name="ToyBinding"'));

  it('back is a JS goBack in the header, with MyHome when there is nothing to go back to', () => {
    expect(block).toContain('headerBackVisible: false,');
    expect(block).toContain('testID="permissions-back"');
    expect(block).toContain('if (navigation.canGoBack()) navigation.goBack();');
    expect(block).toContain("else navigation.navigate('MyHome');");
  });

  it('the page has no pull-to-refresh and reads again on every opening', () => {
    expect(screen).not.toContain('RefreshControl');
    expect(screen).toContain("refetchOnMount: 'always',");
  });

  it('the page does not open itself again; its only navigation is the line to the emergency stop in 分身', () => {
    expect(screen).not.toMatch(/navigation\.(push|replace)\(/);
    expect(screen.match(/navigation\.navigate\(/g)).toHaveLength(1);
    expect(screen).toContain('navigation.navigate(...permissionsStopTarget())');
  });
});
