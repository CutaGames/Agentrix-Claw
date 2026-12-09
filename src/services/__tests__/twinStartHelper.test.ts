/**
 * C-15 F-11: the 做一个你的分身 card said adding to the twin and publishing its card happen on the web. Adding to it
 * happens on the phone in every build, and publishing too where the phone key is on (TWIN_EVERYONE_PUBLISH_ON_PHONE).
 * The 公开还在网页上完成 lines under a twin that is not a one-tap twin stay: that twin is still published on the web.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the 做一个你的分身 card', () => {
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');

  it('says the twin grows on the phone, and where its card is published in this build', () => {
    expect(home).toContain("import { TWIN_EVERYONE_PUBLISH_ON_PHONE } from './TwinEveryonePublishScreen';");
    expect(home).toContain(
      "? t({ en: 'Once it is made, you add to it and publish its card right here.', zh: '做好以后，补充内容和公开名片都在这里。' })",
    );
    expect(home).toContain(
      ": t({ en: 'Once it is made, you add to it here; publishing its card happens on the web.', zh: '做好以后在这里补充内容；公开名片在网页上完成。' })",
    );
    expect(home).not.toContain('补充内容和公开名片在网页上完成。');
  });

  it('keeps the web line for a twin that is not a one-tap twin', () => {
    expect(home).toContain('公开还在网页上完成。');
  });

  it('goes by the same build switch as the publish page', () => {
    const publish = read('src/screens/four-zone/TwinEveryonePublishScreen.tsx');
    // O-16 (1.5.4): the form is on the phone in every four-zone build; the phone key only decides how step 4 is confirmed.
    expect(publish).toContain('export const TWIN_EVERYONE_PUBLISH_ON_PHONE = MOBILE_M0_ENABLED;');
  });
});
