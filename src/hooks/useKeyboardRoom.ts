import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Keyboard, Platform, TextInput, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, type View } from 'react-native';
import { keyboardRevealScroll, keyboardRoom } from '../services/keyboardRoom';

/** Android takes about a quarter of a second to scroll the focused field into view; the row under it is looked for after that. */
const REVEAL_AFTER_MS = 320;

/**
 * Android draws edge to edge, so the window no longer shrinks when the keyboard opens: the field being typed in and the
 * button under it sat behind the keys (seen in the emulator, 11-21). The page ends where the keyboard starts instead,
 * and measures its own place for that: KeyboardAvoidingView needs the stack header's height, and react-native-screens
 * 4.16 reports it in pixels on Android (283 for a 108 dp header), which left a third of the screen empty above the
 * keys. iOS insets the scroll view itself (automaticallyAdjustKeyboardInsets).
 *
 * A page uses it like this: the view around its ScrollView takes ref={shell}, onLayout={measure},
 * onFocus={onFieldFocus}, collapsable={false} and paddingBottom: room while room > 0; the ScrollView takes
 * onScroll={onScroll}, a scrollEventThrottle, keyboardShouldPersistTaps="handled" and automaticallyAdjustKeyboardInsets.
 * underField is how many dp under the focused field must show as well (the button that saves it). A page whose field
 * sits at its own bottom (the chat input bar) passes null for the list: nothing under the field needs scrolling to.
 */
export function useKeyboardRoom(list: RefObject<ScrollView | null> | null, underField = 0) {
  const shell = useRef<View | null>(null);
  const keyboardTop = useRef<number | null>(null);
  const pageTop = useRef(0);
  const offset = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [room, setRoom] = useState(0);

  // Measured again when the page itself changes size under an open keyboard (the tab bar leaving, a turned phone).
  const measure = useCallback(() => {
    if (keyboardTop.current === null) return;
    shell.current?.measure((_x, _y, _width, height, _pageX, pageY) => {
      const top = keyboardTop.current;
      if (top === null) return;
      pageTop.current = pageY;
      setRoom(keyboardRoom({ top: pageY, height }, top));
    });
  }, []);

  // C-86 #11 (iOS): the chat page (no list passed) measures itself on iOS too. KeyboardAvoidingView there took a fixed
  // 88 pt for what is above the page, but 伙伴 has no header and the budget bar sits under it, so the input bar stood about
  // 70 pt above the keys. iOS tells the keyboard's place before it moves (Will…), Android after (Did…).
  const watches = Platform.OS === 'android' || (Platform.OS === 'ios' && list === null);
  const ios = Platform.OS === 'ios';
  useEffect(() => {
    if (!watches) return undefined;
    const opened = (metrics: { screenY: number } | undefined) => {
      if (!metrics) return;
      keyboardTop.current = metrics.screenY;
      measure();
    };
    if (Keyboard.isVisible()) opened(Keyboard.metrics());
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => opened(event.endCoordinates));
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardTop.current = null;
      setRoom(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [measure, watches, ios]);

  // Android brings the field itself into view; the button that saves it is the row under it.
  const reveal = useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput();
    const top = keyboardTop.current;
    if (!list || !field || top === null) return;
    field.measure((_x, _y, _width, height, _pageX, pageY) => {
      const to = keyboardRevealScroll({ fieldTop: pageY, fieldHeight: height, underField, pageTop: pageTop.current, keyboardTop: top, offset: offset.current });
      if (to !== null) list.current?.scrollTo({ y: to, animated: true });
    });
  }, [list, underField]);
  const revealSoon = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(reveal, REVEAL_AFTER_MS);
  }, [reveal]);
  useEffect(() => {
    if (room > 0) revealSoon();
  }, [room, revealSoon]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // Moving to another field with the keyboard already open opens nothing, so the page is told by the field's focus.
  const onFieldFocus = useCallback(() => {
    if (keyboardTop.current !== null) revealSoon();
  }, [revealSoon]);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);

  return { shell, room, measure, onFieldFocus, onScroll };
}
