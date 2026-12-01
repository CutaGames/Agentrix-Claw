/**
 * A5-12: a peer with an account answers a referral sent their way in the App, and reads the client's contact only after
 * accepting (the web's CustomerFirstIntroductions, `POST /introductions/respond`, `GET /introductions/:id/contact`).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import { decodeIntroductionDecisionCommandV1 } from '../../../shared/types/introduction';
import * as webLink from '../../../frontend/lib/introductions/contact-link';
import { createMobileIntroductionsClient } from '../introductions';
import { referralContactHref, referralFirstMessage, referralReceivedCard, referralWaitsForMyAnswer, referralsAnswerWords } from '../introductionWords';
import { buildMattersPending } from '../mattersPending';
import { isReferralApprovalNotice, referralPagesWaiting } from '../referralSteps';
import * as prechat from '../twinPrechat';
import * as webPrechat from '../../../frontend/lib/twin-prechat/labels';

const ROOT = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ID = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';
const ISO = '2026-11-23T10:00:00.000Z';
const NOTICE = 'https://stg.agentrix.top/introductions/status#t=' + 'S'.repeat(43);

function row(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: ID,
    agentId: 'AGT-1',
    role: 'introduced',
    status: 'a_approved',
    b: { kind: 'owner', displayName: 'QATwinB' },
    needCard: { category: 'education', region: 'online', window: 'two_weeks', note: '每周两次' },
    createdAt: ISO,
    expiresAt: '2026-12-07T10:00:00.000Z',
    consentedAt: ISO,
    approvedAt: ISO,
    noticeSentAt: null,
    decidedAt: null,
    notice: 'sent',
    contactAvailable: false,
    ...overrides,
  };
}

function client(answer: (request: HttpRequestV1) => HttpResponseV1) {
  const requests: HttpRequestV1[] = [];
  const api = createMobileIntroductionsClient({ transport: { request: async (r) => (requests.push(r), answer(r)) }, baseUrl: 'https://api.example/api', webOrigin: 'https://www.example', token: () => 'tok' });
  return { api, requests };
}
const ok = (body: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body });

describe('A5-12 a peer answers in the App', () => {
  it('accepts with the web tier and declines without one, through the backend decoder', async () => {
    const { api, requests } = client(() => ok(row({ status: 'active', decidedAt: ISO })));
    await expect(api.respond(ID, 'accept')).resolves.toMatchObject({ status: 'active' });
    expect(requests[0]).toMatchObject({ method: 'POST', path: 'https://api.example/api/introductions/respond', body: { schemaVersion: 1, introductionId: ID, decision: 'accept', tierPreset: 'client' } });
    expect(decodeIntroductionDecisionCommandV1(requests[0].body)).toMatchObject({ ok: true });
    await api.respond(ID, 'decline');
    expect(requests[1].body).toEqual({ schemaVersion: 1, introductionId: ID, decision: 'decline' });
    expect(decodeIntroductionDecisionCommandV1(requests[1].body)).toMatchObject({ ok: true });
  });

  it('reads the contact for that referral only', async () => {
    const view = { schemaVersion: 1, introductionId: ID, contact: { kind: 'email', value: 'client@example.com' }, noticeUrl: NOTICE };
    const { api, requests } = client(() => ok(view));
    await expect(api.contact(ID)).resolves.toMatchObject({ contact: { kind: 'email' }, noticeUrl: NOTICE });
    // A5-35: the App asks for the introducer's name too (`?with=introducerName`, the shared path).
    expect(requests[0]).toMatchObject({ method: 'GET', path: `https://api.example/api/introductions/${ID}/contact?with=introducerName` });
    const other = client(() => ok({ ...view, introductionId: '1a2b3c4d-5e6f-4a1b-9c2d-aabbccddeeff' }));
    await expect(other.api.contact(ID)).rejects.toMatchObject({ failure: 'unreadable' });
  });

  it('the first message and the reach link are the web ones', () => {
    const web = read('frontend/components/directory/CustomerFirstIntroductions.tsx');
    const message = referralFirstMessage('education', NOTICE);
    expect(web).toContain('zh: `你好，有人转介我来联系你，关于你的需求（${t(category)}）。这条消息的来源，以及随时撤回、删除你留下信息的方式，在这里：${noticeUrl} 。如果这不是你本人提交的，请在那个页面点「删除我留下的信息」。`');
    expect(message.zh).toBe(`你好，有人转介我来联系你，关于你的需求（教育辅导）。这条消息的来源，以及随时撤回、删除你留下信息的方式，在这里：${NOTICE} 。如果这不是你本人提交的，请在那个页面点「删除我留下的信息」。`);
    for (const contact of [{ kind: 'email' as const, value: 'a?cc=x@example.com' }, { kind: 'phone' as const, value: '+6591234567' }]) {
      expect(referralContactHref(contact, message.zh, '关于你的需求')).toBe(webLink.contactMessageHref(contact, message.zh, '关于你的需求'));
    }
  });

  it('A5-35 (C-111 #3 ②): with the introducer name in the contact answer, the message names them, word for word as the web', () => {
    const web = read('frontend/components/directory/CustomerFirstIntroductions.tsx');
    expect(web).toContain('zh: `你好，我是${zhNameV1(introducerName)}转介来联系你的，关于你的需求（${t(category)}）。这条消息的来源，以及随时撤回、删除你留下信息的方式，在这里：${noticeUrl} 。如果这不是你本人提交的，请在那个页面点「删除我留下的信息」。`');
    expect(web).toContain('en: `Hello, ${introducerName} referred me to you about your request (${t(category)}).');
    expect(referralFirstMessage('education', NOTICE, 'Spark').zh.startsWith('你好，我是 Spark 转介来联系你的，关于你的需求（教育辅导）。')).toBe(true);
    expect(referralFirstMessage('education', NOTICE, '阿澜').zh.startsWith('你好，我是阿澜转介来联系你的，')).toBe(true);
    expect(referralFirstMessage('education', NOTICE, 'Spark').en.startsWith('Hello, Spark referred me to you about your request (Education and tutoring).')).toBe(true);
    expect(referralFirstMessage('education', NOTICE, null)).toEqual(referralFirstMessage('education', NOTICE));
    expect(read('src/screens/four-zone/TwinReferralsScreen.tsx')).toContain('referralFirstMessage(item.needCard.category, view.noticeUrl, view.introducerName)');
  });

  it('A5-35: the phone client reads a contact answer with or without the introducer name', async () => {
    const base = { schemaVersion: 1, introductionId: ID, contact: { kind: 'phone', value: '+6591234567' }, noticeUrl: NOTICE };
    await expect(client(() => ok({ ...base, introducerName: 'Spark' })).api.contact(ID)).resolves.toMatchObject({ introducerName: 'Spark' });
    const without = await client(() => ok(base)).api.contact(ID);
    expect(without.introducerName).toBeUndefined();
  });

  it('a referral waiting for my answer is on 需要你 and counts on the tab; its notice then does not count twice', () => {
    expect(referralWaitsForMyAnswer(row() as never)).toBe(true);
    expect(referralWaitsForMyAnswer(row({ status: 'active' }) as never)).toBe(false);
    const items = buildMattersPending({ twinReferrals: [row() as never] });
    expect(items).toHaveLength(1);
    expect(items[0].card).toEqual(referralReceivedCard(row() as never));
    expect(items[0].card?.title.zh).toBe('有人把一位客户转给你');
    expect(referralPagesWaiting([row() as never])).toEqual([{ screen: 'TwinReferrals', params: { id: ID } }]);
    expect(isReferralApprovalNotice({ alertKind: 'introduction_received' })).toBe(true);
    expect(isReferralApprovalNotice({ alertKind: 'introduction_replied' })).toBe(false);
    expect(referralsAnswerWords(1)?.zh).toBe('有人把一位客户转给你，等你回复');
    expect(referralsAnswerWords(0)).toBeNull();
  });

  it('the twins-talk-first words for the peer are the web ones', () => {
    expect(prechat.TWIN_PRECHAT_WORDS.referrer).toEqual(webPrechat.TWIN_PRECHAT_WORDS.referrer);
    expect(prechat.TWIN_PRECHAT_WORDS.responderNote).toEqual(webPrechat.TWIN_PRECHAT_WORDS.responderNote);
  });

  it('转介 answers, shows the contact and the round on a row sent my way', () => {
    const page = read('src/screens/four-zone/TwinReferralsScreen.tsx');
    expect(page).toContain(".respond(item.id, decision)");
    expect(page).toContain('.contact(item.id)');
    expect(page).toContain('testID={`referral-cf-accept-${item.id}`}');
    expect(page).toContain("{!introducer && item.status === 'active' && item.contactAvailable ? (");
    expect(page).toContain('{!introducer && TWIN_PRECHAT_ENABLED && item.approvedAt !== null ? <TwinPrechatResponderBlock introductionId={item.id} /> : null}');
    expect(page).not.toContain('referral-cf-web-');
    expect(read('src/screens/four-zone/TwinHomeScreen.tsx')).toContain('referralsWaitingWords(referrals.waiting) ?? referralsAnswerWords(referrals.answers)');
  });
});

describe('A5-14 any owner on the list can refer from the peer list', () => {
  it('the start form offers the list next to the typed form, and only a licensed account is held to the list', () => {
    const page = read('src/screens/four-zone/TwinReferralStartScreen.tsx');
    expect(page).toContain('const licensed = regulated.data === true;');
    expect(page).toContain('const fromPeerList = licensed || (!typed && listed.length > 0);');
    expect(page).toContain("{ zh: '另填一位', en: 'Someone else' }");
    expect(page).toContain('needNoteProblem(trimmed, { peerList: licensed })');
    expect(page).toMatch(/queryFn: \(\) => mobileIntroductionsClient\(\)\.peers\(\),\s*enabled: !!userId,/);
  });

  it('a refusal from the list reads for who picked it', async () => {
    const { startProblem, PEER_ONLY, PEER_LISTED_ONLY } = await import('../referralSteps');
    expect(startProblem({ status: 404, code: 'TWIN_PEER_NOT_FOUND', reasonCode: null }, true, true)).toEqual(PEER_ONLY);
    expect(startProblem({ status: 404, code: 'TWIN_PEER_NOT_FOUND', reasonCode: null }, true, false)).toEqual(PEER_LISTED_ONLY);
    expect(startProblem({ status: 409, code: 'TWIN_PEER_INTRODUCTION_UNREACHABLE', reasonCode: null }, true, false).zh).toContain('另填一位');
    // Money words only stop a licensed account (the server checks them only there).
    const { needNoteProblem } = await import('../referralSteps');
    expect(needNoteProblem('转介费怎么算', { peerList: false })).toBeNull();
  });
});

describe('A5-15 a peer outside the L9 list records the result of what they accepted', () => {
  it('reads the narrow as-recipient route through the shared decoder', async () => {
    const rows = { schemaVersion: 1, items: [{ id: ID, status: 'active', acceptedAt: ISO, myResult: null, myResultAt: null, canRecordResult: true }] };
    const { api, requests } = client(() => ok(rows));
    await expect(api.recipientRows()).resolves.toEqual(rows.items);
    expect(requests[0]).toMatchObject({ method: 'GET', path: 'https://api.example/api/introductions/as-recipient' });
    const odd = client(() => ok({ ...rows, items: [{ ...rows.items[0], counterpartName: 'x' }] }));
    await expect(odd.api.recipientRows()).rejects.toMatchObject({ failure: 'unreadable' });
  });

  it('转介 shows them only outside the list, with the web words and the three results', () => {
    const page = read('src/screens/four-zone/TwinReferralsScreen.tsx');
    expect(page).toMatch(/queryFn: \(\) => mobileIntroductionsClient\(\)\.recipientRows\(\),\s*enabled: shown && !inCohort,/);
    expect(page).toContain('{!inCohort && recipient.data && recipient.data.length > 0 ? (');
    const web = read('frontend/components/directory/IntroductionRecipientResults.tsx');
    for (const words of ["zh: '你接受的转介', en: 'Referrals you accepted'", "zh: '约上了还是没约上，记一下就好。转给你的人也看得到你记的结果。'"]) {
      expect(page).toContain(words);
      expect(web).toContain(words);
    }
    expect(page).toContain('<ResultButtons id={row.id} busy={busy} onPick={(id, result) => void record(id, result)} styles={styles} t={t} />');
  });
});
