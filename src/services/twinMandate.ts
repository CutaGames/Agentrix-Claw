/**
 * twinMandate — the phone's side of the Representation Mandate (分身的代表范围;
 * `shared/types/representation-mandate.ts` v0.3, REQ-backend-033, D16).
 *
 * Tightening only. The phone reads the current mandate and can:
 * - narrow it: drop one action, audience, channel or mode, or make it end within 7 days;
 * - revoke it.
 * Both go straight to the backend without a preview digest. Before sending a
 * narrowing, the phone runs the contract's own validator and classifier on the
 * mandate as it read it and only sends a pure `tighten` with a real change.
 * The backend classifies again. Granting a first mandate opens the web.
 * O-16 (1.5.4): widening an active mandate is on the phone too, with the web's
 * steps (server preview → owner confirms → write with the digest → recent sign-in),
 * see `previewTwinMandateWidening` / `widenTwinMandate` below.
 *
 * Endpoints (owner only; 404 for anyone else):
 *   GET  /agent-accounts/:id/twin/mandate          { mandate | null }
 *   PUT  /agent-accounts/:id/twin/mandate          { terms } → { mandate, receipt }
 *   POST /agent-accounts/:id/twin/mandate/revoke   → { receipt }
 */
import {
  REPRESENTATION_ACTIONS,
  REPRESENTATION_AUDIENCES,
  REPRESENTATION_CHANNELS,
  REPRESENTATION_HANDOFF_OWNER_INBOX_REF_V1,
  REPRESENTATION_MANDATE_ERROR_CODES,
  REPRESENTATION_MANDATE_ROUTES,
  REPRESENTATION_MANDATE_SCHEMA_VERSION,
  REPRESENTATION_MODES,
  classifyMandateChangeV1,
  validateRepresentationMandateTermsV1,
  type RepresentationActionV1,
  type RepresentationAudienceV1,
  type RepresentationChannelV1,
  type RepresentationMandateTermsV1,
  type RepresentationMandateV1,
  type RepresentationModeV1,
} from '../../shared/types/representation-mandate';
import { formatMoney } from '../../shared/types/order-escrow-view';
import { isRecentSignInRequiredErrorV1 } from '../../shared/types/auth-step-up';
import { STEP_UP_MAX_AGE_SECONDS, isVisibilityDigestV1 } from '../../shared/types/visibility-actions';
import type { HttpResponseV1 } from '../../shared/client/transport';
import { isSafeTwinAgentId, resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';
import { withDeviceKeyStepUp, type DeviceKeyStepUpDeps, type DeviceKeyStepUpResult } from './deviceKeyStepUp';

export const MANDATE_END_SOON_MS = 7 * 24 * 60 * 60 * 1000;

export type TwinMandateRead =
  | { kind: 'ready'; mandate: RepresentationMandateV1 | null }
  | { kind: 'unavailable'; reason: 'not_enabled' | 'not_found' | 'agent_account_required' | 'authentication_required' }
  | { kind: 'error'; reason: string; retryable: boolean };

export type TwinMandateNarrowing =
  | { kind: 'remove_action'; action: RepresentationActionV1 }
  | { kind: 'remove_audience'; audience: RepresentationAudienceV1 }
  | { kind: 'remove_channel'; channel: RepresentationChannelV1 }
  | { kind: 'remove_mode'; mode: RepresentationModeV1 }
  | { kind: 'end_within_7d' };

export type TwinMandatePlan =
  | { ok: true; terms: RepresentationMandateTermsV1 }
  | { ok: false; reason: 'not_active' | 'not_present' | 'last_item' | 'not_a_narrowing' | 'invalid' };

export type TwinMandateOutcome =
  | { kind: 'done'; mandate: RepresentationMandateV1 | null }
  | { kind: 'blocked'; reason: string }
  | { kind: 'conflict' }
  | { kind: 'needs_web' }
  | { kind: 'failed'; reason: string; retryable: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Contract route with the `/api` prefix removed (the API base already ends in `/api`). */
export function twinMandatePath(route: keyof typeof REPRESENTATION_MANDATE_ROUTES, agentAccountId: string): string {
  return REPRESENTATION_MANDATE_ROUTES[route].replace(/^\/api/, '').replace(':id', encodeURIComponent(agentAccountId));
}

/** A mandate as the phone trusts it: known schema, well-formed ids and terms the contract validator accepts. */
export function normalizeTwinMandate(value: unknown): RepresentationMandateV1 | null {
  if (!isRecord(value) || value.schemaVersion !== REPRESENTATION_MANDATE_SCHEMA_VERSION) return null;
  if (typeof value.agentAccountId !== 'string' || typeof value.grantRef !== 'string' || !value.grantRef) return null;
  if (!Number.isInteger(value.grantVersion) || !Number.isInteger(value.revocationEpoch) || typeof value.status !== 'string') return null;
  if (!validateRepresentationMandateTermsV1(value.terms).valid) return null;
  return value as unknown as RepresentationMandateV1;
}

function withoutItem<T>(list: readonly T[], item: T): T[] | null {
  if (!list.includes(item)) return null;
  return list.filter((entry) => entry !== item);
}

/** The PUT body for one narrowing, or why the phone will not send it. */
export function planTwinMandateNarrowing(mandate: RepresentationMandateV1, change: TwinMandateNarrowing, nowMs: number = Date.now()): TwinMandatePlan {
  if (mandate.status !== 'active') return { ok: false, reason: 'not_active' };
  const current = mandate.terms;
  const next: RepresentationMandateTermsV1 = JSON.parse(JSON.stringify(current));
  const drop = <T>(list: readonly T[], item: T): T[] | TwinMandatePlan => {
    const remaining = withoutItem(list, item);
    if (!remaining) return { ok: false, reason: 'not_present' };
    // Nothing left means "no mandate": that is a revoke, not an edit.
    if (remaining.length === 0) return { ok: false, reason: 'last_item' };
    return remaining;
  };
  const isPlan = (value: unknown): value is TwinMandatePlan => isRecord(value) && 'ok' in value;
  switch (change.kind) {
    case 'remove_action': {
      const actions = drop(current.actions, change.action);
      if (isPlan(actions)) return actions;
      next.actions = actions;
      // Without paid answers or deposits the collection ceiling has nothing to cap.
      if (!actions.includes('paid_answer') && !actions.includes('deposit')) delete next.collectionCeiling;
      break;
    }
    case 'remove_audience': {
      const audiences = drop(current.audiences, change.audience);
      if (isPlan(audiences)) return audiences;
      next.audiences = audiences;
      break;
    }
    case 'remove_channel': {
      const channels = drop(current.channels, change.channel);
      if (isPlan(channels)) return channels;
      next.channels = channels;
      break;
    }
    case 'remove_mode': {
      const modes = drop(current.modes, change.mode);
      if (isPlan(modes)) return modes;
      next.modes = modes;
      break;
    }
    case 'end_within_7d': {
      const until = nowMs + MANDATE_END_SOON_MS;
      const currentUntil = current.validUntil ? Date.parse(current.validUntil) : Infinity;
      if (!(until < currentUntil)) return { ok: false, reason: 'not_a_narrowing' };
      next.validUntil = new Date(until).toISOString();
      break;
    }
    default:
      return { ok: false, reason: 'invalid' };
  }
  if (!validateRepresentationMandateTermsV1(next).valid) return { ok: false, reason: 'invalid' };
  const classified = classifyMandateChangeV1(current, next);
  if (classified.tier !== 'tighten' || JSON.stringify(next) === JSON.stringify(current)) return { ok: false, reason: 'not_a_narrowing' };
  return { ok: true, terms: next };
}

/** Which narrowings the screen can offer for this mandate (each one already passed the plan). */
export function availableTwinMandateNarrowings(mandate: RepresentationMandateV1, nowMs: number = Date.now()): TwinMandateNarrowing[] {
  const candidates: TwinMandateNarrowing[] = [
    ...REPRESENTATION_ACTIONS.map((action) => ({ kind: 'remove_action' as const, action })),
    ...REPRESENTATION_AUDIENCES.map((audience) => ({ kind: 'remove_audience' as const, audience })),
    ...REPRESENTATION_CHANNELS.map((channel) => ({ kind: 'remove_channel' as const, channel })),
    ...REPRESENTATION_MODES.map((mode) => ({ kind: 'remove_mode' as const, mode })),
    { kind: 'end_within_7d' },
  ];
  return candidates.filter((change) => planTwinMandateNarrowing(mandate, change, nowMs).ok);
}

async function send(
  method: 'GET' | 'PUT' | 'POST',
  path: string,
  body: unknown,
  input: TwinStatusTransportInput,
): Promise<{ status: number; body: unknown } | { blocked: string } | null> {
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { blocked: 'authentication_required' };
  try {
    const response = await transport.request({
      method,
      path: `${baseUrl}${path}`,
      headers: { ...twinAuthHeaders(token), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body } : {}),
    });
    return { status: response.status, body: response.body };
  } catch {
    return null;
  }
}

function dataOf(body: unknown): Record<string, unknown> | null {
  return isRecord(body) && body.success === true && isRecord(body.data) ? body.data : null;
}

export async function readTwinMandate(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinMandateRead> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'unavailable', reason: 'agent_account_required' };
  const response = await send('GET', twinMandatePath('get', agentAccountId), undefined, input);
  if (!response) return { kind: 'error', reason: 'network', retryable: true };
  if ('blocked' in response) return { kind: 'unavailable', reason: 'authentication_required' };
  if (response.status === 503) return { kind: 'unavailable', reason: 'not_enabled' };
  if (response.status === 404) return { kind: 'unavailable', reason: 'not_found' };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'error', reason: `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  const data = dataOf(response.body);
  if (!data || !('mandate' in data)) return { kind: 'error', reason: 'response_malformed', retryable: false };
  if (data.mandate === null) return { kind: 'ready', mandate: null };
  const mandate = normalizeTwinMandate(data.mandate);
  return mandate ? { kind: 'ready', mandate } : { kind: 'error', reason: 'response_malformed', retryable: false };
}

function writeOutcome(response: Awaited<ReturnType<typeof send>>, expectMandate: boolean): TwinMandateOutcome {
  if (!response) return { kind: 'failed', reason: 'network', retryable: true };
  if ('blocked' in response) return { kind: 'blocked', reason: response.blocked };
  const code = isRecord(response.body) && typeof response.body.code === 'string' ? response.body.code : '';
  if (response.status === 409) return { kind: 'conflict' };
  // 428 / 403 mean the backend saw a loosening: never retried from the phone.
  if (response.status === 428 || response.status === 403) return { kind: 'needs_web' };
  if (response.status === 503 || code === REPRESENTATION_MANDATE_ERROR_CODES.unavailable) return { kind: 'failed', reason: 'not_enabled', retryable: false };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'failed', reason: code || `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  const data = dataOf(response.body);
  const receipt = data && isRecord(data.receipt) ? data.receipt : null;
  // Only a tightening receipt counts as done on the phone.
  if (!receipt || receipt.tier !== 'tighten') return { kind: 'failed', reason: 'receipt_not_tighten', retryable: false };
  if (!expectMandate) return { kind: 'done', mandate: null };
  const mandate = data && data.mandate !== null ? normalizeTwinMandate(data.mandate) : null;
  return { kind: 'done', mandate };
}

