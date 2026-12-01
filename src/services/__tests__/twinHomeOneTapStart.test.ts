/**
 * C-16 N-4: a one-tap twin that is already made but is not the current Agent's (no chat Agent yet, or another one is
 * current) showed 「打开我的分身」, which opened the web. It now opens 补充 on the phone, with 待复核 and 公开名片 under the
 * card as on the twin's own home; making one here, and choosing which Agent becomes it, are unchanged.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the one-tap start card once the twin is made', () => {
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const branch = home.slice(home.indexOf("if (everyoneHome && everyoneHome.status !== 'unavailable') {"), home.indexOf('// No twin yet (T7 r1'));
  const at = (id: string) => branch.slice(branch.indexOf(`testID="${id}"`) - 450, branch.indexOf(`testID="${id}"`) + 450);

  it('opens 补充 on the phone; choosing an Agent still goes to the web and making one still happens here', () => {
    expect(branch.length).toBeGreaterThan(0);
    expect(branch).toContain('onPress={made ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.edit) : choose ? openEveryoneWeb : () => void createTwin()}');
    expect(branch).not.toContain('made || choose ? openEveryoneWeb');
    expect(branch).toContain("? t({ en: 'Add to your twin', zh: '给分身补充' })");
    expect(home).not.toContain('打开我的分身');
  });

  it('has 待复核 with the open questions and 公开名片 under the card', () => {
    expect(branch).toContain('{made && everyoneTwin ? (');
    const review = at('twin-everyone-start-review');
    expect(review).toContain('onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.review)}');
    expect(review).toContain("{t({ en: 'To review', zh: '待复核' })} {everyoneTwin.pendingQuestions.length}");
    const publish = at('twin-everyone-start-publish');
    expect(publish).toContain('onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.publish)}');
    expect(publish).toContain("everyoneTwin.publicCard.state === 'published'");
    for (const id of ['twin-everyone-start-review', 'twin-everyone-start-publish']) expect(at(id)).not.toContain('openEveryoneWeb');
  });

  it('says both happen here, or that the card is published on the web where the phone key is off', () => {
    expect(branch).toContain("? t({ en: 'You add to it and publish its card right here.', zh: '补充内容和公开名片都在这里。' })");
    expect(branch).toContain(": t({ en: 'You add to it here; publishing its card happens on the web.', zh: '补充内容在这里；公开名片在网页上完成。' })");
  });
});
