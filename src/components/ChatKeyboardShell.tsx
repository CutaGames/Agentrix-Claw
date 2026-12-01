import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useKeyboardRoom } from '../hooks/useKeyboardRoom';
/**
 * The chat page's outer frame. It ends where the keyboard starts and goes back to the tab bar when the keyboard closes
 * (hooks/useKeyboardRoom), measuring its own place on the screen.
 * - Android: React Native's keyboard-avoiding view in "height" mode took the closing keyboard for one more keyboard
 *   position and kept the page short, so the input bar floated above the tabs (M-1, 11-22).
 * - iOS: the same view in "padding" mode with a fixed 88 pt offset left a strip of about 70 pt between the input bar
 *   and the keys on 伙伴, which has no header and the budget bar under the chat (C-86 #11).
 */
export function ChatKeyboardShell({ testID, style, children }: { testID: string; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const keyboard = useKeyboardRoom(null);
  return (
    <View
      ref={keyboard.shell}
      testID={testID}
      accessibilityLabel={testID}
      style={[style, keyboard.room > 0 ? { paddingBottom: keyboard.room } : null]}
      onLayout={keyboard.measure}
      collapsable={false}
    >
      {children}
    </View>
  );
}
