/**
 * C-103 #3 (iOS): back on the pages pushed onto 分身, 我的 and 需要你 is a JS goBack, on iOS only. Four pages had been
 * found that the native arrow did not take back (权限与急停, 带入与备份, 收入与回执, 留言); coord chose to change every pushed
 * page at once rather than wait for each to be found. Android keeps the native header back, not a pixel changed.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { jsBackHeader, jsBackTestId } from '../jsBack';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const tabs = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
const me = read('src/navigation/MeStackNavigator.tsx');
const back = read('src/navigation/JsHeaderBack.tsx');

describe('which back a pushed page gets', () => {
  it('Android, and anything that is not iOS, keeps the native back whatever the stack holds', () => {
    for (const os of ['android', 'web', 'windows', 'macos']) {
      expect([os, jsBackHeader(os, true), jsBackHeader(os, false), jsBackHeader(os, undefined)]).toEqual([os, 'native', 'native', 'native']);
    }
  });

  it('iOS: the JS 「‹」 when there is a page under it in its stack, nothing on the stack\'s home', () => {
    expect(jsBackHeader('ios', true)).toBe('js');
    expect(jsBackHeader('ios', true, false)).toBe('js');
    expect(jsBackHeader('ios', false, true)).toBe('none');
    expect(jsBackHeader('ios', undefined, true)).toBe('none');
  });

  it('A5-26 iOS: a page other than the home that is alone in its stack (opened from another tab or a push) still gets it', () => {
    expect(jsBackHeader('ios', false, false)).toBe('js');
    expect(jsBackHeader('ios', undefined, false)).toBe('js');
    expect(jsBackHeader('ios', false)).toBe('js');
    // e.g. 需要你's order row (resolveFourZoneNavigation, no initial: false) opens 收入与回执 in a 分身 stack not opened yet.
  });

  it('the home is told by the stack: 需要你 and 分身 by name, 我的 by the first page it was mounted with', () => {
    expect(back).toContain("jsBackHeader(os, canGoBack, routeName === fallback) === 'js' ? (");
    expect(me).toContain("{ fallback: initialRouteName ?? 'Profile',");
    expect(me).toContain('<Stack.Screen name="Profile" component={ProfileScreen}');
  });

  it('the pages that had their own JS back keep their testIDs; the others get back-<route>', () => {
    expect(['SovereigntyControlPlane', 'MyImport', 'TwinIncome', 'TwinLeads', 'MattersSchedule'].map(jsBackTestId)).toEqual([
      'permissions-back',
      'my-import-back',
      'twin-income-back',
      'back-TwinLeads',
      'back-MattersSchedule',
    ]);
  });
});

describe('the header options', () => {
  it('off iOS add nothing to the stack options, so Android draws exactly what it drew before', () => {
    expect(back).toContain("if (jsBackHeader(os, true) === 'native') return {};");
    // The only place the native back is hidden or the header left is drawn is past that return.
    const afterReturn = back.slice(back.indexOf("if (jsBackHeader(os, true) === 'native') return {};"));
    expect(back.match(/headerBackVisible: false/g)).toHaveLength(1);
    expect(afterReturn).toContain('headerBackVisible: false,');
    expect(afterReturn).toContain("jsBackHeader(os, canGoBack, routeName === fallback) === 'js' ? (");
    expect(afterReturn).toContain('testID={jsBackTestId(routeName)}');
  });

  it('every stack passes the platform it runs on', () => {
    expect(tabs).toContain("...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback, label: t({ en: 'Back', zh: '返回' }), color: c.textPrimary }),");
    expect(me).toContain("...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback: initialRouteName ?? 'Profile', label: t({ en: 'Back', zh: '返回' }), color: colors.textPrimary }),");
    expect(`${tabs}\n${me}`).not.toMatch(/jsBackScreenOptions\('ios'/);
  });
});

describe('the three stacks use it', () => {
  it('需要你 and 分身 open their home when there is nothing to go back to; the companion stack keeps its options', () => {
    expect(tabs).toContain("<MattersStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'MattersHome')} screenLayout={accountOnlyScreens}>");
    expect(tabs).toContain("<TwinStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'TwinHome')} screenLayout={twinScreens}>");
    expect(tabs).toContain('<CompanionStack.Navigator id={undefined} screenOptions={stackOptions(c)}>');
    expect(tabs).toContain('...stackOptions(c),');
  });

  it('我的 does it in its screenOptions, after its own header style', () => {
    const start = me.indexOf('screenOptions={({ navigation, route }) => ({');
    const end = me.indexOf('})}', start);
    expect(start).toBeGreaterThan(0);
    const options = me.slice(start, end);
    expect(options).toContain("headerBackButtonDisplayMode: 'minimal',");
    expect(options.indexOf('...jsBackScreenOptions(')).toBeGreaterThan(options.indexOf("headerBackButtonDisplayMode: 'minimal',"));
  });

  it('no pushed page draws its own JS back any more, except 元神 (its 「‹ 返回」 from 08-02, on both platforms)', () => {
    expect(tabs).not.toContain('headerLeft');
    expect(me.match(/headerLeft: \(\) =>/g)).toHaveLength(1);
    expect(me).toContain('testID="soul-core-back"');
    expect(`${tabs}\n${me}`).not.toMatch(/testID="(permissions|my-import|twin-income)-back"/);
  });
});
