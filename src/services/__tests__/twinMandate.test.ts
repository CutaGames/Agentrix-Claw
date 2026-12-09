/**
 * REQ-backend-033 (2026-09-29) — 分身的代表范围 on the phone: read the mandate, narrow or revoke it,
 * and (O-16, 1.5.4) widen it with the web's preview + confirm + recent sign-in. Granting stays on the web.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { classifyMandateChangeV1, type RepresentationMandateV1 } from '../../../shared/types/representation-mandate';
import {
  availableTwinMandateNarrowings,
  availableTwinMandateWidenings,
  describeTwinMandateLimits,
  narrowTwinMandate,
  planTwinMandateNarrowing,
  planTwinMandateWidening,
  previewTwinMandateWidening,
  readTwinMandate,
  revokeTwinMandate,
  twinMandatePath,
  widenOutcomeWords,
  widenTwinMandate,
} from '../twinMandate';

const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const BASE = 'https://api.example.test/api';
const NOW = Date.parse('2026-09-29T08:00:00.000Z');
const base = { baseUrl: BASE, token: 'tok' };
type Route = { status: number; body: unknown } | 'throw';

function transport(routes: Record<string, Route>): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      const route = routes[`${request.method} ${request.path.replace(BASE, '')}`];
      if (!route) return { status: 599, headers: {}, body: undefined };
      if (route === 'throw') throw new Error('offline');
      return { status: route.status, headers: {}, body: route.body };
    },
  };
}

const mandate = (terms: Partial<RepresentationMandateV1['terms']> = {}, status: RepresentationMandateV1['status'] = 'active'): RepresentationMandateV1 => ({
  schemaVersion: 'agentrix.representation-mandate.v0',
  agentAccountId: AGENT,
  grantRef: 'grant-1',
  grantVersion: 3,
  status,
  revocationEpoch: 1,
  terms: {
    actions: ['answer', 'lead', 'paid_answer'],
    modes: ['text', 'voice'],
    audiences: ['public', 'agent'],
    channels: ['web', 'a2a'],
    topics: ['course'],
    dataClasses: ['public_facet'],
    collectionCeiling: { perOrder: { amountMinor: '5000', currency: 'SGD', decimals: 2 } },
    validFrom: '2026-09-01T00:00:00.000Z',
    handoffContactRefs: [],
    ...terms,
  },
});
const tightenReceipt = { v: 'agentrix.visibility.v1', objectKind: 'representation_mandate', objectRef: AGENT, tier: 'tighten', operations: ['mandate_narrow'], confirmedBy: 'none', previewDigest: null, at: '2026-09-29T08:00:00.000Z' };
const GET = `GET ${twinMandatePath('get', AGENT)}`;
const PUT = `PUT ${twinMandatePath('put', AGENT)}`;
const REVOKE = `POST ${twinMandatePath('revoke', AGENT)}`;

describe('paths', () => {
  it('drop the /api prefix of the contract routes', () => {
    expect(twinMandatePath('get', AGENT)).toBe(`/agent-accounts/${AGENT}/twin/mandate`);
    expect(twinMandatePath('revoke', AGENT)).toBe(`/agent-accounts/${AGENT}/twin/mandate/revoke`);
  });
});

describe('planTwinMandateNarrowing: only pure tightening leaves the phone', () => {
  it('dropping an action is a narrowing; dropping the last collecting action also drops the ceiling', () => {
    const plan = planTwinMandateNarrowing(mandate(), { kind: 'remove_action', action: 'paid_answer' }, NOW);
    expect(plan).toMatchObject({ ok: true });
    if (!plan.ok) return;
    expect(plan.terms.actions).toEqual(['answer', 'lead']);
    expect(plan.terms).not.toHaveProperty('collectionCeiling');
    expect(classifyMandateChangeV1(mandate().terms, plan.terms).tier).toBe('tighten');
  });

  it('never removes the last item (that is a revoke) or something that is not there', () => {
    expect(planTwinMandateNarrowing(mandate({ channels: ['web'] }), { kind: 'remove_channel', channel: 'web' }, NOW)).toEqual({ ok: false, reason: 'last_item' });
    expect(planTwinMandateNarrowing(mandate(), { kind: 'remove_channel', channel: 'wechat_h5' }, NOW)).toEqual({ ok: false, reason: 'not_present' });
  });

  it('"end in 7 days" only when it is earlier than the current end', () => {
    const plan = planTwinMandateNarrowing(mandate(), { kind: 'end_within_7d' }, NOW);
    expect(plan).toMatchObject({ ok: true, terms: { validUntil: '2026-10-06T08:00:00.000Z' } });
    expect(planTwinMandateNarrowing(mandate({ validUntil: '2026-10-01T00:00:00.000Z' }), { kind: 'end_within_7d' }, NOW)).toEqual({ ok: false, reason: 'not_a_narrowing' });
  });

  it('nothing for a mandate that is not in effect', () => {
    expect(planTwinMandateNarrowing(mandate({}, 'revoked'), { kind: 'remove_mode', mode: 'voice' }, NOW)).toEqual({ ok: false, reason: 'not_active' });
    expect(availableTwinMandateNarrowings(mandate({}, 'revoked'), NOW)).toEqual([]);
  });

  it('every offered option is a narrowing by the contract classifier', () => {
    const current = mandate();
    const options = availableTwinMandateNarrowings(current, NOW);
    expect(options.length).toBeGreaterThan(5);
    for (const option of options) {
      const plan = planTwinMandateNarrowing(current, option, NOW);
      expect(plan.ok).toBe(true);
      if (plan.ok) expect(classifyMandateChangeV1(current.terms, plan.terms)).toEqual({ tier: 'tighten', widened: [] });
    }
    // The phone never offers adding anything or clearing the topic list (empty topics = every topic).
    expect(options.map((o) => o.kind)).not.toContain('add_action');
    expect(JSON.stringify(options)).not.toContain('topic');
  });
});

describe('readTwinMandate', () => {
  it('reads a mandate, and none', async () => {
    expect(await readTwinMandate(AGENT, { ...base, transport: transport({ [GET]: { status: 200, body: { success: true, data: { mandate: mandate() } } } }) })).toEqual({ kind: 'ready', mandate: mandate() });
    expect(await readTwinMandate(AGENT, { ...base, transport: transport({ [GET]: { status: 200, body: { success: true, data: { mandate: null } } } }) })).toEqual({ kind: 'ready', mandate: null });
  });

  it('flags off, not the owner, malformed terms and a network error are all honest states', async () => {
    const run = (route: Route) => readTwinMandate(AGENT, { ...base, transport: transport({ [GET]: route }) });
    expect(await run({ status: 503, body: { code: 'REPRESENTATION_MANDATE_UNAVAILABLE' } })).toEqual({ kind: 'unavailable', reason: 'not_enabled' });
    expect(await run({ status: 404, body: {} })).toEqual({ kind: 'unavailable', reason: 'not_found' });
    expect(await run({ status: 200, body: { success: true, data: { mandate: { ...mandate(), terms: { ...mandate().terms, actions: [] } } } } })).toMatchObject({ kind: 'error', reason: 'response_malformed' });
    expect(await run('throw')).toMatchObject({ kind: 'error', reason: 'network', retryable: true });
    expect(await readTwinMandate('../not/an/id', { ...base, transport: transport({}) })).toEqual({ kind: 'unavailable', reason: 'agent_account_required' });
  });
});

describe('narrowTwinMandate and revokeTwinMandate', () => {
  it('sends the narrowed terms with no preview digest and accepts only a tightening receipt', async () => {
    const t = transport({ [PUT]: { status: 200, body: { success: true, data: { mandate: mandate({ actions: ['answer', 'lead'], collectionCeiling: undefined }), receipt: tightenReceipt } } } });
    const next = mandate();
    delete (next.terms as Partial<RepresentationMandateV1['terms']>).collectionCeiling;
    const outcome = await narrowTwinMandate(AGENT, mandate(), { kind: 'remove_action', action: 'paid_answer' }, { ...base, transport: t, nowMs: NOW });
    expect(outcome.kind).toBe('done');
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].body).toEqual({ terms: expect.objectContaining({ actions: ['answer', 'lead'] }) });
    expect(JSON.stringify(t.calls[0].body)).not.toContain('previewDigest');
  });

  it('a refused plan sends nothing', async () => {
    const t = transport({});
    expect(await narrowTwinMandate(AGENT, mandate({ modes: ['text'] }), { kind: 'remove_mode', mode: 'text' }, { ...base, transport: t })).toEqual({ kind: 'blocked', reason: 'last_item' });
    expect(t.calls).toHaveLength(0);
  });

  it('a loosening receipt, 428/403 and 409 never count as done', async () => {
    const run = (route: Route) => narrowTwinMandate(AGENT, mandate(), { kind: 'remove_mode', mode: 'voice' }, { ...base, transport: transport({ [PUT]: route }) });
    expect(await run({ status: 200, body: { success: true, data: { mandate: mandate(), receipt: { ...tightenReceipt, tier: 'loosen' } } } })).toEqual({ kind: 'failed', reason: 'receipt_not_tighten', retryable: false });
    expect(await run({ status: 428, body: { code: 'VISIBILITY_PREVIEW_REQUIRED' } })).toEqual({ kind: 'needs_web' });
    expect(await run({ status: 403, body: { code: 'STEP_UP_REQUIRED' } })).toEqual({ kind: 'needs_web' });
    expect(await run({ status: 409, body: { code: 'REPRESENTATION_MANDATE_CONFLICT' } })).toEqual({ kind: 'conflict' });
    expect(await run({ status: 503, body: { code: 'REPRESENTATION_MANDATE_UNAVAILABLE' } })).toEqual({ kind: 'failed', reason: 'not_enabled', retryable: false });
  });

  it('revoke posts to the revoke route and needs a tightening receipt', async () => {
    const t = transport({ [REVOKE]: { status: 200, body: { success: true, data: { receipt: { ...tightenReceipt, operations: ['mandate_revoke'] } } } } });
    expect(await revokeTwinMandate(AGENT, { ...base, transport: t })).toEqual({ kind: 'done', mandate: null });
    expect(t.calls[0].method).toBe('POST');
    expect(await revokeTwinMandate(AGENT, { baseUrl: BASE, transport: transport({}) })).toEqual({ kind: 'blocked', reason: 'authentication_required' });
  });
});

describe('O-16: widening on the phone, the web steps (preview → 确认扩大 → write with that digest → recent sign-in)', () => {
  const DIGEST = `sha256:${'a'.repeat(64)}`;
  const PREVIEW = `POST ${twinMandatePath('preview', AGENT)}`;
  const visibility = { v: 'agentrix.visibility.v1', objectKind: 'representation_mandate', tier: 'loosen', operations: ['mandate_widen'], previewDigest: DIGEST, requiresStepUp: true };
  const loosenReceipt = { ...tightenReceipt, tier: 'loosen', operations: ['mandate_widen'], confirmedBy: 'recent_sign_in', previewDigest: DIGEST };
  const friends = () => mandate({ actions: ['answer', 'lead'], audiences: ['public'], channels: ['web'], topics: ['course'], collectionCeiling: undefined, validUntil: '2026-12-01T00:00:00.000Z' });

  it('offers only widenings the contract classifies as loosening, never money or answer modes', () => {
    const current = friends();
    const options = availableTwinMandateWidenings(current);
    expect(options).toEqual(
      expect.arrayContaining([
        { kind: 'add_action', action: 'appointment' },
        { kind: 'add_action', action: 'handoff' },
        { kind: 'add_audience', audience: 'agent' },
        { kind: 'add_channel', channel: 'a2a' },
        { kind: 'all_topics' },
        { kind: 'no_end_date' },
      ]),
    );
    for (const option of options) {
      const plan = planTwinMandateWidening(current, option);
      expect(plan.ok).toBe(true);
      if (plan.ok) expect(classifyMandateChangeV1(current.terms, plan.terms).tier).toBe('loosen');
    }
    expect(JSON.stringify(options)).not.toMatch(/paid_answer|deposit|voice|avatar/);
    // Hand-over gets its one place, the owner's inbox.
    const handoff = planTwinMandateWidening(current, { kind: 'add_action', action: 'handoff' });
    expect(handoff).toMatchObject({ ok: true, terms: { handoffContactRefs: ['inbox:owner'] } });
    expect(availableTwinMandateWidenings(mandate({}, 'revoked'))).toEqual([]);
    expect(planTwinMandateWidening(current, { kind: 'add_audience', audience: 'public' })).toEqual({ ok: false, reason: 'already' });
  });

  it('the preview writes nothing; a write goes out only after it, with exactly its terms and digest', async () => {
    const t = transport({
      [PREVIEW]: { status: 200, body: { success: true, data: { tier: 'loosen', widened: ['audiences'], visibility } } },
      [PUT]: { status: 200, body: { success: true, data: { mandate: friends(), receipt: loosenReceipt } } },
    });
    const preview = await previewTwinMandateWidening(AGENT, friends(), { kind: 'add_audience', audience: 'agent' }, { ...base, transport: t });
    expect(preview.kind).toBe('preview');
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ method: 'POST', body: { terms: expect.objectContaining({ audiences: ['public', 'agent'] }) } });
    if (preview.kind !== 'preview') return;
    expect(preview.preview).toMatchObject({ widened: ['audiences'], previewDigest: DIGEST, requiresStepUp: true });
    const done = await widenTwinMandate(AGENT, preview.preview, { ...base, transport: t, stepUp: null });
    expect(done).toMatchObject({ kind: 'done', steppedUp: false });
    expect(t.calls).toHaveLength(2);
    expect(t.calls[1]).toMatchObject({ method: 'PUT', body: { terms: preview.preview.terms, previewDigest: DIGEST } });
  });

  it('a server that says "not a widening" or answers oddly gets nothing to confirm', async () => {
    const run = (route: Route) => previewTwinMandateWidening(AGENT, friends(), { kind: 'all_topics' }, { ...base, transport: transport({ [PREVIEW]: route }) });
    expect(await run({ status: 200, body: { success: true, data: { tier: 'tighten', widened: [], visibility: { ...visibility, tier: 'tighten' } } } })).toEqual({ kind: 'not_a_widening' });
    expect(await run({ status: 200, body: { success: true, data: { tier: 'loosen', widened: ['topics'], visibility: { ...visibility, previewDigest: 'nope' } } } })).toMatchObject({ kind: 'failed', reason: 'response_malformed' });
    expect(await run({ status: 404, body: {} })).toMatchObject({ kind: 'failed', reason: 'http_404' });
    const none = transport({});
    expect(await previewTwinMandateWidening('../x', friends(), { kind: 'all_topics' }, { ...base, transport: none })).toEqual({ kind: 'blocked', reason: 'agent_account_required' });
    expect(await previewTwinMandateWidening(AGENT, friends(), { kind: 'add_audience', audience: 'public' }, { ...base, transport: none })).toEqual({ kind: 'blocked', reason: 'already' });
    expect(none.calls).toHaveLength(0);
  });

  it('a recent sign-in the phone cannot give stops at one request; changed, refused and tightening receipts are never done', async () => {
    const preview = { terms: { ...friends().terms, audiences: ['public', 'agent'] as RepresentationMandateV1['terms']['audiences'] }, widened: ['audiences'], previewDigest: DIGEST, requiresStepUp: true };
    const once = (route: Route) => {
      const t = transport({ [PUT]: route });
      return widenTwinMandate(AGENT, preview, { ...base, transport: t, stepUp: null }).then((outcome) => ({ outcome, calls: t.calls.length }));
    };
    expect(await once({ status: 403, body: { code: 'STEP_UP_REQUIRED', reasonCode: 'recent_sign_in_required' } })).toEqual({ outcome: { kind: 'needs_sign_in', reason: 'no_phone_key' }, calls: 1 });
    expect(await once({ status: 409, body: { code: 'REPRESENTATION_MANDATE_CONFLICT' } })).toEqual({ outcome: { kind: 'changed' }, calls: 1 });
    expect(await once({ status: 428, body: { code: 'VISIBILITY_PREVIEW_REQUIRED' } })).toEqual({ outcome: { kind: 'changed' }, calls: 1 });
    expect(await once({ status: 404, body: {} })).toEqual({ outcome: { kind: 'failed', reason: 'http_404', retryable: false }, calls: 1 });
    expect(await once({ status: 200, body: { success: true, data: { mandate: friends(), receipt: tightenReceipt } } })).toEqual({ outcome: { kind: 'failed', reason: 'receipt_not_loosen', retryable: false }, calls: 1 });
    expect(await once('throw')).toEqual({ outcome: { kind: 'failed', reason: 'network', retryable: true }, calls: 1 });
    // A preview without a well-formed digest is never written.
    const t = transport({});
    expect(await widenTwinMandate(AGENT, { ...preview, previewDigest: '' }, { ...base, transport: t })).toEqual({ kind: 'changed' });
    expect(t.calls).toHaveLength(0);
  });

  it('the words say what happened, in Chinese without English; the section confirms before writing and links the web status page', () => {
    for (const outcome of [
      { kind: 'done', mandate: null, steppedUp: false },
      { kind: 'changed' },
      { kind: 'needs_sign_in', reason: 'no_phone_key' },
      { kind: 'needs_sign_in', reason: 'refused' },
      { kind: 'step_up_failed', result: { kind: 'cancelled' } },
      { kind: 'failed', reason: 'x', retryable: true },
    ] as const) {
      const words = widenOutcomeWords(outcome as never);
      expect(words.zh.length).toBeGreaterThan(0);
      expect(words.zh).not.toMatch(/[A-Za-z]{2,}/);
    }
    expect(widenOutcomeWords({ kind: 'needs_sign_in', reason: 'no_phone_key' }).zh).toContain('10 分钟');
    const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinMandateSection.tsx'), 'utf8');
    // The write is only reachable from the confirm box, which only exists with a server preview.
    expect(screen.match(/widen\.mutate\(/g)).toHaveLength(1);
    expect(screen.indexOf('widen.mutate(widenPending.preview)')).toBeGreaterThan(screen.indexOf('{widenPending ? ('));
    expect(screen).toContain('testID="twin-mandate-confirm-widen"');
    expect(screen).toContain('getTwinStatusWebUrl(agentAccountId || null)');
    // 「Agent」 is the product's own word on every Chinese page; nothing else in English.
    for (const zh of screen.match(/zh: '[^']*'/g) ?? []) expect(zh.slice(4).replace(/Agent/g, '')).not.toMatch(/[A-Za-z]{2,}/);
  });
});

describe('limits summary (read-only)', () => {
  it('shows the collection cap exactly, the topics and how many hand-off contacts, never their content', () => {
    const limits = describeTwinMandateLimits(mandate({ handoffContactRefs: ['inbox:owner'] }));
    expect(limits).toEqual({
      perOrder: '50.00 SGD',
      perDay: null,
      collects: true,
      topics: ['course'],
      handoffContacts: 1,
      handoffToOwnerInbox: true,
      validFrom: '2026-09-01T00:00:00.000Z',
      validUntil: null,
    });
    expect(JSON.stringify(limits)).not.toContain('inbox:owner');
    expect(describeTwinMandateLimits(mandate({ collectionCeiling: { perOrder: { amountMinor: '5000', currency: 'SGD', decimals: 2 }, perDay: { amountMinor: '20000', currency: 'SGD', decimals: 2 } } })).perDay).toBe('200.00 SGD');
  });

  it('no paid actions (or no cap) reads as "collects no money", and an empty topic list means every published topic', () => {
    const none = describeTwinMandateLimits(mandate({ actions: ['answer', 'lead'], topics: [] }));
    expect(none).toMatchObject({ perOrder: null, perDay: null, collects: false, topics: [], handoffContacts: 0, handoffToOwnerInbox: false });
    // A cap left over without paid actions is not shown as money the twin may collect.
    expect(describeTwinMandateLimits(mandate({ actions: ['answer'] })).perOrder).toBeNull();
  });
});
