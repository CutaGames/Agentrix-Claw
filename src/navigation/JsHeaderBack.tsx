/**
 * A header back button that pops in JS (C-96 #1, like 权限与急停 FIX-5 and 带入与备份 C-94 #4 ①). On iOS the native back
 * arrow left some pages standing while a JS pop (tapping the tab) went back; why, could not be found on the JS side.
 * With nothing to go back to it opens `fallback`. A page opened from 需要你 or 通知 still goes back there: goBack is a
 * GO_BACK, which TwinPageBack handles like the native arrow.
 *
 * C-103 #3: `jsBackScreenOptions` puts it on every pushed page of a stack, on iOS only (jsBack.ts decides).
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { jsBackHeader, jsBackTestId } from './jsBack';

type BackNavigation = { canGoBack: () => boolean; goBack: () => void; navigate: (name: string) => void };

export function JsHeaderBack({
  navigation,
  fallback,
  testID,
  label,
  color,
}: {
  navigation: BackNavigation;
  fallback: string;
  testID: string;
  label: string;
  color: string;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      onPress={() => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate(fallback);
      }}
    >
      <Text style={{ color, fontSize: 28, lineHeight: 30, fontWeight: '400' }}>‹</Text>
    </TouchableOpacity>
  );
}

/**
 * The header options a stack's `screenOptions` adds for one page: nothing off iOS; on iOS the native back hidden and the
 * JS 「‹」 drawn on every page but the stack's home (`fallback`) with nothing under it (jsBack.ts).
 */
export function jsBackScreenOptions(
  os: string,
  navigation: BackNavigation,
  routeName: string,
  { fallback, label, color }: { fallback: string; label: string; color: string },
) {
  if (jsBackHeader(os, true) === 'native') return {};
  return {
    headerBackVisible: false,
    headerLeft: ({ canGoBack }: { canGoBack?: boolean }) =>
      jsBackHeader(os, canGoBack, routeName === fallback) === 'js' ? (
        <JsHeaderBack navigation={navigation} fallback={fallback} testID={jsBackTestId(routeName)} label={label} color={color} />
      ) : null,
  };
}
