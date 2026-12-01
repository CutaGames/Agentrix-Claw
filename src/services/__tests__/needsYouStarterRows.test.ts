/**
 * C-85 #3 ④ (iOS, low; left by the fix lane): in 「先做这几件事」 the last row had more room below it than above. Each
 * line's Text had `minHeight: 32` with `textAlignVertical: 'center'`, which iOS ignores, so the words sat at the top of a
 * 32 pt box. The touchable row now has the height and centres its line; the Text has no height of its own.
 */
import * as fs from 'fs';
import * as path from 'path';

const matters = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/MattersHomeScreen.tsx'), 'utf8');
const start = matters.indexOf('testID="matters-starter"');
const block = matters.slice(start, matters.indexOf('</TouchableOpacity>', start));

describe('需要你 · 先做这几件事 rows', () => {
  it('the row carries the height and centres the line, on iOS as on Android', () => {
    expect(block).toContain('style={styles.starterRow}');
    expect(block).toContain('<Text style={[styles.link, styles.starterText]}>');
    expect(matters).toContain("starterRow: { minHeight: 40, justifyContent: 'center' },");
    expect(matters).toContain('starterText: { minHeight: 0 },');
  });
});
