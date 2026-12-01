/**
 * The scrolling page of the plan, ask and find forms and of 问遍身边人 → 设置 (M-23, C-32). Android draws edge to edge, so
 * the window does not shrink when the keyboard opens: 「比如：老王」 and 「添加」 sat behind the keys and the page could
 * not scroll them up. The page now ends where the keyboard starts and the field being typed in, with the row under it,
 * scrolls into view (hooks/useKeyboardRoom); iOS insets the scroll view itself.
 */
import React, { useRef } from 'react';
import { RefreshControl, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useKeyboardRoom } from '../../hooks/useKeyboardRoom';

/** Room kept under the field being typed in: one row of chips or a hint line under it. */
export const TWIN_FORM_ROOM_UNDER_FIELD = 56;

export function TwinFormFrame(props: {
  style: StyleProp<ViewStyle>;
  contentContainerStyle: StyleProp<ViewStyle>;
  testID: string;
  /** For a page that scrolls itself to one of its parts. */
  listRef?: React.MutableRefObject<ScrollView | null>;
  /** A5: for a page that is also pulled to read again (信得过的同行). */
  refreshControl?: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
  children: React.ReactNode;
}) {
  const own = useRef<ScrollView | null>(null);
  const list = props.listRef ?? own;
  const keyboard = useKeyboardRoom(list, TWIN_FORM_ROOM_UNDER_FIELD);
  return (
    <View
      ref={keyboard.shell}
      style={[props.style, keyboard.room > 0 ? { paddingBottom: keyboard.room } : null]}
      onLayout={keyboard.measure}
      onFocus={keyboard.onFieldFocus}
      collapsable={false}
    >
      <ScrollView
        ref={list}
        style={props.style}
        contentContainerStyle={props.contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={props.refreshControl}
        onScroll={keyboard.onScroll}
        scrollEventThrottle={32}
        testID={props.testID}
      >
        {props.children}
      </ScrollView>
    </View>
  );
}
