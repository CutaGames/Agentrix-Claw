/**
 * 人人都有分身 v1 on the phone, the writing half (twinEveryoneEdit.ts; owner 11-21「手机做全」): 补充 / 复核 / 公开 send
 * the same requests as the Web home, refuse on the phone what the server would refuse as malformed, and never publish
 * without the digest of what the owner was shown.
 */
import { describe, it, expect, jest } from '@jest/globals';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { DIGITAL_TWIN_SCHEMA_VERSION, computeTwinAnswerDecisionDigestV1, type TwinAnswerDecisionV1 } from '../../../shared/types/digital-twin';
import { computeTwinAnswerOutputDigestV1, stripTwinCitationMarkersForDisplayV1, type TwinAnswerOutputV1 } from '../../../shared/types/digital-twin-answer';
import { computeDigest } from '../../../shared/types/trust-loop-primitives';
import {
  TWIN_EVERYONE_PREVIEW_CHANGED_COPY,
  addTwinEveryoneNote,
  answerTwinEveryoneQuestion,
  askTwinEveryone,
  previewTwinEveryonePublish,
  publishTwinEveryone,
  readTwinEveryoneCommand,
  removeTwinEveryoneAnswer,
  removeTwinEveryoneNote,
  setTwinEveryoneBoundaries,
  setTwinEveryoneIntro,
  skipTwinEveryoneQuestion,
  twinEveryoneIdentityCopy,
  twinEveryoneKnowledgePercent,
  twinEveryoneProblemCopy,
  twinEveryoneTwin,
  unpublishTwinEveryone,
  type TwinEveryoneEditProblem,
  type TwinEveryoneIdentityProblem,
  type TwinEveryonePublishPreview,
} from '../twinEveryoneEdit';

const BASE = 'https://api.example.test/api';
const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const Q = `?agentAccountId=${AGENT}`;
const base = { baseUrl: BASE, token: 'tok' };
const DIGEST = `sha256:${'a'.repeat(64)}`;
const NOTE_ID = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const REVIEW_REF = 'rev_0123456789abcdef';
const NOW = '2026-11-21T12:00:00.000Z';

type Answer = { status: number; body?: unknown };
/** One answer, or the answers to successive calls (the last one repeats), or a dropped connection. */
type Route = Answer | Answer[] | 'throw';

function transport(routes: Record<string, Route>): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  const served: Record<string, number> = {};
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      const key = `${request.method} ${request.path.replace(BASE, '')}`;
      const route = routes[key];
      if (!route) return { status: 599, headers: {}, body: undefined };
      if (route === 'throw') throw new Error('offline');
      const answer = Array.isArray(route) ? route[Math.min(served[key] ?? 0, route.length - 1)] : route;
      served[key] = (served[key] ?? 0) + 1;
      return { status: answer.status, headers: {}, body: answer.body };
    },
  };
}

const readyHome = {
  schemaVersion: 1,
  status: 'ready',
  twin: {
    agentAccountId: AGENT,
    profileState: 'ready_private',
    stopped: false,
    displayName: '小周',
    intro: '',
    knowledge: { points: 0, level: 0, hasIntro: false, answeredQuestions: 0, notes: 0, linkedImports: 0 },
    nextQuestion: null,
    answers: [],
    notes: [],
    boundaries: [],
    pendingQuestions: [],
    publicCard: { state: 'private', displayName: null, shareRoute: null, visitorAnswersLast24h: 0, visitorDailyCap: 30, canPublish: true },
    proSettingsRoute: `/agents/${AGENT}/twin?view=pro`,
  },
};

const published = {
  ...readyHome,
  twin: {
    ...readyHome.twin,
    publicCard: { state: 'published', displayName: '小周', shareRoute: `/share/agent/${AGENT}`, visitorAnswersLast24h: 3, visitorDailyCap: 30, canPublish: true },
  },
};

const enveloped = (status: 'applied' | 'replayed', value: unknown): Answer => ({
  status: 200,
  body: { success: true, data: { status, value, operationRef: { kind: 'operation', id: 'op' } } },
});
const applied = (home: unknown = readyHome): Answer => enveloped('applied', home);
const rejected = (reasonCode: string, blockedBy?: string): Answer => ({
  status: 200,
  body: { success: true, data: { status: 'rejected', reasonCode, retryable: false, ...(blockedBy ? { blockedBy } : {}) } },
});

