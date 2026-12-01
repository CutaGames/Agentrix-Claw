/**
 * A5: every body the phone's referral client sends is the one the backend accepts. Each request is captured from the
 * real client (introductions.ts, twinPrechat.ts) and run through the shared decoder the backend applies to that route
 * (introductions*.service.ts, introduction-ledger.service.ts, twin-peers*.service.ts, twin-prechat.service.ts).
 */
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import { decodeIntroductionCfProposalInputV1, decodeIntroductionDecisionCommandV1, introductionNeedNoteHasPersonalDataV1 } from '../../../shared/types/introduction';
import { decodeIntroductionResultCommandV1 } from '../../../shared/types/introduction-ledger';
import { decodeTwinPeerCreateCommandV1, decodeTwinPeerSettingsV1, decodeTwinPeerUpdateCommandV1 } from '../../../shared/types/twin-peer';
import { decodeTwinPeerIntroduceInputV1 } from '../../../shared/types/twin-proposal';
import { decodePeerShadowInputV1 } from '../../../shared/types/twin-referral';
import { decodeTwinPrechatProfilePatchV0 } from '../../../shared/types/twin-prechat';
import { buildPeerCreateCommand, createMobileIntroductionsClient } from '../introductions';
import { createMobileTwinPrechatClient, twinPrechatFormFrom, twinPrechatSavePatch } from '../twinPrechat';

const ID = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';
const NEED = { category: 'education' as const, region: 'online' as const, window: 'two_weeks' as const, note: '客户想给初中生找一位线上数学老师，每周两次' };

function capture() {
  const requests: HttpRequestV1[] = [];
  // Every answer is a refusal: only the request matters here.
  const transport = { request: async (request: HttpRequestV1): Promise<HttpResponseV1> => (requests.push(request), { status: 400, headers: {}, body: null }) };
  const api = createMobileIntroductionsClient({ transport, baseUrl: 'https://api.example/api', webOrigin: 'https://www.example', token: () => 'tok' });
  const prechat = createMobileTwinPrechatClient({ transport, baseUrl: 'https://api.example/api', token: () => 'tok' });
  const last = () => requests[requests.length - 1];
  return { api, prechat, last };
}

const ok = (decoded: { ok: boolean }) => expect(decoded).toMatchObject({ ok: true });

describe('A5 request bodies pass the backend decoders', () => {
  it('a referral the owner starts (POST /introductions/proposals)', async () => {
    const { api, last } = capture();
    const guestRef = `manual-${'ab'.repeat(12)}`;
    await api.propose({ agentId: 'AGT-1795273176893-mx7cromb', peerName: '测试同行乙', peerContact: { kind: 'phone', value: '+6591234567' }, needCard: NEED, guestRef }).catch(() => undefined);
    expect(last().path).toBe('https://api.example/api/introductions/proposals');
    ok(decodeIntroductionCfProposalInputV1(last().body));
  });

  it('a referral from the peer list (POST /peers/:id/introduce)', async () => {
    const { api, last } = capture();
    await api.introducePeer(ID, NEED).catch(() => undefined);
    ok(decodeTwinPeerIntroduceInputV1(last().body));
  });

  it('the older accept and decline (POST /introductions/decision)', async () => {
    const { api, last } = capture();
    await api.decide(ID, 'accept', 'family').catch(() => undefined);
    ok(decodeIntroductionDecisionCommandV1(last().body));
    await api.decide(ID, 'decline').catch(() => undefined);
    ok(decodeIntroductionDecisionCommandV1(last().body));
  });

  it('a result in the ledger (POST /introductions/:id/result)', async () => {
    const { api, last } = capture();
    for (const result of ['booked', 'declined', 'no_contact'] as const) {
      await api.recordResult(ID, result).catch(() => undefined);
      ok(decodeIntroductionResultCommandV1(last().body));
    }
  });

  it('a peer added and edited (POST /peers, PUT /peers/:id)', async () => {
    const { api, last } = capture();
    const form = { displayName: '测试同行丙', categories: ['photo_video' as const], subjectsText: '婚礼, 活动', regions: ['sg_east' as const], priceBand: 'standard' as const, contactKind: 'email' as const, contactValue: 'peer@example.com' };
    const built = buildPeerCreateCommand(form);
    if (built.ok === false) throw new Error(built.field);
    await api.createPeer(built.value).catch(() => undefined);
    ok(decodeTwinPeerCreateCommandV1(last().body));
    const { displayName, categories, subjects, regions, priceBand } = built.value;
    await api.updatePeer(ID, { schemaVersion: 1, displayName, categories, subjects, regions, priceBand }).catch(() => undefined);
    ok(decodeTwinPeerUpdateCommandV1(last().body));
  });

  it('the two referral switches (PUT /peers/settings)', async () => {
    const { api, last } = capture();
    await api.savePeerSettings({ referralOfferEnabled: true, capacityFull: false }).catch(() => undefined);
    ok(decodeTwinPeerSettingsV1(last().body));
  });

  it('a draft message to a peer (POST /peers/shadow/draft)', async () => {
    const { api, last } = capture();
    await api.shadowDraft({ inquiry: '客户想找线上数学老师，每周两次', inquiryFit: 'full', subjects: ['数学'], regions: ['online'], language: 'zh-CN' }).catch(() => undefined);
    ok(decodePeerShadowInputV1(last().body, introductionNeedNoteHasPersonalDataV1));
  });

  it('the twins-talk-first settings and card (PUT /twin-prechat/profile)', async () => {
    const { prechat, last } = capture();
    const base = { initiatorOptIn: false, responderOptIn: false, dailyCap: null, card: null, cardRev: 0 };
    const form = twinPrechatFormFrom(base);
    form.initiatorOptIn = true;
    form.dailyCap = '5';
    form.entries.education = { choice: 'takes', regions: ['online'], text: '线上初中数学都可以' };
    form.conditions = [{ key: 1, ref: 'pets', text: '家里有宠物可以上门' }];
    const built = twinPrechatSavePatch(form, base);
    if (built.ok === false) throw new Error(built.error.id);
    await prechat.saveProfile(built.patch).catch(() => undefined);
    ok(decodeTwinPrechatProfilePatchV0(last().body));
    expect(last().body).toMatchObject({ initiatorOptIn: true, dailyCap: 5, card: { entries: [{ category: 'education', takes: true }] } });
  });

  it('a round asks with the referral id only (POST /twin-prechat/rounds)', async () => {
    const { prechat, last } = capture();
    await prechat.start(ID).catch(() => undefined);
    expect(last()).toMatchObject({ method: 'POST', path: 'https://api.example/api/twin-prechat/rounds', body: { introductionId: ID } });
  });
});
