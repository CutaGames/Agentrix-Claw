/**
 * C-32 M-23: in 问朋友, tapping 「比如：老王」 brought the keyboard up over the field and 「添加」, and the page, one screen
 * long, could not scroll them up. Android draws edge to edge, so the window does not shrink. The plan, ask and find forms
 * and 问遍身边人 → 设置 now end where the keyboard starts and scroll the field being typed in into view, the way the chat
 * page and 大家的分身 already do (hooks/useKeyboardRoom); iOS insets the scroll view itself.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { keyboardRevealScroll, keyboardRoom } from '../keyboardRoom';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const screen = (name: string) => read(`src/screens/four-zone/${name}.tsx`);

const FORMS = [
  { name: 'TwinAskStartScreen', testID: 'twin-ask-start-screen' },
  { name: 'TwinHuddleStartScreen', testID: 'twin-huddle-start-screen' },
  { name: 'TwinHuddleSeriesStartScreen', testID: 'twin-huddle-series-start-screen' },
  { name: 'TwinFindStartScreen', testID: 'twin-find-start-screen' },
  { name: 'TwinAskSettingsScreen', testID: 'twin-ask-settings-screen' },
];

describe('M-23: the forms keep the field being typed in above the keyboard', () => {
  it('the frame ends the page where the keyboard starts and scrolls the field into view, as the chat page does', () => {
    const frame = screen('TwinFormFrame');
    expect(frame).toContain('const keyboard = useKeyboardRoom(list, TWIN_FORM_ROOM_UNDER_FIELD);');
    expect(frame).toContain('ref={keyboard.shell}');
    expect(frame).toContain('keyboard.room > 0 ? { paddingBottom: keyboard.room } : null');
    expect(frame).toContain('onLayout={keyboard.measure}');
    expect(frame).toContain('onFocus={keyboard.onFieldFocus}');
    expect(frame).toContain('collapsable={false}');
    expect(frame).toContain('ref={list}');
    expect(frame).toContain('keyboardShouldPersistTaps="handled"');
    expect(frame).toContain('automaticallyAdjustKeyboardInsets');
    expect(frame).toContain('onScroll={keyboard.onScroll}');
    expect(frame).toContain('export const TWIN_FORM_ROOM_UNDER_FIELD = 56;');
  });

  it.each(FORMS)('$name is framed by it, with the same test id', ({ name, testID }) => {
    const source = screen(name);
    expect(source).toMatch(new RegExp(`<TwinFormFrame style=\\{styles\\.screen\\} contentContainerStyle=\\{styles\\.content\\} testID="${testID}"( listRef=\\{\\w+\\})?>`));
    expect(source).toContain('    </TwinFormFrame>\n  );\n}');
    expect(source).not.toContain(`testID="${testID}" keyboardShouldPersistTaps`);
  });

  it('with the emulator keyboard, 「比如：老王」 near the bottom of the screen scrolls up with the row under it', () => {
    // The emulator, 11-21 (keyboardRoom.test.ts): the page runs from 107.8 to 914.3 dp and the keys start at 577.9 dp.
    expect(keyboardRoom({ top: 107.8, height: 806.5 }, 577.9)).toBe(336);
    expect(keyboardRevealScroll({ fieldTop: 700, fieldHeight: 44, underField: 56, pageTop: 107.8, keyboardTop: 577.9, offset: 0 })).toBe(222);
    // A field already above the keyboard with room for the row under it stays where it is.
    expect(keyboardRevealScroll({ fieldTop: 300, fieldHeight: 44, underField: 56, pageTop: 107.8, keyboardTop: 577.9, offset: 0 })).toBeNull();
  });
});