function decision(overrides: Partial<TwinAnswerDecisionV1> = {}): TwinAnswerDecisionV1 {
  const body: Omit<TwinAnswerDecisionV1, 'decisionDigest'> = {
    schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION,
    decisionRef: { kind: 'answer_decision', id: 'd-1' },
    profileRef: { kind: 'digital_twin_profile', id: 'p-1' },
    facet: 'private',
    threadRef: { kind: 'thread', id: 't-1' },
    answerClass: 'confirmed',
    sourceRefs: [{ kind: 'canonical_item', id: 'm1' }],
    requiresHumanHandoff: false,
    policyVersion: 'twin-answer-policy/v0;interim_seed_policy@0',
    requestDigest: computeDigest({ q: 1 }),
    createdAt: NOW,
    ...overrides,
  };
  return { ...body, decisionDigest: computeTwinAnswerDecisionDigestV1(body) };
}

function output(): TwinAnswerOutputV1 {
  const d = decision();
  const text = '周末不接咨询，工作日可以 [S1]。';
  return {
    schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION,
    decision: d,
    turnRef: { kind: 'turn', id: 'turn-1' },
    text,
    marker: d.answerClass,
    sources: [{ canonicalId: 'm1', kind: 'memory', excerpt: '周末不接咨询。', sourceItemRef: 's1' }],
    unsupportedSentences: [],
    handoff: [],
    model: { provider: 'fixture', modelUsed: 'f', byo: false },
    outputDigest: computeTwinAnswerOutputDigestV1({ decisionDigest: d.decisionDigest, text }),
  };
}

// The same shapes as deviceKeyStepUp.test.ts.
const PHONE = 'android:3f2a9c';
const START = { schemaVersion: 1, stepUpRef: `stu_${'a'.repeat(32)}`, method: 'device_key', expiresAt: '2026-10-07T10:00:00.000Z', challenge: 'Q2hhbGxlbmdl', deviceIds: [PHONE] };
const FINISH = { schemaVersion: 1, accessToken: 'fresh-token', tokenType: 'Bearer', authIssuedAt: 1791370000, recentSignInValidSeconds: 600 };
const STEP_UP_403: Answer = { status: 403, body: { code: 'STEP_UP_REQUIRED', reasonCode: 'recent_sign_in_required' } };
const PUBLISH = `POST /v1/me/twin/public${Q}`;
const PREVIEW: TwinEveryonePublishPreview = { displayName: '小周', previewDigest: DIGEST, requiresStepUp: true };
const isPublish = (request: HttpRequestV1) => request.path.includes('/v1/me/twin/public');

function phoneKey(t: HttpTransportV1, over: Partial<{ deviceId: string | null; sign: (message: string) => Promise<string>; onToken: (accessToken: string) => Promise<void> }> = {}) {
  return {
    transport: t,
    baseUrl: BASE,
    token: 'old-token',
    deviceId: over.deviceId === undefined ? PHONE : over.deviceId,
    sign: over.sign ?? (async () => 'S'.repeat(86)),
    onToken: over.onToken ?? (async () => undefined),
  };
}

