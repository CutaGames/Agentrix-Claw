/**
 * Where a page ends and how far it scrolls while the keyboard is open (services/keyboardRoom.ts), and the hook that
 * measures it for a page (hooks/useKeyboardRoom.ts), read from its source.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { keyboardRevealScroll, keyboardRoom } from '../keyboardRoom';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const hook = fs.readFileSync(path.join(ROOT, 'src/hooks/useKeyboardRoom.ts'), 'utf8');

describe('typing: the page ends where the keyboard starts', () => {
  it('measures how much of the page the keyboard covers', () => {
    // The emulator, 11-21: the page runs from 107.8 to 914.3 dp and the keys start at 577.9 dp.
    expect(keyboardRoom({ top: 107.8, height: 806.5 }, 577.9)).toBe(336);
    // The keyboard starts under the page, or the window already shrank for it.
    expect(keyboardRoom({ top: 100, height: 400 }, 500)).toBe(0);
    expect(keyboardRoom({ top: 100, height: 400 }, 640)).toBe(0);
    expect(keyboardRoom({ top: Number.NaN, height: 400 }, 300)).toBe(0);
  });

  it('scrolls on until the rows under the field show, without losing the top of the field', () => {
    const UNDER = 124;
    const at = { fieldTop: 420, fieldHeight: 96, underField: UNDER, pageTop: 108, keyboardTop: 578, offset: 300 };
    const hidden = 420 + 96 + UNDER - 578;
    expect(hidden).toBeGreaterThan(0);
    expect(keyboardRevealScroll(at)).toBe(300 + hidden);
    // Already showing: nothing moves.
    expect(keyboardRevealScroll({ ...at, fieldTop: 578 - 96 - UNDER })).toBeNull();
    expect(keyboardRevealScroll({ ...at, fieldTop: 200 })).toBeNull();
    // A tall field near the top moves only as far as its own top allows (12 under the top of the page).
    expect(keyboardRevealScroll({ ...at, fieldTop: 130, fieldHeight: 420 })).toBe(300 + 10);
    expect(keyboardRevealScroll({ ...at, fieldTop: 112, fieldHeight: 460 })).toBeNull();
    // An overscrolled list counts from its start.
    expect(keyboardRevealScroll({ ...at, offset: -3 })).toBe(hidden);
    expect(keyboardRevealScroll({ ...at, fieldTop: Number.NaN })).toBeNull();
  });

  it('brings up only the field itself on a page that keeps nothing under it', () => {
    const at = { fieldHeight: 96, underField: 0, pageTop: 108, keyboardTop: 578, offset: 300 };
    expect(keyboardRevealScroll({ ...at, fieldTop: 500 })).toBe(300 + (500 + 96 - 578));
    expect(keyboardRevealScroll({ ...at, fieldTop: 420 })).toBeNull();
  });

  it('measures from the keyboard itself on Android, with nothing built on the stack header', () => {
    expect(hook).toContain("Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => opened(event.endCoordinates))");
    expect(hook).toContain("Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide'");
    expect(hook).toContain('setRoom(keyboardRoom({ top: pageY, height }, top));');
    expect(hook).toContain('keyboardRevealScroll({ fieldTop: pageY, fieldHeight: height, underField, pageTop: pageTop.current, keyboardTop: top, offset: offset.current })');
    // The stack's header height is in pixels on Android (react-native-screens 4.16), so nothing here is built on it.
    expect(hook).not.toMatch(/useHeaderHeight\(|<KeyboardAvoidingView/);
    // iOS insets a page's list itself (automaticallyAdjustKeyboardInsets); only the chat frame (no list) measures there (C-86 #11).
    expect(hook).toContain("const watches = Platform.OS === 'android' || (Platform.OS === 'ios' && list === null);");
    expect(hook).toContain('if (!watches) return undefined;');
  });
});