/** Send one narrowing. Nothing is sent unless the plan says it is a pure tightening. */
export async function narrowTwinMandate(
  agentAccountId: string,
  mandate: RepresentationMandateV1,
  change: TwinMandateNarrowing,
  input: TwinStatusTransportInput & { nowMs?: number } = {},
): Promise<TwinMandateOutcome> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'blocked', reason: 'agent_account_required' };
  const plan = planTwinMandateNarrowing(mandate, change, input.nowMs ?? Date.now());
  if (plan.ok === false) return { kind: 'blocked', reason: plan.reason };
  return writeOutcome(await send('PUT', twinMandatePath('put', agentAccountId), { terms: plan.terms }, input), true);
}

/** Revoke the mandate (tightening, takes effect at once). */
export async function revokeTwinMandate(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinMandateOutcome> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'blocked', reason: 'agent_account_required' };
  return writeOutcome(await send('POST', twinMandatePath('revoke', agentAccountId), {}, input), false);
}

// ---------------------------------------------------------------------------
// O-16 (1.5.4): widening on the phone, the web's steps (`frontend/components/digital-twin/TwinMandateSettings.tsx`):
// the server previews the new terms and says what widens; only after the owner confirms does the PUT go out, with that
// preview's digest; when the server wants a recent sign-in the phone key confirms it (builds that have one), otherwise the
// owner is told to finish on the web. Granting a first mandate and anything about collecting money stay on the web.
//   POST /agent-accounts/:id/twin/mandate/preview  { terms } → { tier, widened, visibility }
//   PUT  /agent-accounts/:id/twin/mandate          { terms, previewDigest } → { mandate, receipt }