describe('twinEveryoneEdit · 补充', () => {
  it('intro: sends the cleaned sentence for the right Agent and returns the whole new home', async () => {
    const next = { ...readyHome, twin: { ...readyHome.twin, intro: '做课程设计的 顾问', knowledge: { ...readyHome.twin.knowledge, points: 2, level: 1, hasIntro: true } } };
    const t = transport({ [`PUT /v1/me/twin/intro${Q}`]: applied(next) });
    const input = { ...base, transport: t };
    expect(await setTwinEveryoneIntro(AGENT, '  做课程设计的   顾问 ', input)).toEqual({ kind: 'done', home: next, replayed: false });
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, intro: '做课程设计的 顾问' });
    expect(t.calls[0].headers?.Authorization).toBe('Bearer tok');
    expect(t.calls[0].headers?.['X-Agentrix-Surface']).toBe('mobile');
    expect(t.calls[0].headers?.['Idempotency-Key']).toBeUndefined();
    await setTwinEveryoneIntro(AGENT, '', input);
    expect(t.calls[1].body).toEqual({ schemaVersion: 1, intro: '' });
  });

  it('one question at a time: answer, skip and remove carry an Idempotency-Key of at most 120 characters', async () => {
    const t = transport({ [`POST /v1/me/twin/answers${Q}`]: applied() });
    const input = { ...base, transport: t };
    expect((await answerTwinEveryoneQuestion(AGENT, { questionId: 'q01', text: ' 我做课程设计咨询。 ', facet: 'public', language: 'zh-CN' }, 'k'.repeat(200), input)).kind).toBe('done');
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, questionId: 'q01', text: '我做课程设计咨询。', facet: 'public', language: 'zh-CN' });
    expect(t.calls[0].headers?.['Idempotency-Key']).toBe('k'.repeat(120));
    await skipTwinEveryoneQuestion(AGENT, 'q05', 'k2', input);
    expect(t.calls[1].body).toEqual({ schemaVersion: 1, questionId: 'q05', skipped: true });
    await removeTwinEveryoneAnswer(AGENT, 'q01', 'k3', input);
    expect(t.calls[2].body).toEqual({ schemaVersion: 1, questionId: 'q01', remove: true });
    await skipTwinEveryoneQuestion(AGENT, 'q06', undefined, input);
    expect(t.calls[3].headers?.['Idempotency-Key']).toMatch(/^twin-everyone-mobile:/);
  });

  it('notes: a note can answer a visitor\'s pending question (复核); a note can be deleted', async () => {
    const withNote = { ...readyHome, twin: { ...readyHome.twin, notes: [{ noteId: NOTE_ID, text: '周末不接咨询。', facet: 'public', createdAt: NOW }] } };
    const t = transport({ [`POST /v1/me/twin/notes${Q}`]: applied(withNote), [`DELETE /v1/me/twin/notes/${NOTE_ID}${Q}`]: applied() });
    const input = { ...base, transport: t };
    expect(await addTwinEveryoneNote(AGENT, { text: ' 周末不接咨询。 ', reviewRef: REVIEW_REF }, 'note-1', input)).toEqual({ kind: 'done', home: withNote, replayed: false });
    // No facet: the server makes the answer to a visitor's question public.
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, text: '周末不接咨询。', reviewRef: REVIEW_REF });
    expect(t.calls[0].headers?.['Idempotency-Key']).toBe('note-1');
    await addTwinEveryoneNote(AGENT, { text: '我对花生过敏。', facet: 'private' }, 'note-2', input);
    expect(t.calls[1].body).toEqual({ schemaVersion: 1, text: '我对花生过敏。', facet: 'private' });
    expect((await removeTwinEveryoneNote(AGENT, NOTE_ID, input)).kind).toBe('done');
    expect(t.calls[2].method).toBe('DELETE');
    expect(t.calls[2].body).toBeUndefined();
    expect(t.calls[2].headers?.['Content-Type']).toBeUndefined();
  });

  it('never-answer topics: the whole list is sent, cleaned and without repeats', async () => {
    const t = transport({ [`PUT /v1/me/twin/boundaries${Q}`]: applied() });
    await setTwinEveryoneBoundaries(AGENT, ['  家庭  住址 ', '收入', '收入', '   '], { ...base, transport: t });
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, boundaries: ['家庭 住址', '收入'] });
  });

  it('private ask: the answer says how the twin got there; citation markers are removed for display only', async () => {
    const out = output();
    const ASK = `POST /v1/me/twin/ask${Q}`;
    const t = transport({ [ASK]: enveloped('applied', out) });
    const result = await askTwinEveryone(AGENT, ' 你周末接咨询吗？ ', 'zh-CN', 'ask-1', { ...base, transport: t });
    expect(result.kind).toBe('answered');
    if (result.kind === 'answered') {
      expect(result.answer.marker).toBe('confirmed');
      expect(result.answer.text).toBe(stripTwinCitationMarkersForDisplayV1(out.text));
      expect(result.answer.text).not.toContain('[S1]');
      expect(result.answer.output.text).toBe(out.text);
    }
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, question: '你周末接咨询吗？', language: 'zh-CN' });
    expect(t.calls[0].headers?.['Idempotency-Key']).toBe('ask-1');
    const bad = transport({ [ASK]: enveloped('applied', { ...out, marker: 'inferred' }) });
    expect(await askTwinEveryone(AGENT, 'x', undefined, 'ask-2', { ...base, transport: bad })).toEqual({ kind: 'failed', reason: 'contract_invalid_shape' });
  });

  it('negative: what the server would refuse as malformed is refused on the phone and nothing is sent', async () => {
    const t = transport({});
    const input = { ...base, transport: t };
    expect(await setTwinEveryoneIntro(AGENT, '字'.repeat(281), input)).toMatchObject({ kind: 'invalid', detail: ['intro too long'] });
    expect(await answerTwinEveryoneQuestion(AGENT, { questionId: 'q01', text: '   ' }, 'k', input)).toMatchObject({ kind: 'invalid' });
    expect(await answerTwinEveryoneQuestion(AGENT, { questionId: 'q99' as never, text: 'x' }, 'k', input)).toMatchObject({ kind: 'invalid', reason: 'invalid_enum' });
    expect(await addTwinEveryoneNote(AGENT, { text: '字'.repeat(1001) }, 'k', input)).toMatchObject({ kind: 'invalid', detail: ['text too long'] });
    expect(await addTwinEveryoneNote(AGENT, { text: 'ok', reviewRef: 'bad ref!' }, 'k', input)).toMatchObject({ kind: 'invalid', reason: 'invalid_ref' });
    expect(await setTwinEveryoneBoundaries(AGENT, Array.from({ length: 21 }, (_, i) => `话题${i}`), input)).toMatchObject({ kind: 'invalid' });
    expect(await setTwinEveryoneBoundaries(AGENT, ['字'.repeat(61)], input)).toMatchObject({ kind: 'invalid', detail: ['boundary too long'] });
    expect(await askTwinEveryone(AGENT, '  ', 'zh-CN', 'k', input)).toMatchObject({ kind: 'invalid' });
    expect(await previewTwinEveryonePublish(AGENT, { displayName: '小周', adultAttested: false }, input)).toMatchObject({ kind: 'invalid', detail: ['adultAttested must be true'] });
    expect(await previewTwinEveryonePublish(AGENT, { displayName: '  ', adultAttested: true }, input)).toMatchObject({ kind: 'invalid' });
    expect(await setTwinEveryoneIntro('../etc', 'x', input)).toEqual({ kind: 'invalid', reason: 'agent_account_required', detail: [] });
    expect(await removeTwinEveryoneNote(AGENT, 'not-a-note-id', input)).toEqual({ kind: 'absent' });
    expect(await setTwinEveryoneIntro(AGENT, 'x', { baseUrl: BASE, token: '', transport: t })).toEqual({ kind: 'unauthorized' });
    expect(t.calls).toHaveLength(0);
  });

  it('server answers: a refusal keeps its reason; 404, 503, 409, 422, 401, a nested error body and a dropped connection each read as what they are', async () => {
    const path = `PUT /v1/me/twin/intro${Q}`;
    const run = (route: Route) => setTwinEveryoneIntro(AGENT, 'x', { ...base, transport: transport({ [path]: route }) });
    expect(await run(rejected('secret_prohibited'))).toEqual({ kind: 'rejected', reasonCode: 'secret_prohibited', blockedBy: null, retryable: false });
    expect(await run(rejected('invalid_request', 'twin_everyone:notes_full'))).toMatchObject({ kind: 'rejected', blockedBy: 'twin_everyone:notes_full' });
    expect(await run({ status: 404, body: { code: 'not_found' } })).toEqual({ kind: 'absent' });
    expect(await run({ status: 503, body: { code: 'digital_twin_capability_unavailable', reasonCode: 'capability_unavailable', blockedBy: 'capability:digital_twin' } })).toEqual({
      kind: 'unavailable',
      reasonCode: 'capability_unavailable',
      blockedBy: 'capability:digital_twin',
    });
    expect(await run({ status: 409, body: { reasonCode: 'version_conflict' } })).toEqual({ kind: 'rejected', reasonCode: 'version_conflict', blockedBy: null, retryable: true });
    expect(await run({ status: 422, body: { statusCode: 422, message: { code: 'digital_twin_command_invalid', reasonCode: 'invalid_shape', errors: ['intro too long'] } } })).toEqual({
      kind: 'invalid',
      reason: 'invalid_shape',
      detail: ['intro too long'],
    });
    expect(await run({ status: 401 })).toEqual({ kind: 'unauthorized' });
    expect(await run({ status: 500 })).toEqual({ kind: 'failed', reason: 'http_500' });
    expect(await run('throw')).toEqual({ kind: 'failed', reason: 'network' });
    expect(await run(enveloped('applied', { schemaVersion: 1, status: 'ready' }))).toEqual({ kind: 'failed', reason: 'contract_invalid_shape' });
    expect(await run(enveloped('replayed', readyHome))).toMatchObject({ kind: 'done', replayed: true });
    expect(readTwinEveryoneCommand(200, { success: false })).toEqual({ kind: 'failed', reason: 'contract_result' });
    expect(readTwinEveryoneCommand(200, { success: true, data: { status: 'pending' } })).toEqual({ kind: 'failed', reason: 'contract_status' });
  });
});

