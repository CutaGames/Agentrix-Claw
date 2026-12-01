/**
 * Mobile audit M-01: pages without a navigation header started under the status bar on Android (the app draws edge
 * to edge). The pages listed here now get the status-bar height as padding, through `ScreenShell` or by themselves.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { screenShellPadding } from '../screenShellPadding';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

describe('screenShellPadding', () => {
  const insets = { top: 38, bottom: 24 };

  it('a tab\'s first page stays below the status bar; the tab bar is below it, so no bottom padding', () => {
    expect(screenShellPadding('tab', 'android', insets)).toEqual({ paddingTop: 38, paddingBottom: 0 });
    expect(screenShellPadding('tab', 'ios', insets)).toEqual({ paddingTop: 38, paddingBottom: 0 });
  });

  it('a page that covers the whole display pads top and bottom', () => {
    expect(screenShellPadding('full', 'android', insets)).toEqual({ paddingTop: 38, paddingBottom: 24 });
    expect(screenShellPadding('full', 'ios', insets)).toEqual({ paddingTop: 38, paddingBottom: 24 });
  });

  it('a "modal" page covers the whole display on Android, and is a sheet that starts below the status bar on iOS', () => {
    expect(screenShellPadding('sheet', 'android', insets)).toEqual({ paddingTop: 38, paddingBottom: 24 });
    expect(screenShellPadding('sheet', 'ios', insets)).toEqual({ paddingTop: 0, paddingBottom: 24 });
  });

  it('missing or odd insets count as zero', () => {
    for (const odd of [null, undefined, {}, { top: null, bottom: undefined }, { top: -5, bottom: Number.NaN }, { top: Infinity, bottom: -0 }]) {
      expect(screenShellPadding('full', 'android', odd as never)).toEqual({ paddingTop: 0, paddingBottom: 0 });
    }
  });
});

describe('the pages without a header are wrapped (source)', () => {
  it('需要你 and 分身: the first page of each tab', () => {
    const tabs = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(tabs).toMatch(/name="MattersHome" component=\{MattersHomeScreen\} options=\{\{ headerShown: false \}\} layout=\{tabPageLayout\}/);
    expect(tabs).toMatch(/name="TwinHome" component=\{TwinHomeScreen\} options=\{\{ headerShown: false \}\} layout=\{tabPageLayout\}/);
  });

  it('我的: the first page of the tab', () => {
    const me = read('src/navigation/MeStackNavigator.tsx');
    expect(me).toMatch(/name="MyHome" component=\{MyHomeScreen\} options=\{\{ headerShown: false \}\} layout=\{tabPageLayout\}/);
  });

  it('通知: the page behind the bell', () => {
    const root = read('src/navigation/RootNavigator.tsx');
    expect(root).toMatch(/name="Inbox"\s+component=\{InboxScreen\}[\s\S]{0,260}layout=\{sheetPageLayout\}/);
  });

  it('the full-screen QR page pads itself (it keeps its own dark background)', () => {
    const qr = read('src/screens/four-zone/TwinQrScreen.tsx');
    expect(qr).toContain("screenShellPadding('full', Platform.OS, useSafeAreaInsets())");
    expect(qr).toContain('paddingTop: SCREEN_TOP_PADDING + edges.paddingTop');
  });

  it('the shell reads the insets and paints the page background', () => {
    const shell = read('src/components/ScreenShell.tsx');
    expect(shell).toContain('useSafeAreaInsets()');
    expect(shell).toContain('screenShellPadding(kind, Platform.OS, insets)');
    expect(shell).toContain('backgroundColor: c.bgPrimary');
  });
});
