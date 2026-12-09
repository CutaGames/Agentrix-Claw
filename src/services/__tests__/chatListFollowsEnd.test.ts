/**
 * M-12 (C-25, 11-22): with more than a screen of messages, closing the keyboard left the latest reply under the input bar.
 * On keyboardDidHide the chat page drops its keyboard padding at once (hooks/useKeyboardRoom) while the tab bar is still
 * out of the layout, so the list grows to the bottom of the screen and Android keeps its end in view; bottom-tabs puts the
 * tab bar back into the layout only after its 250 ms slide-in, and the list, now shorter by the tab bar, keeps its offset.
 * The chat list now goes back to its end whenever its own height changes while the latest message was in view.
 * Read from the source.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const chat = read('src/screens/agent/AgentChatScreen.tsx');
// O-33: the list is chat/ChatMessageList.tsx; the screen keeps the refs and scrollToBottom and hands them on.
const listFile = read('src/screens/agent/chat/ChatMessageList.tsx');
const list = listFile.slice(listFile.indexOf('<FlatList\n      ref={flatListRef}'), listFile.indexOf('ListHeaderComponent='));

describe('M-12: the chat list keeps the latest message in view when the list itself changes height', () => {
  it('the message list goes back to its end each time its height really changes', () => {
    expect(list.length).toBeGreaterThan(0);
    expect(chat).toContain('  const listHeightRef = useRef(0);\n');
    expect(chat).toContain('<ChatMessageList');
    expect(chat).toContain('listHeightRef={listHeightRef}');
    expect(chat).toContain('scrollToBottom={scrollToBottom}');
    expect(list).toMatch(
      /onLayout=\{\(event\) => \{\n\s+const \{ height \} = event\.nativeEvent\.layout;\n\s+if \(height === listHeightRef\.current\) return;\n\s+listHeightRef\.current = height;\n\s+scrollToBottom\(false, false\);\n\s+\}\}/,
    );
    expect(list).toContain('onContentSizeChange={() => scrollToBottom(false, false)}');
  });

  it('only while the latest message was in view: a reader who scrolled up to older messages stays where they are', () => {
    expect(chat).toMatch(
      /const scrollToBottom = useCallback\(\(force = false, animated = false\) => \{\n\s+if \(!force && !isNearBottomRef\.current\) return;\n\s+setTimeout\(\(\) => flatListRef\.current\?\.scrollToEnd\(\{ animated \}\), 50\);/,
    );
    expect(list).toContain('const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);');
    expect(list).toContain('isNearBottomRef.current = distanceFromBottom < 120;');
  });
});