/** Widenings the phone offers: the reverse of the narrowings, minus money (paid answers, deposits) and modes (web: text only). */
export type TwinMandateWidening =
  | { kind: 'add_action'; action: Exclude<RepresentationActionV1, 'paid_answer' | 'deposit'> }
  | { kind: 'add_audience'; audience: RepresentationAudienceV1 }
  | { kind: 'add_channel'; channel: RepresentationChannelV1 }
  | { kind: 'all_topics' }
  | { kind: 'no_end_date' };

export type TwinMandateWidenPlan =
  | { ok: true; terms: RepresentationMandateTermsV1 }
  | { ok: false; reason: 'not_active' | 'already' | 'not_a_widening' | 'invalid' };

const PHONE_WIDEN_ACTIONS = REPRESENTATION_ACTIONS.filter(
  (action): action is Exclude<RepresentationActionV1, 'paid_answer' | 'deposit'> => action !== 'paid_answer' && action !== 'deposit',
);

/** The PUT terms for one widening, or why the phone will not offer it. The server previews and classifies again. */
export function planTwinMandateWidening(mandate: RepresentationMandateV1, change: TwinMandateWidening): TwinMandateWidenPlan {
  if (mandate.status !== 'active') return { ok: false, reason: 'not_active' };
  const current = mandate.terms;
  const next: RepresentationMandateTermsV1 = JSON.parse(JSON.stringify(current));
  switch (change.kind) {
    case 'add_action':
      if (!PHONE_WIDEN_ACTIONS.includes(change.action)) return { ok: false, reason: 'invalid' };
      if (current.actions.includes(change.action)) return { ok: false, reason: 'already' };
      next.actions = [...current.actions, change.action];
      // v0.4: hand-over has one place, the owner's inbox (the web form sets it the same way).
      if (change.action === 'handoff' && next.handoffContactRefs.length === 0) next.handoffContactRefs = [REPRESENTATION_HANDOFF_OWNER_INBOX_REF_V1];
      break;
    case 'add_audience':
      if (current.audiences.includes(change.audience)) return { ok: false, reason: 'already' };
      next.audiences = [...current.audiences, change.audience];
      break;
    case 'add_channel':
      if (current.channels.includes(change.channel)) return { ok: false, reason: 'already' };
      next.channels = [...current.channels, change.channel];
      break;
    case 'all_topics':
      if (current.topics.length === 0) return { ok: false, reason: 'already' };
      next.topics = [];
      break;
    case 'no_end_date':
      if (!current.validUntil) return { ok: false, reason: 'already' };
      delete next.validUntil;
      break;
    default:
      return { ok: false, reason: 'invalid' };
  }
  if (!validateRepresentationMandateTermsV1(next).valid) return { ok: false, reason: 'invalid' };
  if (classifyMandateChangeV1(current, next).tier !== 'loosen') return { ok: false, reason: 'not_a_widening' };
  return { ok: true, terms: next };
}

