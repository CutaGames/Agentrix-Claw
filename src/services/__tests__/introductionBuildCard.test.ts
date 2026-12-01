/**
 * A5-23 (L9 P1-7): right after I accept a referral in the App, as on the web (IntroductionBuildCardPrompt after
 * CustomerFirstIntroductions' and IntroductionsSection's accept), the server may offer "make a card of your own" with a
 * first sample question by the category of the need. The server decides; anything but an offer draws nothing.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import { INTRODUCTION_SEED_QUESTIONS } from '../../../frontend/lib/introductions/build-card-seed';
import { createMobileIntroductionsClient } from '../introductions';
import { BUILD_CARD_SEED_QUESTIONS, BUILD_CARD_WORDS, buildCardQuestionWords } from '../introductionWords';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const ID = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';

function clientAnswering(status: number, body: unknown) {
  const requests: HttpRequestV1[] = [];
  const transport = { request: async (request: HttpRequestV1): Promise<HttpResponseV1> => (requests.push(request), { status, headers: {}, body }) };
  const api = createMobileIntroductionsClient({ transport, baseUrl: 'https://api.example/api', webOrigin: 'https://www.example/', token: () => 'tok' });
  return { api, requests };
}

describe('the offer after accepting', () => {
  it('asks GET /introductions/:id/build-card and opens the web card flow with the seed category only', async () => {
    const { api, requests } = clientAnswering(200, { schemaVersion: 1, available: true, seedCategory: 'education' });
    await expect(api.buildCardOffer(ID)).resolves.toEqual({ url: 'https://www.example/twin?introSeed=education', seedCategory: 'education' });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: 'GET', path: `https://api.example/api/introductions/${ID}/build-card` });
    expect(requests[0].headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(requests[0].body).toBeUndefined();
  });

  it('an offer without a category opens the flow without a seed', async () => {
    const { api } = clientAnswering(200, { schemaVersion: 1, available: true, seedCategory: null });
    await expect(api.buildCardOffer(ID)).resolves.toEqual({ url: 'https://www.example/twin', seedCategory: null });
  });

  it('no offer, the switch off (404), a refusal, an answer it cannot read or a bad id: nothing, and never an error', async () => {
    const cases: Array<[number, unknown]> = [
      [200, { schemaVersion: 1, available: false, seedCategory: null }],
      [404, { code: 'NOT_FOUND' }],
      [403, null],
      [500, null],
      [200, { available: true, seedCategory: 'not-a-category' }],
      [200, { available: true, seedCategory: null, who: 'the introducer' }],
      [200, 'nope'],
    ];
    for (const [status, body] of cases) {
      await expect(clientAnswering(status, body).api.buildCardOffer(ID)).resolves.toBeNull();
    }
    const bad = clientAnswering(200, { schemaVersion: 1, available: true, seedCategory: 'education' });
    await expect(bad.api.buildCardOffer('../x')).resolves.toBeNull();
    expect(bad.requests).toHaveLength(0);
  });
});

describe('the words are the web\'s', () => {
  it('the first sample question per category is the web\'s table', () => {
    expect(BUILD_CARD_SEED_QUESTIONS).toEqual(INTRODUCTION_SEED_QUESTIONS);
    expect(buildCardQuestionWords('education')).toEqual({ zh: '第一个示例问题已经替你备好：“你教哪些科目和年级？”', en: 'A first sample question is ready: “Which subjects and levels do you teach?”' });
    expect(buildCardQuestionWords(null)).toEqual(buildCardQuestionWords('other'));
  });

  it('every line of the card is in the web\'s prompt', () => {
    const web = read('frontend/components/introductions/IntroductionBuildCardPrompt.tsx');
    for (const words of Object.values(BUILD_CARD_WORDS)) expect(web).toContain(`t({ zh: '${words.zh}', en: '${words.en}' })`);
    expect(web).toContain('t({ zh: `第一个示例问题已经替你备好：“${question.zh}”`, en: `A first sample question is ready: “${question.en}”` })');
  });
});

describe('the referrals page', () => {
  const screen = read('src/screens/four-zone/TwinReferralsScreen.tsx');

  it('asks after either accept, and only after it went through', () => {
    expect(screen).toContain("if (decision === 'accept') await offerAfterAccept(item.id);");
    expect(screen).toContain("await mobileIntroductionsClient().decide(item.id, 'accept', preset);\n                              await offerAfterAccept(item.id);");
    expect(screen.match(/offerAfterAccept\(item\.id\)/g)).toHaveLength(2);
  });

  it('C-111 #3 ①: the card is drawn in the row just accepted (both kinds), not at the foot of the page', () => {
    expect(screen).not.toContain('Object.entries(buildCards)');
    expect(screen).toContain('{!introducer && buildCards[item.id] ? <BuildCardOffer id={item.id} offer={buildCards[item.id]} styles={styles} t={t} /> : null}');
    expect(screen).toContain('{buildCards[item.id] ? <BuildCardOffer id={item.id} offer={buildCards[item.id]} styles={styles} t={t} /> : null}');
    // the customer-first one sits after the contact button of that row, the older one after its confirm button
    const cf = screen.indexOf('{!introducer && buildCards[item.id]');
    expect(cf).toBeGreaterThan(screen.indexOf('testID={`referral-cf-contact-${item.id}`}'));
    expect(cf).toBeLessThan(screen.indexOf('testID={`referral-older-${item.id}`}'));
    expect(screen.lastIndexOf('{buildCards[item.id] ? <BuildCardOffer')).toBeGreaterThan(screen.indexOf('testID={`referral-older-confirm-${item.id}`}'));
  });

  it('draws the card with the web\'s lines and a button to the web, and nothing about who referred me', () => {
    const start = screen.indexOf('function BuildCardOffer(');
    const card = screen.slice(start, screen.indexOf('\n}\n', start));
    expect(start).toBeGreaterThan(0);
    expect(card).toContain('testID={`referral-build-card-${id}`}');
    expect(card).toContain('{t(BUILD_CARD_WORDS.title)}');
    expect(card).toContain('{t(buildCardQuestionWords(offer.seedCategory))}');
    expect(card).toContain('onPress={() => void Linking.openURL(offer.url).catch(() => undefined)}');
    expect(card).toContain('{t(BUILD_CARD_WORDS.noRush)}');
    expect(card).not.toMatch(/item\.|introducer|counterpart|needCard/);
  });
});