describe('twinEveryoneEdit · 公开', () => {
  it('preview: sends the attested card without a digest and returns the digest of exactly that', async () => {
    const visibility = { v: 'agentrix.visibility.v1', objectKind: 'twin_public', tier: 'loosen', operations: [], previewDigest: DIGEST, requiresStepUp: true };
    const PREVIEW_ROUTE = `POST /v1/me/twin/public/preview${Q}`;
    const t = transport({ [PREVIEW_ROUTE]: { status: 200, body: { success: true, data: { visibility } } } });
    expect(await previewTwinEveryonePublish(AGENT, { displayName: '  小 周  ', adultAttested: true }, { ...base, transport: t })).toEqual({
      kind: 'preview',
      preview: { displayName: '小 周', previewDigest: DIGEST, requiresStepUp: true },
    });
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, action: 'publish', displayName: '小 周', adultAttested: true, attestationCopyVersion: 'twin-everyone-attest/v1' });
    for (const bad of [{ ...visibility, previewDigest: 'abc' }, { ...visibility, objectKind: 'passport_share' }, { ...visibility, v: 'other' }, { ...visibility, tier: 'wider' }, { ...visibility, requiresStepUp: 'yes' }, null]) {
      const malformed = transport({ [PREVIEW_ROUTE]: { status: 200, body: { success: true, data: { visibility: bad } } } });
      expect(await previewTwinEveryonePublish(AGENT, { displayName: '小周', adultAttested: true }, { ...base, transport: malformed })).toEqual({ kind: 'failed', reason: 'preview_malformed' });
    }
    const gone = transport({ [PREVIEW_ROUTE]: { status: 404 } });
    expect(await previewTwinEveryonePublish(AGENT, { displayName: '小周', adultAttested: true }, { ...base, transport: gone })).toEqual({ kind: 'absent' });
  });

  it('publish: carries the previewed digest; with a recent sign-in it goes through at once', async () => {
    const t = transport({ [PUBLISH]: applied(published) });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: t })).toEqual({ kind: 'done', home: published, steppedUp: false });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, action: 'publish', displayName: '小周', adultAttested: true, attestationCopyVersion: 'twin-everyone-attest/v1', previewDigest: DIGEST });
    expect(t.calls[0].headers?.Authorization).toBe('Bearer tok');
  });

  it('the server asks for a recent sign-in: the phone key confirms once and the same request goes again with the fresh token', async () => {
    const sign = jest.fn(async (_message: string) => 'S'.repeat(86));
    const onToken = jest.fn(async (_accessToken: string) => undefined);
    const t = transport({
      [PUBLISH]: [STEP_UP_403, applied(published)],
      'POST /auth/step-up/start': { status: 200, body: START },
      'POST /auth/step-up/finish': { status: 200, body: FINISH },
    });
    const stepUp = phoneKey(t, { sign: sign as (message: string) => Promise<string>, onToken: onToken as (accessToken: string) => Promise<void> });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: t, stepUp })).toEqual({ kind: 'done', home: published, steppedUp: true });
    expect(sign).toHaveBeenCalledTimes(1);
    expect(onToken).toHaveBeenCalledWith('fresh-token');
    const publishes = t.calls.filter(isPublish);
    expect(publishes.map((call) => call.headers?.Authorization)).toEqual(['Bearer old-token', 'Bearer fresh-token']);
    // The same digest both times: nothing is previewed again behind the owner's back.
    expect(publishes[1].body).toEqual(publishes[0].body);
  });

  it('negative: a publish never leaves without the digest; a changed preview means preview again; a refusal is passed on', async () => {
    const none = transport({});
    expect(await publishTwinEveryone(AGENT, { ...PREVIEW, previewDigest: '' }, { ...base, transport: none })).toEqual({ kind: 'changed' });
    expect(await publishTwinEveryone(AGENT, { ...PREVIEW, previewDigest: 'sha256:short' }, { ...base, transport: none })).toEqual({ kind: 'changed' });
    expect(await publishTwinEveryone(AGENT, { ...PREVIEW, displayName: '  ' }, { ...base, transport: none })).toMatchObject({ kind: 'invalid' });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { baseUrl: BASE, token: '', transport: none })).toEqual({ kind: 'unauthorized' });
    expect(none.calls).toHaveLength(0);
    const run = (route: Route) => publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: transport({ [PUBLISH]: route }) });
    expect(await run({ status: 409, body: { code: 'VISIBILITY_PREVIEW_MISMATCH' } })).toEqual({ kind: 'changed' });
    expect(await run({ status: 428, body: { statusCode: 428, message: { code: 'VISIBILITY_PREVIEW_REQUIRED' } } })).toEqual({ kind: 'changed' });
    expect(await run({ status: 409, body: { reasonCode: 'version_conflict' } })).toEqual({ kind: 'rejected', reasonCode: 'version_conflict', blockedBy: null, retryable: true });
    expect(await run(rejected('invalid_request', 'twin_everyone:name_mismatch'))).toEqual({ kind: 'rejected', reasonCode: 'invalid_request', blockedBy: 'twin_everyone:name_mismatch', retryable: false });
    expect(await run({ status: 403, body: { code: 'forbidden' } })).toEqual({ kind: 'failed', reason: 'forbidden' });
    expect(await run('throw')).toEqual({ kind: 'failed', reason: 'network' });
  });

  it('negative: without a way to confirm it is the owner, nothing is published and no second request is sent', async () => {
    const noKey = transport({ [PUBLISH]: STEP_UP_403 });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: noKey })).toEqual({ kind: 'identity', problem: { kind: 'unavailable', reason: 'no_phone_key' } });
    expect(noKey.calls).toHaveLength(1);

    const nested = transport({ [PUBLISH]: { status: 403, body: { statusCode: 403, message: { code: 'STEP_UP_REQUIRED', reasonCode: 'recent_sign_in_required' } } } });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: nested, stepUp: null })).toEqual({ kind: 'identity', problem: { kind: 'unavailable', reason: 'no_phone_key' } });

    const cancelled = transport({ [PUBLISH]: STEP_UP_403, 'POST /auth/step-up/start': { status: 200, body: START } });
    const cancel = async (): Promise<string> => Promise.reject(Object.assign(new Error('x'), { code: 'user_cancelled' }));
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: cancelled, stepUp: phoneKey(cancelled, { sign: cancel }) })).toEqual({ kind: 'identity', problem: { kind: 'cancelled' } });
    expect(cancelled.calls.filter(isPublish)).toHaveLength(1);

    const unregistered = transport({ [PUBLISH]: STEP_UP_403 });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: unregistered, stepUp: phoneKey(unregistered, { deviceId: null }) })).toEqual({
      kind: 'identity',
      problem: { kind: 'unavailable', reason: 'not_registered' },
    });
    expect(unregistered.calls).toHaveLength(1);

    // The server still asks after a confirmation: it did not accept it. One retry, no loop.
    const still = transport({ [PUBLISH]: STEP_UP_403, 'POST /auth/step-up/start': { status: 200, body: START }, 'POST /auth/step-up/finish': { status: 200, body: FINISH } });
    expect(await publishTwinEveryone(AGENT, PREVIEW, { ...base, transport: still, stepUp: phoneKey(still) })).toEqual({ kind: 'identity', problem: { kind: 'refused' } });
    expect(still.calls.filter(isPublish)).toHaveLength(2);
  });

  it('taking the card back is at once: no digest, no confirmation', async () => {
    const t = transport({ [PUBLISH]: applied() });
    expect((await unpublishTwinEveryone(AGENT, { ...base, transport: t })).kind).toBe('done');
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, action: 'unpublish' });
  });
});

