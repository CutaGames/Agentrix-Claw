/**
 * A5 part 2: 信得过的同行 on the phone (TwinPeersScreen and the peer half of introductions.ts): the list, the form, the
 * invitation link, the two switches, the twin's drafts and the draft message to a peer.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import { buildPeerCreateCommand, createMobileIntroductionsClient, peerFormFromEntry } from '../introductions';
import { peerEntryLines, peerStatusLine, proposalTitleWords } from '../introductionWords';
import { proposalSendWords } from '../referralSteps';

const ROOT = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const UUID = '1a2b3c4d-5e6f-4a1b-9c2d-aabbccddeeff';
const ISO = '2026-11-23T10:00:00.000Z';
const TOKEN = 'B'.repeat(43);

function peer(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: UUID,
    displayName: '测试同行乙',
    categories: ['education', 'tech'],
    subjects: ['数学'],
    regions: ['online', 'sg_east'],
    priceBand: 'standard',
    status: 'listed',
    hasContact: true,
    contactKind: 'phone',
    consentAt: '2026-11-23T02:00:00.000Z',
    consentVersion: '2026-10-31.2',
    inviteExpiresAt: null,
    createdAt: ISO,
    ...overrides,
  };
}

function client(answer: (request: HttpRequestV1) => HttpResponseV1) {
  const requests: HttpRequestV1[] = [];
  const api = createMobileIntroductionsClient({
    transport: { request: async (request) => (requests.push(request), answer(request)) },
    baseUrl: 'https://api.example/api',
    webOrigin: 'https://www.example',
    token: () => 'tok',
  });
  return { api, requests };
}
const ok = (body: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body });

describe('A5 peer words', () => {
  it('the status line is the web one: status · the day they agreed · the private price band', () => {
    const entry = peer() as never;
    const day = new Date('2026-11-23T02:00:00.000Z');
    const zhDay = `${day.getFullYear()}/${day.getMonth() + 1}/${day.getDate()}`;
    expect(peerStatusLine(entry, 'zh')).toBe(`对方已同意，在名单里 · ${zhDay} · 价格档（仅你可见）: 适中`);
    expect(peerStatusLine(peer({ status: 'invited', consentAt: null, priceBand: null }) as never, 'zh')).toBe('等对方同意');
    expect(peerStatusLine(peer({ priceBand: null }) as never, 'en')).toMatch(/^Agreed, on your list · \d{2}\/\d{2}\/2026$/);
    const web = read('frontend/components/peers/PeerListSection.tsx');
    expect(web).toContain("t({ zh: '价格档（仅你可见）', en: 'Price band (only you)' })");
  });

  it('the lines under a name use the one set of category and area words (W-36)', () => {
    expect(peerEntryLines(peer() as never, 'zh')).toEqual(['教育辅导、技术与软件', '数学', '线上、新加坡东部']);
    expect(peerEntryLines(peer({ subjects: [], regions: [] }) as never, 'en')).toEqual(['Education and tutoring, Tech and software']);
  });

  it('a draft title spaces a Latin name as the web does', () => {
    expect(proposalTitleWords('Ben').zh).toBe('转给 Ben');
    expect(proposalTitleWords('林老师').zh).toBe('转给林老师');
  });

  it('the sentences after sending a draft', () => {
    expect(proposalSendWords({ consentUrl: 'https://www.example/introductions/consent#t=x' }).zh).toBe('已提交。把下面的链接发给客户，客户同意之后才会继续。');
    expect(proposalSendWords({ consentUrl: null }).zh).toBe('已提交，等客户先同意。');
    expect(proposalSendWords({ status: 503 }).zh).toBe('这一步还没开放，草稿还在这里。');
    expect(proposalSendWords({ status: 409 }).zh).toBe('对方已经撤回，或者草稿已过期，没有发出。');
  });

  it('the form reads like the web form', () => {
    const built = buildPeerCreateCommand({ displayName: ' Ben ', categories: ['education'], subjectsText: '数学，物理、化学;生物\n地理', regions: ['online'], priceBand: '', contactKind: '', contactValue: 'x' });
    expect(built).toMatchObject({ ok: true, value: { subjects: ['数学', '物理', '化学', '生物', '地理'], priceBand: null, contact: null } });
    expect(buildPeerCreateCommand({ displayName: 'Ben', categories: [], subjectsText: '', regions: [], priceBand: '', contactKind: '', contactValue: '' })).toMatchObject({ ok: false, field: 'categories' });
    expect(buildPeerCreateCommand({ displayName: 'Ben', categories: ['education'], subjectsText: '', regions: [], priceBand: '', contactKind: 'phone', contactValue: '9123' })).toMatchObject({ ok: false, reasonCode: 'contact_invalid_phone' });
    expect(peerFormFromEntry(peer() as never)).toEqual({ displayName: '测试同行乙', categories: ['education', 'tech'], subjectsText: '数学', regions: ['online', 'sg_east'], priceBand: 'standard', contactKind: '', contactValue: '' });
  });
});

describe('A5 peer client', () => {
  it('lists, edits, removes and makes a new link', async () => {
    const { api, requests } = client((request) => {
      if (request.method === 'GET') return ok({ items: [peer(), { bad: true }] });
      if (request.method === 'PUT') return ok(peer({ status: 'invited', consentAt: null }));
      if (request.method === 'DELETE') return ok({});
      return ok({ invite: { token: TOKEN, path: `/peers/invite#${TOKEN}`, expiresAt: ISO } });
    });
    await expect(api.peers()).resolves.toHaveLength(1);
    const saved = await api.updatePeer(UUID, { schemaVersion: 1, displayName: 'Ben' });
    expect(saved.status).toBe('invited');
    await api.removePeer(UUID);
    const link = await api.reissueInvite(UUID);
    expect(link.url).toBe(`https://www.example/peers/invite#${TOKEN}`);
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET https://api.example/api/peers',
      `PUT https://api.example/api/peers/${UUID}`,
      `DELETE https://api.example/api/peers/${UUID}`,
      `POST https://api.example/api/peers/${UUID}/reissue-invite`,
    ]);
  });

  it('reads and saves the two switches with the schema version', async () => {
    const { api, requests } = client((request) => ok({ schemaVersion: 1, referralOfferEnabled: request.method === 'PUT', capacityFull: false }));
    await expect(api.peerSettings()).resolves.toMatchObject({ referralOfferEnabled: false });
    await expect(api.savePeerSettings({ referralOfferEnabled: true, capacityFull: false })).resolves.toMatchObject({ referralOfferEnabled: true });
    expect(requests[1].body).toEqual({ schemaVersion: 1, referralOfferEnabled: true, capacityFull: false });
  });

  it('a sent draft gives the consent page once, on this app’s web origin; a repeat gives none', async () => {
    const once = client(() => ok({ consentUrl: `https://api.other/introductions/consent#t=${'C'.repeat(43)}` }));
    await expect(once.api.approveProposal(UUID)).resolves.toEqual({ consentUrl: `https://www.example/introductions/consent#t=${'C'.repeat(43)}` });
    expect(once.requests[0].path).toBe(`https://api.example/api/peers/proposals/${UUID}/approve`);
    const repeat = client(() => ok({}));
    await expect(repeat.api.approveProposal(UUID)).resolves.toEqual({ consentUrl: null });
  });

  it('a draft message is only accepted when it says nothing was sent and no contact is in it', async () => {
    const good = client(() => ok({ schemaVersion: 1, language: 'zh-CN', text: '你好…', containsContact: false, sent: false }));
    await expect(good.api.shadowDraft({ inquiry: '想找线上数学老师', inquiryFit: 'full', subjects: ['数学'], regions: ['online'], language: 'zh-CN' })).resolves.toMatchObject({ text: '你好…' });
    expect(good.requests[0].body).toEqual({ schemaVersion: 1, inquiry: '想找线上数学老师', inquiryFit: 'full', peer: { subjects: ['数学'], regions: ['online'] }, language: 'zh-CN' });
    const sent = client(() => ok({ schemaVersion: 1, language: 'zh-CN', text: '你好', containsContact: false, sent: true }));
    await expect(sent.api.shadowDraft({ inquiry: 'x', inquiryFit: 'full', subjects: [], regions: [], language: 'en' })).rejects.toMatchObject({ failure: 'unreadable' });
  });
});

describe('A5 peer wiring', () => {
  const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
  const page = read('src/screens/four-zone/TwinPeersScreen.tsx');
  const referrals = read('src/screens/four-zone/TwinReferralsScreen.tsx');

  it('the page is registered only with the switch and opened from 转介 for an owner on the list', () => {
    expect(nav).toMatch(/INTRODUCTIONS_ENABLED \? \(\s*<TwinStack\.Screen name="TwinPeers" component=\{TwinPeersScreen\}/);
    expect(referrals).toMatch(/\{inCohort \? \(\s*<TouchableOpacity style=\{styles\.card\} onPress=\{\(\) => navigation\.navigate\('TwinPeers'\)\}/);
  });

  it('the page reads only for an owner on the list, and keeps each part of the web block', () => {
    expect(page).toContain("const inCohort = cohort.data?.inCohort === true;");
    for (const call of ['.createPeer(built.value)', '.updatePeer(entry.id,', '.reissueInvite(entry.id)', '.removePeer(entry.id)', '.savePeerSettings(', '.approveProposal(id)', '.dismissProposal(id)', '.shadowDraft(']) expect(page).toContain(call);
    for (const words of ['添加一位同行', '添加并生成邀请链接', '它只显示这一次。', '我已发出', '确认移除', '转介设置', '这段时间我满额了', '你的分身想转介的客户', '发出，等客户同意', '给同行写一条转介消息', '生成草稿']) {
      expect(page).toContain(words);
    }
    // Only people who agreed are offered in a draft (the web's LOW-1).
    expect(page).toContain("const listed = visible.filter((entry) => entry.status === 'listed');");
    expect(page).not.toMatch(/My Agent/);
  });
});
