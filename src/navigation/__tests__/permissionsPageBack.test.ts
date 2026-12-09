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
import { jsBackHeader, jsBackTestId } from '../jsBack';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const screen = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
const stack = read('src/navigation/MeStackNavigator.tsx');

describe('权限与急停 lets back through on iOS', () => {
  it('back is the 我的 stack\'s JS goBack on iOS (C-103 #3, iosJsBack.test.ts), with MyHome when there is nothing to go back to', () => {
    expect(stack).toContain("<Stack.Screen name=\"SovereigntyControlPlane\" component={SovereigntyControlPlaneScreen} options={{ title: t(myRowTitle('permissions')) }} />");
    expect(stack).toContain("...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback: initialRouteName ?? 'Profile',");
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toContain('<MeStackNavigator initialRouteName="MyHome" />');
    expect(jsBackTestId('SovereigntyControlPlane')).toBe('permissions-back');
    expect(jsBackHeader('ios', true)).toBe('js');
  });

  it('the page has no pull-to-refresh and reads again on every opening', () => {
    expect(screen).not.toContain('RefreshControl');
    expect(screen).toContain("refetchOnMount: 'always',");
  });

  it('the page does not open itself again; it goes only to the emergency stop in 分身 and (O-17) to 钱包与预算', () => {
    expect(screen).not.toMatch(/navigation\.(push|replace)\(/);
    expect(screen.match(/navigation\.navigate\(/g)).toHaveLength(2);
    expect(screen).toContain('navigation.navigate(...permissionsStopTarget())');
    expect(screen).toContain("navigation.navigate('MyWallet')");
    expect(screen).not.toContain("navigate('SovereigntyControlPlane'");
  });
});