describe('twinEveryoneEdit · what the pages show', () => {
  it('known refusals get their own sentence in both languages; anything else gets a plain one', () => {
    const rejectedBy = (reasonCode: string, blockedBy: string | null = null): TwinEveryoneEditProblem => ({ kind: 'rejected', reasonCode, blockedBy, retryable: false });
    expect(twinEveryoneProblemCopy(rejectedBy('secret_prohibited')).zh).toContain('密码或密钥');
    expect(twinEveryoneProblemCopy(rejectedBy('invalid_request', 'twin_everyone:notes_full')).zh).toContain('50');
    expect(twinEveryoneProblemCopy(rejectedBy('invalid_request', 'twin_everyone:name_mismatch')).zh).toContain('CEA');
    expect(twinEveryoneProblemCopy(rejectedBy('invalid_request', 'twin_everyone:step_up_required')).zh).toContain('网页');
    expect(twinEveryoneProblemCopy({ kind: 'invalid', reason: 'invalid_shape', detail: ['intro too long'] }).zh).toContain('280');
    expect(twinEveryoneProblemCopy({ kind: 'invalid', reason: 'invalid_shape', detail: ['displayName looks like a secret'] }).zh).toContain('密码或密钥');
    expect(twinEveryoneProblemCopy({ kind: 'invalid', reason: 'invalid_shape', detail: ['displayName length'] }).zh).toContain('40');
    expect(twinEveryoneProblemCopy({ kind: 'failed', reason: 'network' }).zh).toContain('连不上服务器');
    expect(twinEveryoneProblemCopy({ kind: 'failed', reason: 'http_500' })).toEqual(twinEveryoneProblemCopy(rejectedBy('something_new')));
    const all: TwinEveryoneEditProblem[] = [
      { kind: 'invalid', reason: 'x', detail: [] },
      rejectedBy('x'),
      { kind: 'unavailable', reasonCode: 'x', blockedBy: null },
      { kind: 'absent' },
      { kind: 'unauthorized' },
      { kind: 'failed', reason: 'x' },
    ];
    for (const problem of all) {
      const copy = twinEveryoneProblemCopy(problem);
      expect(copy.zh.length).toBeGreaterThan(0);
      expect(copy.en.length).toBeGreaterThan(0);
    }
  });

  it('identity: every reason says the card was not published; a phone that cannot confirm points to the web', () => {
    const problems: TwinEveryoneIdentityProblem[] = [
      { kind: 'unavailable', reason: 'no_phone_key' },
      { kind: 'unavailable', reason: 'not_registered' },
      { kind: 'cancelled' },
      { kind: 'refused' },
      { kind: 'rate_limited', retryAfterSeconds: 30 },
      { kind: 'failed', reason: 'sign_failed' },
    ];
    for (const problem of problems) {
      const copy = twinEveryoneIdentityCopy(problem);
      expect(copy.zh).toContain('没有公开');
      expect(copy.en).toContain('not published');
    }
    expect(twinEveryoneIdentityCopy({ kind: 'unavailable', reason: 'no_phone_key' }).zh).toContain('网页');
    expect(TWIN_EVERYONE_PREVIEW_CHANGED_COPY.zh).toContain('公开我的分身');
  });

  it('helpers: the ready twin of a home, and the knowledge bar is full at 20 points', () => {
    expect(twinEveryoneTwin(null)).toBeNull();
    expect(twinEveryoneTwin({ schemaVersion: 1, status: 'no_twin', agentAccountId: null })).toBeNull();
    const read = readTwinEveryoneCommand(200, applied().body);
    expect(read.kind === 'done' ? twinEveryoneTwin(read.home)?.agentAccountId : null).toBe(AGENT);
    expect([0, 2, 10, 20, 35, Number.NaN].map(twinEveryoneKnowledgePercent)).toEqual([0, 10, 50, 100, 100, 0]);
  });
});