/** Which widenings the screen can offer for this mandate (each one already passed the plan). */
export function availableTwinMandateWidenings(mandate: RepresentationMandateV1): TwinMandateWidening[] {
  const candidates: TwinMandateWidening[] = [
    ...PHONE_WIDEN_ACTIONS.map((action) => ({ kind: 'add_action' as const, action })),
    ...REPRESENTATION_AUDIENCES.map((audience) => ({ kind: 'add_audience' as const, audience })),
    ...REPRESENTATION_CHANNELS.map((channel) => ({ kind: 'add_channel' as const, channel })),
    { kind: 'all_topics' },
    { kind: 'no_end_date' },
  ];
  return candidates.filter((change) => planTwinMandateWidening(mandate, change).ok);
}

/** The web's names for what widens (`frontend/lib/digital-twin/mandate-form.ts` WIDENED_COPY). */
export const TWIN_MANDATE_WIDENED_WORDS: Readonly<Record<string, { zh: string; en: string }>> = {
  actions: { zh: '能替你做的事', en: 'What it may do for you' },
  modes: { zh: '回答方式', en: 'How it answers' },
  audiences: { zh: '对谁', en: 'Who it serves' },
  channels: { zh: '在哪里', en: 'Where' },
  dataClasses: { zh: '能用的内容', en: 'Content it may use' },
  handoffContactRefs: { zh: '转给你本人时转到哪里', en: 'Where hand-overs go' },
  topics: { zh: '能谈的话题', en: 'Topics' },
  validUntil: { zh: '有效期', en: 'Valid until' },
  validFrom: { zh: '开始时间', en: 'Start' },
  'collectionCeiling.perOrder': { zh: '每笔代收上限', en: 'Limit per payment' },
  'collectionCeiling.perDay': { zh: '每天代收上限', en: 'Limit per day' },
};

