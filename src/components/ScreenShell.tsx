/**
 * ScreenShell — keeps a page that has no navigation header out from under the status bar (mobile audit M-01).
 * The page itself is not changed: a navigator puts the shell around it with the `layout` option, e.g.
 * `<Stack.Screen name="TwinHome" component={TwinHomeScreen} options={{ headerShown: false }} layout={tabPageLayout} />`.
 * The strip it adds has the page background, so nothing shows through behind the status bar.
 */
import React from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../theme/useTheme';
import { screenShellPadding, type ScreenShellKind } from '../utils/screenShellPadding';

export function ScreenShell({ kind, children }: { kind: ScreenShellKind; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  return <View style={[{ flex: 1, backgroundColor: c.bgPrimary }, screenShellPadding(kind, Platform.OS, insets)]}>{children}</View>;
}

/** The first page of a tab (the tab bar is below it). */
export const tabPageLayout = ({ children }: { children: React.ReactElement }) => <ScreenShell kind="tab">{children}</ScreenShell>;

/** A page opened with `presentation: 'modal'`. */
export const sheetPageLayout = ({ children }: { children: React.ReactElement }) => <ScreenShell kind="sheet">{children}</ScreenShell>;
