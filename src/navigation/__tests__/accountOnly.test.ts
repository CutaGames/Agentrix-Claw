/**
 * Mobile audit Q-6 / Q-10 / D-6 (build 557, 11-21): a guest (「先逛逛」) opened pages that need an account. They showed
 * raw reasons (「agent_account_required」, 「No pet agent account found.」, 「电脑审批加载失败」), and the guest token made
 * account endpoints answer 500 (desktop-sync/state 48 times in 14 minutes). Q-7: 「开始创建」 sent a guest to the web.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import * as React from 'react';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
jest.mock('../../components/SignInRequired', () => ({ SignInRequired: () => null }));

import { AccountOnly, accountOnlyLayout } from '../accountOnly';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('accountOnlyLayout', () => {
  const page = React.createElement('Page');
  const layout = accountOnlyLayout(['Settings']);

  it('puts a screen behind the account check', () => {
    const wrapped = layout({ route: { name: 'TwinPassport' }, children: page });
    expect(wrapped.type).toBe(AccountOnly);
    expect((wrapped.props as { children: unknown }).children).toBe(page);
  });

  it('leaves a screen named open to guests as it is', () => {
    expect(layout({ route: { name: 'Settings' }, children: page })).toBe(page);
  });

  it('lets only a real sign-in through, not a guest token', () => {
    const source = read('src/navigation/accountOnly.tsx');
    expect(source).toContain('useAuthStore((state) => state.isAuthenticated)');
    expect(source).not.toContain('state.token');
  });
});

describe('which stacks use it', () => {
  it('我的: everything except settings kept on the phone, scanning and the notice list', () => {
    const me = read('src/navigation/MeStackNavigator.tsx');
    expect(me).toContain("const meAccountOnly = accountOnlyLayout(['Appearance', 'Settings', 'Scan', 'NotificationCenter']);");
    // C-85 #3 ④: a page opened from 需要你 goes back there, inside the account check.
    expect(me).toContain('meAccountOnly({ route, children: <TwinPageBack>{children}</TwinPageBack> });');
    expect(me).toMatch(/<Stack\.Navigator id=\{undefined\}\n\s+initialRouteName=\{initialRouteName\}\n\s+screenLayout=\{meScreenLayout\}/);
    // A screen's own `layout` wins over the stack's, so only the home page may have one.
    expect(me.match(/\blayout=\{/g)).toHaveLength(1);
    expect(me).toMatch(/name="MyHome"[^\n]*layout=\{tabPageLayout\}/);
  });

  it('需要你 and 分身: everything except the home pages', () => {
    const tabs = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(tabs).toContain('const accountOnlyScreens = accountOnlyLayout([]);');
    expect(tabs).toContain("<MattersStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'MattersHome')} screenLayout={accountOnlyScreens}>");
    // M-21: a 分身 page also goes back to where it was opened from, inside the account check.
    expect(tabs).toContain('accountOnlyScreens({ route, children: <TwinPageBack>{children}</TwinPageBack> });');
    expect(tabs).toContain("<TwinStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'TwinHome')} screenLayout={twinScreens}>");
    const ownLayouts = tabs.split('\n').filter((line) => /\blayout=\{/.test(line));
    expect(ownLayouts).toHaveLength(2);
    expect(ownLayouts[0]).toContain('name="MattersHome"');
    expect(ownLayouts[1]).toContain('name="TwinHome"');
  });

  it('a guest who signs in from the sheet goes back to the page they were on', () => {
    const root = read('src/navigation/RootNavigator.tsx');
    expect(root).toMatch(
      /name="Auth"\n\s+component=\{AuthNavigator\}\n\s+options=\{\{ presentation: 'modal', animation: 'slide_from_bottom' \}\}\n\s+\/\/[^\n]*\n\s+navigationKey=\{isAuthenticated \? 'auth-sheet-signed-in' : 'auth-sheet-guest'\}/,
    );
  });
});

describe('the home pages a guest can open', () => {
  const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
  const twin = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const my = read('src/screens/four-zone/MyHomeScreen.tsx');

  it('do not count a guest token as signed in', () => {
    for (const source of [matters, twin, my]) {
      expect(source).not.toContain('!!state.token');
    }
    expect(matters).toContain('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(twin).toContain('const signedIn = useAuthStore((state) => state.isAuthenticated);');
  });

  it('需要你: no account reads and no error line for a guest, a sign-in card instead', () => {
    expect(matters).toMatch(/\{MOBILE_M0_ENABLED && signedIn \? \(\n\s+<View\n[\s\S]*?<NeedsYouSection\n[\s\S]*?\n\s+\) : null\}/);
    expect(matters).toMatch(/const refresh = \(\) => \{\n\s+if \(!signedIn\) return;/);
    expect(matters).toMatch(/\{!signedIn \? \(\n\s+<SignInCard[\s\S]*?testID="matters-guest"/);
    expect(matters).toContain('{signedIn && !loading && !desktop.isError && items.length === 0');
  });

  it('分身: 「开始创建」 takes a guest to sign in, not to the web', () => {
    expect(twin).toMatch(/onPress=\{signedIn \? openWeb : openSignIn\}\n\s+accessibilityRole="button"\n[^\n]*\n\s+testID="twin-start-button"/);
    expect(twin).toContain("zh: '先登录，登录后回到这里接着做。'");
  });

  it('我的: a sign-in card for a guest', () => {
    expect(my).toMatch(/\{!signedIn \? \(\n\s+<SignInCard[\s\S]*?testID="my-home-guest"/);
  });

  it('the placeholder says it in both languages and opens the sign-in sheet', () => {
    const card = read('src/components/SignInRequired.tsx');
    expect(card).toContain("navigation.navigate('Auth', { screen: 'Login' })");
    expect(card).toContain("t({ en: 'Sign in to use this', zh: '登录后可用' })");
    expect(card).toContain("const SIGN_IN = { en: 'Sign in', zh: '登录' };");
  });
});