export interface TwinMandateWidenPreview {
  terms: RepresentationMandateTermsV1;
  /** What the server says widens (`actions`, `audiences`, `topics`, …), shown to the owner before they confirm. */
  widened: string[];
  previewDigest: string;
  requiresStepUp: boolean;
}

export type TwinMandateWidenPreviewResult =
  | { kind: 'preview'; preview: TwinMandateWidenPreview }
  /** The server says this is not a widening after all: nothing to confirm, nothing sent. */
  | { kind: 'not_a_widening' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'failed'; reason: string; retryable: boolean };

/** Ask the server what the widening does. Nothing is written. */
export async function previewTwinMandateWidening(
  agentAccountId: string,
  mandate: RepresentationMandateV1,
  change: TwinMandateWidening,
  input: TwinStatusTransportInput = {},
): Promise<TwinMandateWidenPreviewResult> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'blocked', reason: 'agent_account_required' };
  const plan = planTwinMandateWidening(mandate, change);
  if (plan.ok === false) return { kind: 'blocked', reason: plan.reason };
  const response = await send('POST', twinMandatePath('preview', agentAccountId), { terms: plan.terms }, input);
  if (!response) return { kind: 'failed', reason: 'network', retryable: true };
  if ('blocked' in response) return { kind: 'blocked', reason: response.blocked };
  if (response.status < 200 || response.status >= 300) {
    const code = isRecord(response.body) && typeof response.body.code === 'string' ? response.body.code : '';
    return { kind: 'failed', reason: code || `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  const data = dataOf(response.body);
  const visibility = data && isRecord(data.visibility) ? data.visibility : null;
  if (!data || (data.tier !== 'loosen' && data.tier !== 'tighten') || !Array.isArray(data.widened) || !visibility) {
    return { kind: 'failed', reason: 'response_malformed', retryable: false };
  }
  if (data.tier !== 'loosen') return { kind: 'not_a_widening' };
  if (!isVisibilityDigestV1(visibility.previewDigest) || typeof visibility.requiresStepUp !== 'boolean' || visibility.tier !== 'loosen') {
    return { kind: 'failed', reason: 'response_malformed', retryable: false };
  }
  return {
    kind: 'preview',
    preview: {
      terms: plan.terms,
      widened: data.widened.filter((item): item is string => typeof item === 'string'),
      previewDigest: visibility.previewDigest,
      requiresStepUp: visibility.requiresStepUp,
    },
  };
}

export type TwinMandateWidenOutcome =
  | { kind: 'done'; mandate: RepresentationMandateV1 | null; steppedUp: boolean }
  /** Changed since the preview (409 / 428): read again and preview again; nothing was widened. */
  | { kind: 'changed' }
  /** The server wants a recent sign-in and this phone could not confirm it: finish on the web. */
  | { kind: 'needs_sign_in'; reason: 'no_phone_key' | 'refused' }
  | { kind: 'step_up_failed'; result: Exclude<DeviceKeyStepUpResult, { kind: 'done' }> }
  | { kind: 'blocked'; reason: string }
  | { kind: 'failed'; reason: string; retryable: boolean };

/**
 * Write exactly the previewed terms with that preview's digest. When the server asks for a recent sign-in, the phone key
 * confirms it if this build has one (`stepUp`), and the same request goes once more; otherwise nothing more is sent.
 * Never retried on its own.
 */
export async function widenTwinMandate(
  agentAccountId: string,
  preview: TwinMandateWidenPreview,
  options: TwinStatusTransportInput & { stepUp?: (DeviceKeyStepUpDeps & { onToken: (accessToken: string) => Promise<void> | void }) | null } = {},
): Promise<TwinMandateWidenOutcome> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'blocked', reason: 'agent_account_required' };
  if (!isVisibilityDigestV1(preview.previewDigest) || !validateRepresentationMandateTermsV1(preview.terms).valid) return { kind: 'changed' };
  const { baseUrl, token, transport } = resolveTwinTransport(options);
  const stepUp = options.stepUp ?? null;
  const bearer = stepUp ? stepUp.token : token;
  if (!bearer) return { kind: 'blocked', reason: 'authentication_required' };
  const body = { terms: preview.terms, previewDigest: preview.previewDigest };
  const call = (withToken: string): Promise<HttpResponseV1> =>
    transport.request({
      method: 'PUT',
      path: `${baseUrl}${twinMandatePath('put', agentAccountId)}`,
      headers: { ...twinAuthHeaders(withToken), 'Content-Type': 'application/json' },
      body,
    });
  let response: HttpResponseV1;
  let steppedUp = false;
  try {
    if (stepUp) {
      const outcome = await withDeviceKeyStepUp(call, stepUp);
      if (outcome.kind === 'step_up_failed') return outcome;
      response = outcome.response;
      steppedUp = outcome.steppedUp;
    } else {
      response = await call(bearer);
    }
  } catch {
    return { kind: 'failed', reason: 'network', retryable: true };
  }
  if (isRecentSignInRequiredErrorV1(response.status, response.body)) return { kind: 'needs_sign_in', reason: stepUp ? 'refused' : 'no_phone_key' };
  if (response.status === 409 || response.status === 428) return { kind: 'changed' };
  const code = isRecord(response.body) && typeof response.body.code === 'string' ? response.body.code : '';
  if (response.status === 503 || code === REPRESENTATION_MANDATE_ERROR_CODES.unavailable) return { kind: 'failed', reason: 'not_enabled', retryable: false };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'failed', reason: code || `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  const data = dataOf(response.body);
  const receipt = data && isRecord(data.receipt) ? data.receipt : null;
  if (!receipt || receipt.tier !== 'loosen') return { kind: 'failed', reason: 'receipt_not_loosen', retryable: false };
  const mandate = data && data.mandate !== null ? normalizeTwinMandate(data.mandate) : null;
  return { kind: 'done', mandate, steppedUp };
}

const STEP_UP_MINUTES = Math.round(STEP_UP_MAX_AGE_SECONDS / 60);

/** What the phone says after 确认扩大. */
export function widenOutcomeWords(outcome: TwinMandateWidenOutcome): { zh: string; en: string } {
  switch (outcome.kind) {
    case 'done':
      return { zh: '已扩大范围，立刻生效。随时可以收窄或撤销。', en: 'The scope is wider now. You can narrow or revoke it at any time.' };
    case 'changed':
      return { zh: '确认之前代表范围有变化，已重新读取，没有改动。请再看一眼，再选一次。', en: 'The mandate changed before you confirmed; it was read again and nothing changed. Check it and choose again.' };
    case 'needs_sign_in':
      return outcome.reason === 'refused'
        ? { zh: '没有通过确认，没有改动。请再试一次，或者到网页上做这一步。', en: 'The confirmation was not accepted, so nothing changed. Try again, or do this step on the web.' }
        : {
            zh: `放宽代表范围要确认是你本人：最近 ${STEP_UP_MINUTES} 分钟内登录过，或者用这台手机的面容 / 指纹确认。这台手机现在还不能这样确认，这一步请到网页上做。没有改动。`,
            en: `Widening needs to know it is you: a sign-in from the last ${STEP_UP_MINUTES} minutes, or this phone’s face / fingerprint. This phone cannot confirm that way yet, so do this step on the web. Nothing changed.`,
          };
    case 'step_up_failed':
      return outcome.result.kind === 'cancelled'
        ? { zh: '你取消了确认，没有改动。', en: 'You cancelled the confirmation, so nothing changed.' }
        : { zh: '没能确认是你本人，没有改动。请再试一次，或者到网页上做这一步。', en: 'Could not confirm it is you, so nothing changed. Try again, or do this step on the web.' };
    default:
      return { zh: '没有改动，请稍后再试。', en: 'Nothing changed. Try again later.' };
  }
}

// ---------------------------------------------------------------------------
// Read-only summary of the limits (M4-e2): what the owner should see before narrowing.

export interface TwinMandateLimits {
  /** Per-order collection cap, formatted exactly (no floating point); `null` = the twin cannot collect money. */
  perOrder: string | null;
  /** Per-day cap; `null` = none set (only meaningful when `perOrder` is set). */
  perDay: string | null;
  /** Whether paid answers or deposits are granted at all. */
  collects: boolean;
  /** Topic ids the twin may discuss; empty = every published topic. */
  topics: string[];
  /** Number of confirmed hand-off contacts (never their content). */
  handoffContacts: number;
  /** v0.4: hand-off goes to the owner's matters inbox (`inbox:owner`). */
  handoffToOwnerInbox: boolean;
  validFrom: string;
  validUntil: string | null;
}

export function describeTwinMandateLimits(mandate: RepresentationMandateV1): TwinMandateLimits {
  const terms = mandate.terms;
  const collects = terms.actions.includes('paid_answer') || terms.actions.includes('deposit');
  const ceiling = collects ? terms.collectionCeiling : undefined;
  return {
    perOrder: ceiling ? formatMoney(ceiling.perOrder) : null,
    perDay: ceiling?.perDay ? formatMoney(ceiling.perDay) : null,
    collects: collects && Boolean(ceiling),
    topics: [...terms.topics],
    handoffContacts: terms.handoffContactRefs.length,
    handoffToOwnerInbox: terms.handoffContactRefs.includes(REPRESENTATION_HANDOFF_OWNER_INBOX_REF_V1),
    validFrom: terms.validFrom,
    validUntil: terms.validUntil ?? null,
  };
}
