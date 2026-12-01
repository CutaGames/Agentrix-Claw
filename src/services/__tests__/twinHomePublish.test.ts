/**
 * M-16: while the card is not public, its block on the twin home has a button to publish it, and the tag next to the
 * title opens that page too; the line quotes what visitors see with 「」. Right after the one tap, with nothing told to the
 * twin yet, the page first says it is made and offers to add to it (C-29 item 7).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { twinEveryoneNothingAdded } from '../twinEveryoneEdit';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const home = read('src/screens/four-zone/TwinHomeScreen.tsx');

describe('the twin home leads to publishing (M-16)', () => {
  it('puts a publish button in the card block while the card is not public', () => {
    expect(home).toContain("{card.state !== 'available' && card.state !== 'paused' ? (");
    expect(home).toContain('onPress={openPublish} accessibilityRole="button" testID="twin-card-publish"');
    expect(home).toContain('const openPublish = everyoneTwin ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.publish) : openWeb;');
    expect(home).toContain("const publishLabel = everyoneTwin ? everyoneCardLabel : t({ en: 'Publish on the web', zh: '到网页上公开' });");
  });

  it('the tag next to the title opens a page', () => {
    expect(home).toContain("const openVisibility = everyoneTwin ? openPublish : () => navigation.navigate('TwinStatus', { tab: 'status' });");
    expect(home).toContain('onPress={openVisibility}');
    expect(home).toContain('testID="twin-home-visibility"');
  });

  it('quotes what visitors see with 「」', () => {
    expect(home).toContain("'还没公开。访客打开链接会看到「暂不可用」。'");
    expect(home).toContain("'访客打开链接会看到「已暂停」。'");
    expect(home).not.toMatch(/看到"/);
  });

  it('right after the one tap it says the twin is made and offers to add to it, above everything else', () => {
    expect(home).toContain('{everyoneTwin && twinEveryoneNothingAdded(everyoneTwin) ? (');
    expect(home).toContain("zh: '分身做好了，先告诉它几句'");
    // A5: the 转介 row follows the friend rows.
    expect(home.indexOf('testID="twin-home-just-made"')).toBeLessThan(home.indexOf('{socialCards}\n        {referralCards}\n        {everyoneTwin ? ('));
    expect(twinEveryoneNothingAdded({ intro: '  ', answers: [], notes: [] })).toBe(true);
    expect(twinEveryoneNothingAdded({ intro: '做平面设计的', answers: [], notes: [] })).toBe(false);
    expect(twinEveryoneNothingAdded({ intro: '', answers: [{} as never], notes: [] })).toBe(false);
    expect(twinEveryoneNothingAdded({ intro: '', answers: [], notes: [{} as never] })).toBe(false);
  });
});
