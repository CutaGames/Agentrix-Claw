/**
 * A5: the owner's side of referrals on the phone (introductions.ts, introductionWords.ts, referralSteps.ts and the pages).
 * The words are compared with the web's own tables, so the two cannot drift apart (W-36); the client is run against a fake
 * transport; the pages are read as text for their wiring.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import * as webLabels from '../../../frontend/lib/introductions/labels';
import * as webLedgerLabels from '../../../frontend/lib/introductions/ledger-labels';
import * as webPairHints from '../../../frontend/lib/introductions/ledger-pair-hints';
import {
  IntroductionsError,
  buildPeerCreateCommand,
  createMobileIntroductionsClient,
  introductionsFailureOf,
  isIntroductionsMobileEnabled,
  newGuestRef,
  referralsEntryShownV1,
} from '../introductions';
import * as words from '../introductionWords';
import { needNoteProblem, startProblem, withCustomerFirstRow, withLedgerEntry, approvedNoticeWords, cfNoticeWords, recordResultWords } from '../referralSteps';

const ROOT = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const UUID_A = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';
const UUID_B = '1a2b3c4d-5e6f-4a1b-9c2d-aabbccddeeff';
const ISO = '2026-11-23T10:00:00.000Z';
const TOKEN = 'A'.repeat(43);

function cfRow(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: UUID_A,
    agentId: 'AGT-1795273176893-mx7cromb',
    role: 'introducer',
    status: 'c_consented',
    b: { kind: 'guest', displayName: '测试同行乙' },
    needCard: { category: 'education', region: 'online', window: 'two_weeks', note: '客户想给初中生找一位线上数学老师，每周两次' },
    createdAt: ISO,
    expiresAt: ISO,
    consentedAt: ISO,
    approvedAt: null,
    noticeSentAt: null,
    decidedAt: null,
    notice: 'none',
    contactAvailable: false,
    ...overrides,
  };
}

function ledgerEntry(overrides: Record<string, unknown> = {}) {
  return {
    id: UUID_A,
    direction: 'sent',
    status: 'active',
    createdAt: ISO,
    updatedAt: ISO,
    myResult: null,
    myResultAt: null,
    theirResult: null,
    theirResultAt: null,
    canRecordResult: true,
    muted: false,
    ...overrides,
  };
}

function peerEntry(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: UUID_B,
    displayName: '测试同行乙',
    categories: ['education'],
    subjects: ['数学'],
    regions: ['online'],
    priceBand: null,
    status: 'listed',
    hasContact: true,
    contactKind: 'phone',
    consentAt: ISO,
    consentVersion: '2026-10-31.2',
    inviteExpiresAt: null,
    createdAt: ISO,
    ...overrides,
  };
}

function fakeTransport(answer: (request: HttpRequestV1) => HttpResponseV1 | Promise<HttpResponseV1>) {
  const requests: HttpRequestV1[] = [];
  const transport: HttpTransportV1 = {
    async request(request) {
      requests.push(request);
      return answer(request);
    },
  };
  return { transport, requests };
}

function client(answer: (request: HttpRequestV1) => HttpResponseV1 | Promise<HttpResponseV1>, token: string | null = 'tok') {
  const fake = fakeTransport(answer);
  return { requests: fake.requests, api: createMobileIntroductionsClient({ transport: fake.transport, baseUrl: 'https://api.example/api/', webOrigin: 'https://www.example/', token: () => token }) };
}

const ok = (body: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body });

describe('A5 build switch and entry', () => {
  it('is on only for "1"', () => {
    expect(isIntroductionsMobileEnabled('1')).toBe(true);
    expect(isIntroductionsMobileEnabled('')).toBe(false);
    expect(isIntroductionsMobileEnabled(undefined)).toBe(false);
    expect(isIntroductionsMobileEnabled('true')).toBe(false);
  });

  it('shows the twin home row like the web card: on the list or something waiting', () => {
    expect(referralsEntryShownV1({ built: false, cohort: { schemaVersion: 1, inCohort: true, hasIncoming: true }, error: null })).toBe(false);
    expect(referralsEntryShownV1({ built: true, cohort: { schemaVersion: 1, inCohort: true, hasIncoming: false }, error: null })).toBe(true);
    expect(referralsEntryShownV1({ built: true, cohort: { schemaVersion: 1, inCohort: false, hasIncoming: true }, error: null })).toBe(true);
    expect(referralsEntryShownV1({ built: true, cohort: { schemaVersion: 1, inCohort: false, hasIncoming: false }, error: null })).toBe(false);
    // Still on its way: nothing that could flash.
    expect(referralsEntryShownV1({ built: true, cohort: undefined, error: null })).toBe(false);
    // The server switch, the list, no account: no row. Anything else keeps it, and the page says what went wrong.
    expect(referralsEntryShownV1({ built: true, cohort: undefined, error: new IntroductionsError('not_found', 404) })).toBe(false);
    expect(referralsEntryShownV1({ built: true, cohort: undefined, error: new IntroductionsError('no_session') })).toBe(false);
    expect(referralsEntryShownV1({ built: true, cohort: undefined, error: new IntroductionsError('unavailable', 503) })).toBe(true);
  });

  it('maps statuses to failures', () => {
    expect(introductionsFailureOf(400)).toBe('invalid');
    expect(introductionsFailureOf(401)).toBe('not_allowed');
    expect(introductionsFailureOf(404)).toBe('not_found');
    expect(introductionsFailureOf(409)).toBe('conflict');
    expect(introductionsFailureOf(429)).toBe('too_many');
    expect(introductionsFailureOf(503)).toBe('unavailable');
  });
});

describe('A5 words are the web words', () => {
  it('need card, status and timeline tables match labels.ts', () => {
    expect(words.NEED_CATEGORY_LABELS).toEqual(webLabels.NEED_CATEGORY_LABELS);
    expect(words.NEED_REGION_LABELS).toEqual(webLabels.NEED_REGION_LABELS);
    expect(words.NEED_WINDOW_LABELS).toEqual(webLabels.NEED_WINDOW_LABELS);
    expect(words.CF_STATUS_LABELS).toEqual(webLabels.CF_STATUS_LABELS);
  });

  it('ledger tables match ledger-labels.ts', () => {
    expect(words.INTRODUCTION_ANY_STATUS_LABELS).toEqual(webLedgerLabels.INTRODUCTION_ANY_STATUS_LABELS);
    expect(words.INTRODUCTION_RECEIVED_STATUS_LABELS).toEqual(webLedgerLabels.INTRODUCTION_RECEIVED_STATUS_LABELS);
    expect(words.INTRODUCTION_RESULT_LABELS).toEqual(webLedgerLabels.INTRODUCTION_RESULT_LABELS);
    for (const kind of ['b_no_reply', 'client_no_booking', 'unknown_kind']) {
      for (const name of ['Ben', '林老师']) expect(words.introductionFollowUpWords(kind, name)).toEqual(webLedgerLabels.introductionFollowUpWords(kind, name));
    }
    const say = (w: { zh: string; en: string }) => w.zh;
    for (const purpose of ['photo_video | sg_east | this_week | 婚礼跟拍', 'free text purpose', 'education | online | two_weeks | a | b']) {
      expect(words.introductionPurposeText(purpose, say)).toBe(webLedgerLabels.introductionPurposeText(purpose, say));
    }
  });

  it('two pairs with the same name read the same as on the web', () => {
    const pairs = [
      { counterpartName: 'Ben', lastActivityAt: ISO, entries: [ledgerEntry({ id: UUID_A })] },
      { counterpartName: 'ben ', lastActivityAt: ISO, entries: [ledgerEntry({ id: UUID_B })] },
      { counterpartName: null, lastActivityAt: ISO, entries: [] },
    ] as never[];
    const needs = new Map([[UUID_A, { category: 'education' as const, region: 'online' as const }]]);
    const mine = words.ledgerPairHints(pairs, needs);
    expect(mine).toEqual(webPairHints.ledgerPairHints(pairs, needs));
    expect(mine.map((hint) => (hint ? words.ledgerPairHintWords(hint) : null))).toEqual(mine.map((hint) => (hint ? webPairHints.ledgerPairHintWords(hint) : null)));
  });

  it('the peer list words are the ones peers/client.ts and PeerListSection.tsx use', () => {
    const web = read('frontend/lib/peers/client.ts') + read('frontend/components/peers/PeerListSection.tsx');
    const tables = [words.PEER_PRICE_BAND_LABELS, words.PEER_STATUS_LABELS, words.PEER_INQUIRY_FIT_LABELS];
    for (const table of tables) for (const value of Object.values(table)) expect(web).toContain(`zh: '${value.zh}', en: '${value.en}'`);
    for (const [reason, field] of [['contact_invalid_email', ''], ['contact_invalid_phone', ''], ['x', 'displayName'], ['x', 'categories'], ['x', 'subjects'], ['x', 'regions'], ['x', 'other']]) {
      expect(web).toContain(`zh: '${words.peerFormProblemWords(reason, field).zh}'`);
    }
    for (const status of [503, 400, 500]) expect(web).toContain(`zh: '${words.peerFailureWords(status).zh}'`);
  });

  it('the older rows and the tiers read as IntroductionsSection.tsx and client.ts', () => {
    const web = read('frontend/components/directory/IntroductionsSection.tsx') + read('frontend/lib/introductions/client.ts');
    for (const value of Object.values(words.INTRODUCTION_STATUS_LABELS)) expect(web).toContain(`zh: '${value.zh}', en: '${value.en}'`);
    for (const value of Object.values(words.INTRODUCTION_PRESET_LABELS)) expect(web).toContain(`zh: '${value!.zh}', en: '${value!.en}'`);
    expect(words.introductionPartyWords({ role: 'introducer', b: { kind: 'agent', displayName: 'Ben' } }).zh).toBe('你把一位客户转介给 Ben');
    expect(words.introductionPartyWords({ role: 'introducer', b: { kind: 'agent', displayName: '林老师' } }).zh).toBe('你把一位客户转介给林老师');
    expect(words.introductionPartyWords({ role: 'introduced', b: { kind: 'agent', displayName: 'X' } }).zh).toBe('一位朋友把一位客户转介给你');
    expect(words.introductionPartyWords({ role: 'invited', b: { kind: 'agent', displayName: null } }).zh).toBe('有人邀请你确认一次转介');
  });

  it('a missing peer name is never an Agent default name (W-39)', () => {
    const none = words.approvalPeerWords({ b: { kind: 'guest', displayName: null } });
    expect(none.approve.zh).toBe('批准，转给这位同行');
    expect(none.to.zh).toBe('一位同行');
    expect(words.approvalPeerWords({ b: { kind: 'guest', displayName: 'Ben' } }).approve.zh).toBe('批准，转给 Ben');
    expect(words.customerFirstTitle({ role: 'introducer', b: { kind: 'guest', displayName: null } }).zh).toBe('你转介了一位客户');
    for (const file of ['src/screens/four-zone/TwinReferralsScreen.tsx', 'src/screens/four-zone/TwinReferralStartScreen.tsx', 'src/services/introductionWords.ts']) {
      expect(read(file)).not.toMatch(/My Agent/);
    }
  });

  it('counts referrals waiting for my approval', () => {
    const rows = [cfRow(), cfRow({ id: UUID_B, status: 'a_approved' }), cfRow({ role: 'introduced' })] as never[];
    expect(words.referralsWaitingForMe(rows)).toBe(1);
    expect(words.referralsWaitingWords(0)).toBeNull();
    expect(words.referralsWaitingWords(1)?.zh).toBe('有一个转介等你批准');
    expect(words.referralsWaitingWords(3)?.zh).toBe('有 3 个转介等你批准');
  });
});

describe('A5 client', () => {
  it('asks for the L9 list with the session token and the mobile surface', async () => {
    const { api, requests } = client(() => ok({ schemaVersion: 1, inCohort: true, hasIncoming: false }));
    await expect(api.cohort()).resolves.toEqual({ schemaVersion: 1, inCohort: true, hasIncoming: false });
    expect(requests[0].method).toBe('GET');
    expect(requests[0].path).toBe('https://api.example/api/l9/cohort/me');
    expect(requests[0].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Agentrix-Surface': 'mobile' });
  });

  it('without a token asks nothing', async () => {
    const { api, requests } = client(() => ok({}), null);
    await expect(api.cohort()).rejects.toMatchObject({ failure: 'no_session' });
    expect(requests).toHaveLength(0);
  });

  it('keeps the status and the server code of a refusal', async () => {
    const { api } = client(() => ({ status: 404, headers: {}, body: { code: 'NOT_FOUND' } }));
    await expect(api.customerFirst()).rejects.toMatchObject({ failure: 'not_found', status: 404, code: 'NOT_FOUND' });
    const tooMany = client(() => ({ status: 429, headers: {}, body: { reasonCode: 'rate' } }));
    await expect(tooMany.api.renewReceiveLink(UUID_A)).rejects.toMatchObject({ failure: 'too_many', status: 429, reasonCode: 'rate' });
  });

  it('a transport that throws is unavailable, an answer that does not decode is unreadable', async () => {
    const down = client(() => {
      throw new Error('offline');
    });
    await expect(down.api.ledger()).rejects.toMatchObject({ failure: 'unavailable' });
    const odd = client(() => ok({ schemaVersion: 1, items: [cfRow({ extra: 1 })] }));
    await expect(odd.api.customerFirst()).rejects.toMatchObject({ failure: 'unreadable' });
  });

  it('reads the customer-first list and approves with an empty body', async () => {
    const { api, requests } = client((request) =>
      request.method === 'GET'
        ? ok({ schemaVersion: 1, items: [cfRow()] })
        : ok({ schemaVersion: 1, introduction: cfRow({ status: 'a_approved', approvedAt: ISO, notice: 'whatsapp_link' }), receiveToken: TOKEN, receiveUrl: `https://www.example/introductions/receive#t=${TOKEN}`, waLink: 'https://wa.me/6591234567?text=hi' }),
    );
    const list = await api.customerFirst();
    expect(list.map((item) => item.status)).toEqual(['c_consented']);
    const result = await api.approve(UUID_A);
    expect(requests[1]).toMatchObject({ method: 'POST', path: `https://api.example/api/introductions/${UUID_A}/approve`, body: {} });
    expect(result.waLink).toBe('https://wa.me/6591234567?text=hi');
    expect(result.introduction.status).toBe('a_approved');
  });

  it('refuses an id that is not one before asking', async () => {
    const { api, requests } = client(() => ok({}));
    await expect(api.approve('../peers')).rejects.toMatchObject({ failure: 'not_found' });
    await expect(api.recordResult('a/b', 'booked')).rejects.toMatchObject({ failure: 'not_found' });
    expect(requests).toHaveLength(0);
  });

  it('proposes with a guest peer and the need card, and returns the consent link once', async () => {
    const { api, requests } = client(() =>
      ok({ schemaVersion: 1, introduction: cfRow({ status: 'proposed', consentedAt: null }), consentToken: TOKEN, consentUrl: `https://www.example/introductions/consent#t=${TOKEN}` }),
    );
    const needCard = { category: 'education' as const, region: 'online' as const, window: 'two_weeks' as const, note: '每周两次' };
    const result = await api.propose({ agentId: 'AGT-1', peerName: '测试同行乙', peerContact: { kind: 'phone', value: '+6591234567' }, needCard, guestRef: 'manual-00' });
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: 'https://api.example/api/introductions/proposals',
      body: { schemaVersion: 1, agentId: 'AGT-1', b: { kind: 'guest', ref: 'manual-00', displayName: '测试同行乙', contact: { kind: 'phone', value: '+6591234567' } }, needCard },
    });
    expect(result.consentUrl).toBe(`https://www.example/introductions/consent#t=${TOKEN}`);
  });

  it('a referral from the peer list keeps only the page and fragment, on this app’s web origin', async () => {
    const { api, requests } = client(() => ok({ schemaVersion: 1, introductionId: UUID_A, consentUrl: `https://elsewhere.example/whatever#t=${TOKEN}` }));
    const needCard = { category: 'property' as const, region: 'sg_east' as const, window: 'one_month' as const, note: '想租两房' };
    await expect(api.introducePeer(UUID_B, needCard)).resolves.toEqual({ consentUrl: `https://www.example/introductions/consent#t=${TOKEN}` });
    expect(requests[0]).toMatchObject({ method: 'POST', path: `https://api.example/api/peers/${UUID_B}/introduce`, body: { schemaVersion: 1, needCard } });
  });

  it('records a result and a mute', async () => {
    const { api, requests } = client((request) => (request.path.endsWith('/result') ? ok(ledgerEntry({ myResult: 'booked', myResultAt: ISO, canRecordResult: false })) : ok({ schemaVersion: 1, muted: true })));
    const entry = await api.recordResult(UUID_A, 'booked');
    expect(entry.myResult).toBe('booked');
    expect(requests[0].body).toEqual({ schemaVersion: 1, result: 'booked' });
    await expect(api.setMute(UUID_A, true)).resolves.toBe(true);
    expect(requests[1].path).toBe(`https://api.example/api/introductions/${UUID_A}/mute`);
  });

  it('the older list leaves out rows it cannot read and keeps the role', async () => {
    const older = { schemaVersion: 1, id: UUID_A, agentId: 'AGT-1', b: { kind: 'agent', displayName: 'Ben' }, c: { kind: 'visitor', displayName: null }, purpose: 'p', shareBps: 0, status: 'proposed', createdAt: ISO, expiresAt: ISO, activatedAt: null };
    const { api } = client(() => ok({ items: [{ ...older, role: 'introduced' }, { ...older, role: 'nobody' }, { role: 'introducer' }] }));
    const rows = await api.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].role).toBe('introduced');
  });

  it('a tier is sent only with an accept', async () => {
    const { api, requests } = client(() => ok({}));
    await api.decide('intro_x', 'accept', 'family');
    await api.decide('intro_x', 'decline');
    expect(requests[0].body).toEqual({ schemaVersion: 1, introductionId: 'intro_x', decision: 'accept', tierPreset: 'family' });
    expect(requests[1].body).toEqual({ schemaVersion: 1, introductionId: 'intro_x', decision: 'decline' });
  });

  it('a peer invitation is the web page with the token after #', async () => {
    const { api } = client(() => ok({ entry: peerEntry({ status: 'invited', consentAt: null }), invite: { token: TOKEN, path: `/peers/invite#${TOKEN}`, expiresAt: ISO } }));
    const built = buildPeerCreateCommand({ displayName: '测试同行乙', categories: ['education'], subjectsText: '数学，物理', regions: ['online'], priceBand: '', contactKind: 'phone', contactValue: '+65 9123 4567' });
    expect(built.ok).toBe(true);
    const created = await api.createPeer((built as { ok: true; value: never }).value);
    expect(created.invite.url).toBe(`https://www.example/peers/invite#${TOKEN}`);
    const bad = client(() => ok({ entry: peerEntry(), invite: { token: TOKEN, path: 'https://evil.example/x', expiresAt: ISO } }));
    await expect(bad.api.createPeer((built as { ok: true; value: never }).value)).rejects.toMatchObject({ failure: 'unreadable' });
  });

  it('regulated is false for anything it cannot read', async () => {
    await expect(client(() => ok({ schemaVersion: 1, regulated: true })).api.regulated()).resolves.toBe(true);
    await expect(client(() => ({ status: 404, headers: {}, body: null })).api.regulated()).resolves.toBe(false);
    await expect(client(() => ok({ schemaVersion: 1, regulated: true, extra: 1 })).api.regulated()).resolves.toBe(false);
  });

  it('a guest ref has the web shape', () => {
    expect(newGuestRef((bytes) => bytes.fill(171))).toBe(`manual-${'ab'.repeat(12)}`);
  });
});

describe('A5 steps', () => {
  it('W-38: a grade is not a school, a school name is named', () => {
    expect(needNoteProblem('客户想给初中生找一位线上数学老师，每周两次', { peerList: false })).toBeNull();
    const school = needNoteProblem('孩子在育才中学，想补数学', { peerList: false });
    expect(school?.zh).toContain('育才中学');
    expect(needNoteProblem('   ', { peerList: false })?.zh).toBe('请用一句话写下客户要什么。');
    expect(needNoteProblem('好'.repeat(141), { peerList: false })?.zh).toBe('一句话最多 140 个字。');
    expect(needNoteProblem('联系 +65 9123 4567', { peerList: false })).not.toBeNull();
  });

  it('money words are stopped only on the peer-list form, as on the web', () => {
    expect(needNoteProblem('转介费怎么算', { peerList: true })?.zh).toBe('一句话里不能写佣金、分佣、转介费这类费用，请换个写法。');
    expect(needNoteProblem('转介费怎么算', { peerList: false })).toBeNull();
  });

  it('start refusals read as the web', () => {
    expect(startProblem({ status: 429, code: null, reasonCode: null }, false).zh).toBe('今天发起得太多了，明天再试。');
    expect(startProblem({ status: 404, code: null, reasonCode: null }, false).zh).toBe('现在不能发起转介。');
    expect(startProblem({ status: 400, code: 'introduction_b_not_verified', reasonCode: null }, true).zh).toBe('只能转给你名单里、对方已同意的经纪。');
    expect(startProblem({ status: 400, code: null, reasonCode: 'need_note_money' }, true).zh).toBe('一句话里不能写佣金、分佣、转介费这类费用，请换个写法。');
    expect(startProblem({ status: 400, code: null, reasonCode: null }, false).zh).toBe('没成功，请检查填写的内容。');
  });

  it('W-41: the answered row and entry are on the page at once', () => {
    const before = [cfRow(), cfRow({ id: UUID_B, status: 'proposed' })] as never[];
    const approved = cfRow({ status: 'a_approved' }) as never;
    expect(withCustomerFirstRow(before, approved).map((row: { status: string }) => row.status)).toEqual(['a_approved', 'proposed']);
    expect(withCustomerFirstRow(undefined, approved)).toHaveLength(1);
    const book = {
      schemaVersion: 1 as const,
      pairs: [{ counterpartName: '测试同行乙', sent: 1, received: 0, lastActivityAt: ISO, entries: [ledgerEntry()] }],
      followUps: [{ kind: 'client_no_booking' as const, introductionId: UUID_A, dueAt: ISO, counterpartName: '测试同行乙' }],
    };
    const after = withLedgerEntry(book as never, ledgerEntry({ myResult: 'booked', canRecordResult: false }) as never);
    expect(after.pairs[0].entries[0]).toMatchObject({ myResult: 'booked', canRecordResult: false });
    expect(after.followUps).toHaveLength(0);
  });

  it('how the peer is told, in the web sentences', () => {
    expect(approvedNoticeWords({ waLink: 'https://wa.me/1', introduction: cfRow() as never })?.zh).toBe('请你本人点一下下面的按钮，把消息发给对方。系统不会代你发。');
    expect(approvedNoticeWords({ waLink: null, introduction: cfRow({ notice: 'sent' }) as never })?.zh).toBe('已用邮件通知对方。');
    expect(cfNoticeWords('whatsapp_link').zh).toBe('还没通知对方：请用 WhatsApp 发给他。');
    expect(recordResultWords(null).zh).toBe('已记下。');
    expect(recordResultWords({ status: 409 }).zh).toBe('你已经记过这一条了。');
  });
});

describe('A5 wiring', () => {
  const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const page = read('src/screens/four-zone/TwinReferralsScreen.tsx');

  it('the pages are registered only in builds with the switch', () => {
    expect(nav).toMatch(/INTRODUCTIONS_ENABLED \? \(\s*<TwinStack\.Screen name="TwinReferrals" component=\{TwinReferralsScreen\}/);
    expect(nav).toMatch(/INTRODUCTIONS_ENABLED \? \(\s*<TwinStack\.Screen name="TwinReferralStart" component=\{TwinReferralStartScreen\}/);
    expect(read('src/services/introductions.ts')).toContain('isIntroductionsMobileEnabled(process.env.EXPO_PUBLIC_INTRODUCTIONS)');
    // C-121: the staging previews and the formal build/mobile-release-film-* builds.
    expect(read('.github/workflows/build-apk.yml')).toContain("EXPO_PUBLIC_INTRODUCTIONS: ${{ (startsWith(github.ref_name, 'build/mobile-four-zone-staging-') || startsWith(github.ref_name, 'build/mobile-release-film-')) && '1' || '' }}");
  });

  it('the twin home row follows the L9 list and says what waits', () => {
    expect(home).toContain('const referrals = useReferralsEntry();');
    expect(home).toContain("navigation.navigate('TwinReferrals')");
    expect(home).toContain('referralsWaitingWords(referrals.waiting)');
    expect(home.match(/\{referralCards\}/g)).toHaveLength(3);
  });

  it('as on the web, 需要你 is for an owner on the list, and the start waits for the Agent id', () => {
    expect(page).toMatch(/\{inCohort \? \(\s*<Text style=\{styles\.cardTitle\} accessibilityRole="header" testID="referrals-needs-you">/);
    expect(page).toContain('{customerFirst.data && (mine.length > 0 || inCohort) ? (');
    // A5-14: and, for an owner who may pick from the list, until the list is read (so the form does not switch under a tap).
    expect(read('src/screens/four-zone/TwinReferralStartScreen.tsx')).toContain("(fromPeerList ? listed.length === 0 : passport.state.kind === 'unknown' || (!licensed && peers.isLoading))");
  });

  it('the page approves, declines, records and mutes through the client, and puts the answer in at once', () => {
    for (const call of ['.approve(item.id)', '.declineApproval(item.id)', '.renewReceiveLink(item.id)', '.markNoticeSent(item.id)', '.recordResult(id, result)', '.setMute(id, muted)']) expect(page).toContain(call);
    expect(page).toContain('withCustomerFirstRow(current, row)');
    expect(page).toContain('withLedgerEntry(book, entry)');
    expect(page).toContain("navigation.navigate('TwinReferralStart')");
  });
});
