/**
 * M-1 (C-23, 11-22): after the keyboard closed, the chat input bar stayed about 200 px above the tab bar. On Android the
 * chat page now ends where the keyboard starts and goes back down when it closes (components/ChatKeyboardShell.tsx with
 * hooks/useKeyboardRoom.ts), read from the source.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { keyboardRoom } from '../keyboardRoom';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const chat = read('src/screens/agent/AgentChatScreen.tsx');
const shell = read('src/components/ChatKeyboardShell.tsx');
const hook = read('src/hooks/useKeyboardRoom.ts');

describe('M-1: the chat input bar follows the keyboard down again', () => {
  it('the chat page is framed by ChatKeyboardShell, with the same test id, and no longer by the "height" mode', () => {
    expect(chat).toContain("import { ChatKeyboardShell } from '../../components/ChatKeyboardShell';");
    expect(chat).toContain('<ChatKeyboardShell testID="agent-chat-screen" style={styles.container}>');
    expect(chat).toContain('</ChatKeyboardShell>');
    // O-33: none of the chat's parts in src/screens/agent/chat/ brings it back either.
    const chatDir = path.join(ROOT, 'src/screens/agent/chat');
    for (const f of fs.readdirSync(chatDir)) expect([f, read(`src/screens/agent/chat/${f}`).includes('KeyboardAvoidingView')]).toEqual([f, false]);
    expect(chat).not.toContain('KeyboardAvoidingView');
  });

  it('on Android the frame measures itself against the keyboard and pads exactly the covered part', () => {
    // C-86 #11: iOS uses the same measured frame (see the last cases).
    const android = shell;
    expect(shell).toContain('const keyboard = useKeyboardRoom(null);');
    expect(android).toContain('ref={keyboard.shell}');
    expect(android).toContain('onLayout={keyboard.measure}');
    expect(android).toContain('collapsable={false}');
    expect(android).toContain('keyboard.room > 0 ? { paddingBottom: keyboard.room } : null');
    expect(android).toContain('accessibilityLabel={testID}');
    expect(android).not.toContain('KeyboardAvoidingView');
    // The tab bar leaves while the keyboard is up, so the page reaches the bottom of the screen: the emulator, 11-21.
    expect(keyboardRoom({ top: 0, height: 914.3 }, 577.9)).toBe(336);
  });

  it('closing the keyboard takes the padding away, whatever the closing event says', () => {
    const from = hook.indexOf("Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide'");
    const closing = hook.slice(from, hook.indexOf('return () => {', from));
    expect(closing).toContain('keyboardTop.current = null;');
    expect(closing).toContain('setRoom(0);');
    // A measure that lands after the keyboard closed changes nothing.
    expect(hook).toContain('if (keyboardTop.current === null) return;');
  });

  // C-86 #11 (iOS): KeyboardAvoidingView with a fixed 88 pt offset left about 70 pt between the input bar and the keys on
  // 伙伴 (no header, the budget bar under the chat). iOS now measures the frame too, from the keyboard's coming place.
  it('iOS measures the chat frame against the keyboard as well, before the keyboard moves', () => {
    expect(shell).not.toContain('KeyboardAvoidingView');
    expect(shell).not.toContain('keyboardVerticalOffset');
    expect(hook).toContain("const watches = Platform.OS === 'android' || (Platform.OS === 'ios' && list === null);");
    expect(hook).toContain("Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow'");
    // On 伙伴 the frame ends above the budget bar; only the part the keys cover is padded.
    expect(keyboardRoom({ top: 62, height: 640 }, 520)).toBe(182);
  });

  // C-89 #7 (iOS): after sending, the keyboard stayed over the tab bar and dragging the messages did not close it.
  it('dragging the messages closes the keyboard', () => {
    // O-33: the message list is chat/ChatMessageList.tsx, which the chat screen renders.
    const list = read('src/screens/agent/chat/ChatMessageList.tsx');
    expect(chat).toContain('<ChatMessageList');
    expect(list).toContain('keyboardDismissMode="on-drag"');
    expect(list).toContain('keyboardShouldPersistTaps="handled"');
  });

  it('a page without a list to scroll can use the shared hook', () => {
    expect(hook).toContain('export function useKeyboardRoom(list: RefObject<ScrollView | null> | null, underField = 0) {');
    expect(hook).toContain('if (!list || !field || top === null) return;');
  });
});
