/**
 * A5 part 3: two twins talk first, the owner's side on the phone (twinPrechat.ts, TwinPrechatApprovalBlock,
 * TwinPrechatSettingsScreen): the web's words, the strict decoders, the client and the wiring.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import * as web from '../../../frontend/lib/twin-prechat/labels';
import {
  TWIN_PRECHAT_CLARIFY_FIELD_WORDS,
  TWIN_PRECHAT_MANDATE_DENIED_WORDS,
  TWIN_PRECHAT_OUTCOME_WORDS,
  TWIN_PRECHAT_REFUSAL_WORDS,
  TWIN_PRECHAT_WORDS,
  createMobileTwinPrechatClient,
  decodeTwinPrechatProfileViewV0,
  decodeTwinPrechatRoundViewV0,
  decodeTwinPrechatStartOutcomeV0,
  isTwinPrechatMobileEnabled,
  TWIN_PRECHAT_VIOLATION_WORDS,
  twinPrechatCardFrom,
  twinPrechatCardRevWords,
  twinPrechatFormFrom,
  twinPrechatSavePatch,
  twinPrechatSlotText,
} from '../twinPrechat';

const ROOT = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ID = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';
const PROFILE = { initiatorOptIn: true, responderOptIn: false, dailyCap: null, card: null, cardRev: 0 };
const SUMMARY = { questionKinds: ['fit', 'slots'], outcome: 'needs_owner', closeReason: 'done', slotCount: 0, messageCount: 0 };
const ROUND = { introductionId: ID, side: 'initiator', messages: [], summary: SUMMARY, startedAt: '2026-11-23T10:00:00.000Z', receiptSigned: true };

function client(answer: (request: HttpRequestV1) => HttpResponseV1) {
  const requests: HttpRequestV1[] = [];
  const api = createMobileTwinPrechatClient({ transport: { request: async (request) => (requests.push(request), answer(request)) }, baseUrl: 'https://api.example/api', token: () => 'tok' });
  return { api, requests };
}
const ok = (body: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body });

describe('A5 twins talk first: words', () => {
  it('are the web words, table by table and sentence by sentence', () => {
    expect(TWIN_PRECHAT_REFUSAL_WORDS).toEqual(web.TWIN_PRECHAT_REFUSAL_WORDS);
    expect(TWIN_PRECHAT_MANDATE_DENIED_WORDS).toEqual(web.TWIN_PRECHAT_MANDATE_DENIED_WORDS);
    expect(TWIN_PRECHAT_OUTCOME_WORDS).toEqual(web.TWIN_PRECHAT_OUTCOME_WORDS);
    expect(TWIN_PRECHAT_CLARIFY_FIELD_WORDS).toEqual(web.TWIN_PRECHAT_CLARIFY_FIELD_WORDS);
    expect(TWIN_PRECHAT_VIOLATION_WORDS).toEqual(web.TWIN_PRECHAT_VIOLATION_WORDS);
    expect(twinPrechatCardRevWords(3)).toEqual(web.twinPrechatCardRevWords(3));
    for (const [key, words] of Object.entries(TWIN_PRECHAT_WORDS)) expect([key, words]).toEqual([key, (web.TWIN_PRECHAT_WORDS as Record<string, unknown>)[key]]);
  });
});

describe('A5 twins talk first: decoders and client', () => {
  it('a profile needs every field and a card version', () => {
    expect(decodeTwinPrechatProfileViewV0(PROFILE)).toEqual(PROFILE);
    expect(decodeTwinPrechatProfileViewV0({ ...PROFILE, cardRev: -1 })).toBeNull();
    expect(decodeTwinPrechatProfileViewV0({ initiatorOptIn: true, cardRev: 0 })).toBeNull();
    expect(decodeTwinPrechatProfileViewV0({ ...PROFILE, extra: 1 })).toBeNull();
  });

  it('a round is strict: one field more is unreadable (a receipt must never reach the page)', () => {
    expect(decodeTwinPrechatRoundViewV0(ROUND)).toMatchObject({ introductionId: ID, receiptSigned: true });
    expect(decodeTwinPrechatRoundViewV0({ ...ROUND, receipt: 'jws' })).toBeNull();
    expect(decodeTwinPrechatRoundViewV0({ ...ROUND, summary: { ...SUMMARY, outcome: 'maybe' } })).toBeNull();
  });

  it('a start answer is a round, a refusal the owner may be told, or a mandate reason', () => {
    expect(decodeTwinPrechatStartOutcomeV0({ started: true, round: ROUND })).toMatchObject({ started: true });
    expect(decodeTwinPrechatStartOutcomeV0({ started: false, code: 'already_ran' })).toEqual({ started: false, code: 'already_ran' });
    // The peer's own reasons are private; only `responder_unavailable` reaches the owner.
    expect(decodeTwinPrechatStartOutcomeV0({ started: false, code: 'responder_not_opted_in' })).toBeNull();
    expect(decodeTwinPrechatStartOutcomeV0({ started: false, code: 'responder_unavailable' })).toEqual({ started: false, code: 'responder_unavailable' });
    expect(decodeTwinPrechatStartOutcomeV0({ started: false, code: 'initiator_mandate_denied', mandateReason: 'mandate_missing' })).toMatchObject({ mandateReason: 'mandate_missing' });
  });

  it('asks the right routes, sends only the fields given, and reads "no round" as null', async () => {
    const { api, requests } = client((request) => {
      if (request.path.endsWith('/profile')) return ok({ ...PROFILE, initiatorOptIn: request.method === 'PUT' ? false : true });
      if (request.method === 'POST') return ok({ started: false, code: 'initiator_not_opted_in' });
      return ok({ round: null });
    });
    await expect(api.profile()).resolves.toMatchObject({ initiatorOptIn: true });
    await api.saveProfile({ initiatorOptIn: false, responderOptIn: false, dailyCap: 5 });
    expect(requests[1]).toMatchObject({ method: 'PUT', path: 'https://api.example/api/twin-prechat/profile', body: { initiatorOptIn: false, responderOptIn: false, dailyCap: 5 } });
    expect(requests[1].body).not.toHaveProperty('card');
    await expect(api.start(ID)).resolves.toEqual({ started: false, code: 'initiator_not_opted_in' });
    expect(requests[2]).toMatchObject({ method: 'POST', path: 'https://api.example/api/twin-prechat/rounds', body: { introductionId: ID } });
    await expect(api.round(ID)).resolves.toBeNull();
    expect(requests[3].path).toBe(`https://api.example/api/twin-prechat/rounds/${ID}`);
  });

  it('a 404 is not_found (the block is hidden), a bad cap is refused before asking', async () => {
    const { api, requests } = client(() => ({ status: 404, headers: {}, body: null }));
    await expect(api.round(ID)).rejects.toMatchObject({ failure: 'not_found' });
    await expect(api.saveProfile({ dailyCap: 31 })).rejects.toMatchObject({ failure: 'invalid' });
    expect(requests).toHaveLength(1);
  });
});

describe('A5 twins talk first: page helpers', () => {
  it('the daily cap is empty (30) or a whole number 0 to 30, checked before asking', () => {
    const form = twinPrechatFormFrom(PROFILE as never);
    expect(twinPrechatSavePatch({ ...form, dailyCap: '' }, PROFILE as never)).toEqual({ ok: true, patch: { initiatorOptIn: true, responderOptIn: false, dailyCap: null } });
    expect(twinPrechatSavePatch({ ...form, dailyCap: ' 0 ' }, PROFILE as never)).toMatchObject({ ok: true, patch: { dailyCap: 0 } });
    expect(twinPrechatSavePatch({ ...form, dailyCap: '30' }, PROFILE as never)).toMatchObject({ ok: true, patch: { dailyCap: 30 } });
    for (const bad of ['31', '2.5', '-1', 'abc']) expect(twinPrechatSavePatch({ ...form, dailyCap: bad }, PROFILE as never)).toMatchObject({ ok: false, error: { id: 'cap', words: [TWIN_PRECHAT_WORDS.badCap] } });
  });

  it('a slot is written in Singapore time whatever the phone’s zone', () => {
    const slot = { startAt: '2026-11-24T06:00:00.000Z', endAt: '2026-11-24T07:30:00.000Z' };
    expect(twinPrechatSlotText(slot, 'zh')).toBe('11月24日 周二 14:00–15:30');
    expect(twinPrechatSlotText(slot, 'en')).toBe('Tue, 24 Nov 14:00–15:30');
    expect(twinPrechatSlotText({ startAt: '2026-11-24T15:00:00.000Z', endAt: '2026-11-24T17:00:00.000Z' }, 'zh')).toBe('11月24日 周二 23:00 – 11月25日 周三 01:00');
  });

  it('the card form reads a saved card back, and sends the card only when it changed', () => {
    const card = {
      v: 'agentrix.twin-prechat-card.v0' as const,
      entries: [
        { category: 'education' as const, takes: true, regions: ['online' as const], text: '线上数学、物理都接' },
        { category: 'moving' as const, takes: false, regions: [], text: '不做搬运' },
      ],
      conditions: [{ ref: 'pets', text: '家里有宠物可以上门' }],
    };
    const profile = { ...PROFILE, card, cardRev: 2 } as never;
    const form = twinPrechatFormFrom(profile);
    expect(form.entries.education).toEqual({ choice: 'takes', regions: ['online'], text: '线上数学、物理都接' });
    expect(form.entries.moving.choice).toBe('declines');
    expect(form.entries.tech.choice).toBe('unset');
    expect(form.conditions).toEqual([{ key: 0, ref: 'pets', text: '家里有宠物可以上门' }]);
    expect(twinPrechatCardFrom(form).card).toEqual(card);
    // Unchanged: no card in the patch (no new version). Changed: the whole card.
    expect(twinPrechatSavePatch(form, profile)).toEqual({ ok: true, patch: { initiatorOptIn: true, responderOptIn: false, dailyCap: null } });
    const changed = { ...form, entries: { ...form.entries, tech: { choice: 'takes' as const, regions: [], text: '做小程序' } } };
    const patch = twinPrechatSavePatch(changed, profile);
    expect(patch.ok).toBe(true);
    expect((patch as { patch: { card: { entries: { category: string }[] } } }).patch.card.entries.map((e) => e.category)).toEqual(['education', 'tech', 'moving']);
    // Everything blank clears the card.
    const blank = twinPrechatFormFrom({ ...PROFILE } as never);
    expect(twinPrechatSavePatch(blank, profile)).toMatchObject({ ok: true, patch: { card: null } });
    // A declined kind keeps no areas.
    const declined = { ...form, entries: { ...form.entries, education: { choice: 'declines' as const, regions: ['online' as const], text: '不接了' } } };
    expect(twinPrechatCardFrom(declined).card?.entries[0]).toEqual({ category: 'education', takes: false, regions: [], text: '不接了' });
  });

  it('a wrong field is named: the empty sentence, a price, a bad or repeated code', () => {
    const form = twinPrechatFormFrom(PROFILE as never);
    const empty = { ...form, entries: { ...form.entries, design: { choice: 'takes' as const, regions: [], text: '  ' } } };
    expect(twinPrechatSavePatch(empty, PROFILE as never)).toMatchObject({ ok: false, error: { id: 'entry:design:text', words: [TWIN_PRECHAT_WORDS.needText], where: { zh: '设计与创意' } } });
    const money = { ...form, entries: { ...form.entries, design: { choice: 'takes' as const, regions: [], text: '一张海报 500 元' } } };
    const moneyError = twinPrechatSavePatch(money, PROFILE as never);
    expect(moneyError).toMatchObject({ ok: false, error: { id: 'entry:design:text' } });
    expect((moneyError as { error: { words: unknown[] } }).error.words).toContainEqual(TWIN_PRECHAT_VIOLATION_WORDS.money);
    const badRef = { ...form, conditions: [{ key: 7, ref: 'Pets!', text: '可以' }] };
    expect(twinPrechatSavePatch(badRef, PROFILE as never)).toMatchObject({ ok: false, error: { id: 'condition:7:ref', words: [TWIN_PRECHAT_WORDS.badRef], where: { zh: '条件 1' } } });
    const twice = { ...form, conditions: [{ key: 1, ref: 'pets', text: '可以' }, { key: 2, ref: 'pets', text: '也可以' }] };
    expect(twinPrechatSavePatch(twice, PROFILE as never)).toMatchObject({ ok: false, error: { id: 'condition:2:ref', where: { zh: '条件 2' } } });
    // A row left completely empty is not a condition.
    const emptyRow = { ...form, conditions: [{ key: 3, ref: ' ', text: '' }] };
    expect(twinPrechatSavePatch(emptyRow, PROFILE as never)).toEqual({ ok: true, patch: { initiatorOptIn: true, responderOptIn: false, dailyCap: null } });
  });

  it('is on only for "1" and only inside a referrals build', () => {
    expect(isTwinPrechatMobileEnabled('1')).toBe(true);
    expect(isTwinPrechatMobileEnabled(undefined)).toBe(false);
    expect(read('src/services/twinPrechat.ts')).toContain('INTRODUCTIONS_ENABLED && isTwinPrechatMobileEnabled(process.env.EXPO_PUBLIC_TWIN_PRECHAT)');
  });
});

describe('A5 twins talk first: wiring', () => {
  it('the settings page is registered only with the switch, and opened from 转介 and the approval card', () => {
    const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    const referrals = read('src/screens/four-zone/TwinReferralsScreen.tsx');
    const block = read('src/screens/four-zone/TwinPrechatApprovalBlock.tsx');
    expect(nav).toMatch(/TWIN_PRECHAT_ENABLED \? \(\s*<TwinStack\.Screen name="TwinPrechatSettings" component=\{TwinPrechatSettingsScreen\}/);
    expect(referrals).toContain("{item.status === 'c_consented' && TWIN_PRECHAT_ENABLED ? <TwinPrechatApprovalBlock introductionId={item.id} peerName={item.b.displayName} /> : null}");
    expect(referrals).toContain("navigation.navigate('TwinPrechatSettings')");
    expect(block).toContain("navigation.navigate('TwinPrechatSettings')");
    // C-121: the staging previews and the formal build/mobile-release-film-* builds.
    expect(read('.github/workflows/build-apk.yml')).toContain("EXPO_PUBLIC_TWIN_PRECHAT: ${{ (startsWith(github.ref_name, 'build/mobile-four-zone-staging-') || startsWith(github.ref_name, 'build/mobile-release-film-')) && '1' || '' }}");
  });

  it('the settings page saves what twinPrechatSavePatch built, and keeps the form while the owner edits it', () => {
    const page = read('src/screens/four-zone/TwinPrechatSettingsScreen.tsx');
    expect(page).toContain('const built = twinPrechatSavePatch(form, base);');
    expect(page).toContain('.saveProfile(built.patch)');
    expect(page).toContain('staleTime: Infinity');
    for (const category of ['education', 'tech', 'moving']) expect(page).not.toContain(`'${category}'`);
    expect(page).toContain('TWIN_PRECHAT_CARD_CATEGORIES_V0.map((category) =>');
  });
});
