/**
 * C-94 #4 ① (iOS, G): on 「我的 → 带入与备份」 tapping the back arrow twice left the page standing; tapping the 我的 tab
 * (a JS pop) went back. 「设备」 and 「连接」 went back. Same kind of fault as 权限与急停 (FIX-5). Since C-103 #3 the JS back
 * is the 我的 stack's, on iOS only (iosJsBack.test.ts); this page keeps its testID.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { jsBackHeader, jsBackTestId } from '../jsBack';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const stack = read('src/navigation/MeStackNavigator.tsx');
const screen = read('src/screens/four-zone/MyImportScreen.tsx');

describe('带入与备份 lets back through on iOS', () => {
  it('the MyImport screen is registered once, and takes the stack\'s JS back with its own testID', () => {
    expect(stack.match(/name="MyImport"/g)).toHaveLength(1);
    expect(stack).toContain("<Stack.Screen name=\"MyImport\" component={MyImportScreen} options={{ title: t(myRowTitle('import')) }} />");
    expect(stack).toContain("...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback: initialRouteName ?? 'Profile',");
    expect(jsBackTestId('MyImport')).toBe('my-import-back');
    expect(jsBackHeader('ios', true)).toBe('js');
  });

  it('the page has no pull-to-refresh and does not open itself again', () => {
    expect(screen).not.toContain('RefreshControl');
    expect(screen).not.toMatch(/navigation\.(push|replace)\(/);
    expect(screen.match(/navigation\.navigate\(/g)).toHaveLength(1);
    expect(screen).toContain("navigation.navigate('MemoryManagement', MEMORY_BROUGHT_IN_ENABLED ? { tab: 'brought' } : undefined)");
  });
});
