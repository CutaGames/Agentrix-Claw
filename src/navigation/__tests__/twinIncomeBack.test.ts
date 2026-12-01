/**
 * C-96 #1 (iOS, G): 「分身 → 收入与回执」 did not go back with the header arrow (tapped twice); tapping the 分身 tab did.
 * Same as 带入与备份 (C-94 #4 ①) and 权限与急停 (FIX-5). Since C-103 #3 the JS back is the 分身 stack's, on iOS only
 * (iosJsBack.test.ts); this page keeps its testID.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { jsBackHeader, jsBackTestId } from '../jsBack';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
const back = read('src/navigation/JsHeaderBack.tsx');

describe('收入与回执 lets back through on iOS', () => {
  it('is registered once, and takes the stack\'s JS back with its own testID', () => {
    expect(nav.match(/name="TwinIncome"/g)).toHaveLength(1);
    expect(nav).toContain("<TwinStack.Screen name=\"TwinIncome\" component={TwinIncomeScreen} options={{ title: t({ en: 'Income', zh: '收入与回执' }) }} />");
    expect(nav).toContain("screenOptions={jsBackStackOptions(c, t, 'TwinHome')}");
    expect(jsBackTestId('TwinIncome')).toBe('twin-income-back');
    expect(jsBackHeader('ios', true)).toBe('js');
  });

  it('JsHeaderBack pops in JS, and opens the fallback when there is nothing to go back to', () => {
    expect(back).toContain('if (navigation.canGoBack()) navigation.goBack();');
    expect(back).toContain('else navigation.navigate(fallback);');
    expect(back).toContain('accessibilityLabel={label}');
    expect(back).toContain('testID={testID}');
  });
});
