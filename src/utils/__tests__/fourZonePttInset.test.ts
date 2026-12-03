/**
 * C-18 N-11: only the three four-zone homes and the one-tap twin pages left room for the floating mic under their last
 * row; on the other pages the mic covered it (e17: the end of the last line on 公开状态). Every four-zone page that
 * scrolls now adds GLOBAL_PTT_SCROLL_INSET to its bottom padding, which is 0 in a build without the mic.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { GLOBAL_PTT_SCROLL_INSET, globalPttScrollInset } from '../../services/pushToTalk';

const DIR = path.resolve(__dirname, '..', '..', 'screens', 'four-zone');
const scrolling = fs
  .readdirSync(DIR)
  .filter((name) => name.endsWith('.tsx'))
  .map((name) => ({ name, source: fs.readFileSync(path.join(DIR, name), 'utf8') }))
  // The one-tap twin pages scroll inside TwinEveryoneFrame, which has the room itself. TwinFormFrame scrolls with the
  // content style its form passes in, so the forms are checked instead.
  .filter((page) => page.name !== 'TwinFormFrame.tsx')
  .filter((page) => /<(ScrollView|FlatList|SectionList|TwinFormFrame)\b/.test(page.source) && !page.source.includes('<TwinEveryoneFrame'));

describe('four-zone pages leave room for the floating mic', () => {
  it('every page that scrolls adds the inset to its bottom padding', () => {
    expect(scrolling.length).toBeGreaterThan(30);
    const missing = scrolling.filter((page) => !/paddingBottom: \d+ \+ GLOBAL_PTT_SCROLL_INSET/.test(page.source)).map((page) => page.name);
    expect(missing).toEqual([]);
  });

  it('no content style keeps a fixed bottom alone', () => {
    const fixed = scrolling.filter((page) => /^\s+content: \{[^}\n]*paddingBottom: \d+(,|\s*\})/m.test(page.source)).map((page) => page.name);
    expect(fixed).toEqual([]);
  });

  it("is the mic's room only where the mic is on", () => {
    expect(globalPttScrollInset(true)).toBe(88);
    expect(globalPttScrollInset(false)).toBe(0);
  });
  it('release-1203 gaps #2: only the three tab homes keep the room; a page opened from them has the mic hidden and no blank', () => {
    expect(GLOBAL_PTT_SCROLL_INSET).toBe(0);
    const homes = ['MattersHomeScreen.tsx', 'TwinHomeScreen.tsx', 'MyHomeScreen.tsx'];
    const withHomeRoom = fs
      .readdirSync(DIR)
      .filter((name) => name.endsWith('.tsx') && fs.readFileSync(path.join(DIR, name), 'utf8').includes('GLOBAL_PTT_HOME_SCROLL_INSET'))
      .sort();
    expect(withHomeRoom).toEqual([...homes].sort());
    for (const name of homes) {
      expect(fs.readFileSync(path.join(DIR, name), 'utf8')).toContain("import { GLOBAL_PTT_HOME_SCROLL_INSET as GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';");
    }
  });
});
