/**
 * E362 B3: once the card is public, 「分享我的 Plopi」 is the first thing on the 分身 page, and the moment the card goes
 * public on the card page it asks the owner to send it to a first friend. Both open the share page (TwinShareScreen,
 * B1), which reads the public card again before it draws anything. Read as source: mobile jest renders no React Native.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { TWIN_SHARE_WORDS } from '../twinPoster';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
const publish = read('src/screens/four-zone/TwinEveryonePublishScreen.tsx');

describe('「分享我的 Plopi」 at the top of the 分身 page', () => {
  const hasTwin = home.slice(home.indexOf('if (hasTwin) {'), home.indexOf('// Still finding out whether a twin exists'));
  const everyone = home.slice(home.indexOf("if (everyoneHome && everyoneHome.status !== 'unavailable') {"), home.indexOf('// No twin yet (T7 r1'));

  it('says 分享我的 Plopi', () => {
    expect(TWIN_SHARE_WORDS.title).toEqual({ zh: '分享我的 Plopi', en: 'Share my Plopi' });
  });

  it('with a twin: right under the title, before anything else, only while a visitor can open the card', () => {
    const top = hasTwin.indexOf('testID="twin-home-share"');
    expect(top).toBeGreaterThan(hasTwin.indexOf('testID="twin-home-visibility"'));
    expect(top).toBeLessThan(hasTwin.indexOf('testID="twin-home-just-made"'));
    expect(top).toBeLessThan(hasTwin.indexOf('{socialCards}'));
    const button = hasTwin.slice(hasTwin.lastIndexOf('{shareUrl ? (', top), top + 200);
    expect(button).toContain('onPress={share}');
    expect(button).toContain('{t(TWIN_SHARE_WORDS.title)}');
    // shareUrl is set only by canShareTwinCard on the public card read (twinCard.test.ts pins that line).
    expect(home).toContain('const shareUrl = canShareTwinCard(card, agentAccountId) ? twinCardShareUrl(agentAccountId, { shareRoute }) : null;');
    expect(home.split('testID="twin-home-share"')).toHaveLength(2);
  });

  it('moved, not copied: the card block keeps its QR code and 出示我的二维码 and has no share button any more', () => {
    const block = hasTwin.slice(hasTwin.indexOf('testID="twin-card-preview"'), hasTwin.indexOf('{entryRows}'));
    expect(block).toContain('testID="twin-card-qr"');
    expect(block).toContain('testID="twin-card-show-qr"');
    expect(block).not.toMatch(/onPress=\{share\}|testID="twin-card-share"|分享分身名片/);
    expect(home).not.toContain('twin-card-share');
  });

  it('a one-tap twin shown without a current Agent: the same entry at the top, only once its card is published', () => {
    const top = everyone.indexOf('testID="twin-everyone-share"');
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(everyone.indexOf('testID="twin-everyone-start-card"'));
    const button = everyone.slice(everyone.lastIndexOf("{everyoneTwin && everyoneTwin.publicCard.state === 'published' ? (", top), top + 100);
    expect(button).toContain(
      "onPress={() => navigation.navigate('TwinShare', { agentAccountId: everyoneTwin.agentAccountId, shareRoute: everyoneTwin.publicCard.shareRoute })}",
    );
    expect(button).toContain('{t(TWIN_SHARE_WORDS.title)}');
  });
});

describe('「发给第一个朋友」 the moment the card goes public on the card page', () => {
  it('the page remembers the publish it just did, and the published card opens with the prompt on top', () => {
    expect(publish).toContain('const [justPublished, setJustPublished] = useState(false);');
    expect(publish).toContain('<PublishedCard page={page} twin={twin} firstFriend={justPublished} onFirstFriend={() => setJustPublished(false)} />');
    expect(publish).toContain('<PrivateCard page={page} twin={twin} step={step} onPublished={() => setJustPublished(true)} />');
    expect(publish).toContain('<PublishForm page={page} twin={twin} onPublished={onPublished} />');
    const done = publish.slice(publish.indexOf("case 'done':"), publish.indexOf("case 'changed':"));
    expect(done).toContain('onPublished();');
    expect(done).toContain("zh: '名片公开了。发给第一个朋友，请对方先问问你的 Plopi。'");
    expect(done.indexOf('onPublished();')).toBeGreaterThan(done.indexOf('refreshTwinViews(page);'));
  });

  it('only on a published card with a link; one tap opens the share page and the prompt goes away', () => {
    const card = publish.slice(publish.indexOf('function PublishedCard('), publish.indexOf('function PrivateCard('));
    const prompt = card.slice(card.indexOf('{firstFriend && link ? ('), card.indexOf('<Text style={styles.body}>'));
    expect(prompt).toContain('testID="twin-everyone-card-first-friend"');
    expect(prompt).toContain("t({ zh: '发给第一个朋友', en: 'Send it to your first friend' })");
    expect(prompt).toMatch(/onPress=\{\(\) => \{\s*onFirstFriend\(\);\s*openShare\(\);\s*\}\}/);
    expect(card).toContain("const openShare = () => navigation.navigate('TwinShare', { agentAccountId: twin.agentAccountId, shareRoute: card.shareRoute });");
    // A card that is not public is the other branch: no prompt there.
    const privateCard = publish.slice(publish.indexOf('function PrivateCard('), publish.indexOf('function PublishForm('));
    expect(privateCard).not.toMatch(/firstFriend|发给第一个朋友/);
    expect(publish).toMatch(/\{step === 'published' \? \(\s*<PublishedCard /);
  });

  it('no reward or money talk in the prompt', () => {
    const card = publish.slice(publish.indexOf('function PublishedCard('), publish.indexOf('function PrivateCard('));
    expect(card).not.toMatch(/邀请有奖|奖励|返现|返钱|佣金|红包/);
  });
});
