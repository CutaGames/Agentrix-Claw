/**
 * twinEveryoneEdit — 人人都有分身 v1 on the phone, the writing half (owner 11-21「手机做全」; A3 / M-12).
 *
 * twinEveryone.ts reads the one-tap home and makes the twin. This module is what the Web home (`/console/twin`) does
 * after that, with the same requests (`frontend/lib/api/twin-everyone-client.ts`), so 补充 / 复核 / 公开 can be pages
 * on the phone:
 *   PUT    /v1/me/twin/intro            the one-sentence intro ('' clears it)
 *   POST   /v1/me/twin/answers          answer / skip / remove one question                        Idempotency-Key
 *   POST   /v1/me/twin/notes            tell it one thing; with `reviewRef` it answers a visitor   Idempotency-Key
 *   DELETE /v1/me/twin/notes/:noteId
 *   PUT    /v1/me/twin/boundaries       the topics it never answers (the whole list)
 *   POST   /v1/me/twin/ask              ask it privately                                           Idempotency-Key
 *   POST   /v1/me/twin/public/preview   what publishing does, and the digest of exactly that; writes nothing
 *   POST   /v1/me/twin/public           publish (digest + a recent sign-in) / unpublish (at once)
 * Every route takes `?agentAccountId=`. A write answers with the whole new home, so a screen never patches its own copy.
 *
 * Each command goes through the shared decoder the server uses before it is sent: what the server would refuse as
 * malformed is refused here (`invalid`) and nothing leaves the phone; what is sent is the cleaned command.
 *
 * Publishing loosens access (D16): the owner first sees what a visitor will see, the request carries the digest of that
 * preview, and the server wants a sign-in from the last 10 minutes. When it asks for one, the phone key (face /
 * fingerprint, deviceKeyStepUp.ts; D16 as changed by the owner on 10-07) supplies it, as for putting a professional twin
 * back (twinRepublish.ts). A phone without a registered key gets `identity` back and the screen sends the owner to the
 * Web for this one step. Nothing here signs anyone out. Unpublishing tightens: no preview, no confirmation.
 *
 * Not here: the five identity lines of a licensed-trade owner (`cea-identity`) and the other item kinds of the
 * professional review queue. Those stay on the Web for now.
 */
import type { HttpResponseV1 } from '../../shared/client/transport';
import { isRecentSignInRequiredErrorV1 } from '../../shared/types/auth-step-up';
import { DIGITAL_TWIN_SCHEMA_VERSION, type DigitalTwinDecodeResultV1 } from '../../shared/types/digital-twin';
import { decodeTwinAnswerOutputV1, stripTwinCitationMarkersForDisplayV1, type TwinAnswerOutputV1 } from '../../shared/types/digital-twin-answer';
import {
  DIGITAL_TWIN_EVERYONE_ATTESTATION_V1,
  DIGITAL_TWIN_EVERYONE_G1_CODES_V1,
  DIGITAL_TWIN_EVERYONE_LIMITS_V1,
  decodeDigitalTwinEveryoneAnswerCommandV1,
  decodeDigitalTwinEveryoneAskCommandV1,
  decodeDigitalTwinEveryoneBoundariesCommandV1,
  decodeDigitalTwinEveryoneHomeV1,
  decodeDigitalTwinEveryoneIntroCommandV1,
  decodeDigitalTwinEveryoneNoteCommandV1,
  decodeDigitalTwinEveryonePublishCommandV1,
  type DigitalTwinEveryoneAnswerCommandV1,
  type DigitalTwinEveryoneFacetV1,
  type DigitalTwinEveryoneHomeV1,
  type DigitalTwinEveryoneTwinViewV1,
} from '../../shared/types/digital-twin-everyone';
import {
  STEP_UP_MAX_AGE_SECONDS,
  VISIBILITY_ACTION_SCHEMA_VERSION,
  VISIBILITY_PREVIEW_MISMATCH_CODE,
  VISIBILITY_PREVIEW_REQUIRED_CODE,
  VISIBILITY_TIERS,
  isVisibilityDigestV1,
} from '../../shared/types/visibility-actions';
import { withDeviceKeyStepUp, type DeviceKeyStepUpDeps, type DeviceKeyStepUpResult } from './deviceKeyStepUp';
import { TWIN_EVERYONE_HOME_PATH, twinEveryoneIdempotencyKey } from './twinEveryone';
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';

export const TWIN_EVERYONE_EDIT_PATHS = {
  intro: `${TWIN_EVERYONE_HOME_PATH}/intro`,
  answers: `${TWIN_EVERYONE_HOME_PATH}/answers`,
  notes: `${TWIN_EVERYONE_HOME_PATH}/notes`,
  boundaries: `${TWIN_EVERYONE_HOME_PATH}/boundaries`,
  ask: `${TWIN_EVERYONE_HOME_PATH}/ask`,
  publishPreview: `${TWIN_EVERYONE_HOME_PATH}/public/preview`,
  publish: `${TWIN_EVERYONE_HOME_PATH}/public`,
} as const;

const SAFE_AGENT_ID = /^[0-9a-zA-Z_-]{8,80}$/;
const NOTE_ID = /^[0-9a-f]{24}$/;
const LIMITS = DIGITAL_TWIN_EVERYONE_LIMITS_V1;

type Copy = { zh: string; en: string };
type Language = 'zh-CN' | 'en';

export type TwinEveryoneQuestionId = DigitalTwinEveryoneAnswerCommandV1['questionId'];

export type TwinEveryoneEditProblem =
  /** Refused before sending (the shared decoder, or an id that is not one), or the server's 422 for the same reason. */
  | { kind: 'invalid'; reason: string; detail: string[] }
  /** The server understood and said no (`status: 'rejected'`, or a 409). `blockedBy` names what stands in the way. */
  | { kind: 'rejected'; reasonCode: string; blockedBy: string | null; retryable: boolean }
  /** 503: the flow, or something it needs, is off right now. */
  | { kind: 'unavailable'; reasonCode: string; blockedBy: string | null }
  /** 404: no everyone flow on this server, or the Agent / the note is not there (any more). */
  | { kind: 'absent' }
  | { kind: 'unauthorized' }
  | { kind: 'failed'; reason: string };

export type TwinEveryoneEditResult = { kind: 'done'; home: DigitalTwinEveryoneHomeV1; replayed: boolean } | TwinEveryoneEditProblem;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** The error filter may nest the thrown body under `message`; the Web client reads both shapes, so does the phone. */
function errorBody(body: unknown): Record<string, unknown> {
  if (!isRecord(body)) return {};
  return isRecord(body.message) ? { ...body, ...body.message } : body;
}

function problemOf(status: number, raw: unknown): TwinEveryoneEditProblem {
  const body = errorBody(raw);
  if (status === 401) return { kind: 'unauthorized' };
  if (status === 404) return { kind: 'absent' };
  if (status === 422) {
    return {
      kind: 'invalid',
      reason: text(body.reasonCode) ?? text(body.code) ?? 'invalid_request',
      detail: Array.isArray(body.errors) ? body.errors.filter((item): item is string => typeof item === 'string') : [],
    };
  }
  if (status === 503) return { kind: 'unavailable', reasonCode: text(body.reasonCode) ?? 'unavailable', blockedBy: text(body.blockedBy) };
  if (status === 409) return { kind: 'rejected', reasonCode: text(body.reasonCode) ?? 'conflict', blockedBy: text(body.blockedBy), retryable: true };
  return { kind: 'failed', reason: text(body.code) ?? `http_${status}` };
}

type Read<T> = { kind: 'value'; value: T; replayed: boolean } | TwinEveryoneEditProblem;

function readEnvelope<T>(status: number, raw: unknown, decodeValue: (value: unknown) => DigitalTwinDecodeResultV1<T>): Read<T> {
  if (status !== 200) return problemOf(status, raw);
  const data = isRecord(raw) && raw.success === true ? raw.data : undefined;
  if (!isRecord(data)) return { kind: 'failed', reason: 'contract_result' };
  if (data.status === 'rejected') {
    return { kind: 'rejected', reasonCode: text(data.reasonCode) ?? 'rejected', blockedBy: text(data.blockedBy), retryable: data.retryable === true };
  }
  if (data.status !== 'applied' && data.status !== 'replayed') return { kind: 'failed', reason: 'contract_status' };
  const decoded = decodeValue(data.value);
  if (decoded.ok === false) return { kind: 'failed', reason: `contract_${decoded.reasonCode}` };
  return { kind: 'value', value: decoded.value, replayed: data.status === 'replayed' };
}

/** The answer to a write: the whole new home, or why not. */
export function readTwinEveryoneCommand(status: number, body: unknown): TwinEveryoneEditResult {
  const read = readEnvelope(status, body, decodeDigitalTwinEveryoneHomeV1);
  return read.kind === 'value' ? { kind: 'done', home: read.value, replayed: read.replayed } : read;
}

interface Outgoing<T> {
  method: 'POST' | 'PUT' | 'DELETE';
  path: string;
  agentAccountId: string;
  /** The command as the shared decoder left it; `null` for a request without a body. */
  command: DigitalTwinDecodeResultV1<T> | null;
  idempotencyKey?: string;
}

function commandUrl(baseUrl: string, path: string, agentAccountId: string): string {
  return `${baseUrl}${path}?agentAccountId=${encodeURIComponent(agentAccountId)}`;
}

function commandHeaders(token: string, hasBody: boolean, idempotencyKey?: string): Record<string, string> {
  return {
    ...twinAuthHeaders(token),
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey.slice(0, 120) } : {}),
  };
}

async function send<T>(out: Outgoing<T>, input: TwinStatusTransportInput): Promise<{ response: HttpResponseV1 } | { problem: TwinEveryoneEditProblem }> {
  if (!SAFE_AGENT_ID.test(out.agentAccountId)) return { problem: { kind: 'invalid', reason: 'agent_account_required', detail: [] } };
  let body: T | undefined;
  if (out.command) {
    if (out.command.ok === false) return { problem: { kind: 'invalid', reason: out.command.reasonCode, detail: out.command.errors } };
    body = out.command.value;
  }
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { problem: { kind: 'unauthorized' } };
  try {
    const response = await transport.request({
      method: out.method,
      path: commandUrl(baseUrl, out.path, out.agentAccountId),
      headers: commandHeaders(token, body !== undefined, out.idempotencyKey),
      ...(body !== undefined ? { body } : {}),
    });
    return { response };
  } catch {
    return { problem: { kind: 'failed', reason: 'network' } };
  }
}

async function homeCommand<T>(out: Outgoing<T>, input: TwinStatusTransportInput): Promise<TwinEveryoneEditResult> {
  const sent = await send(out, input);
  return 'problem' in sent ? sent.problem : readTwinEveryoneCommand(sent.response.status, sent.response.body);
}

// ---------------------------------------------------------------------------
// 补充: intro, one question at a time, "tell it one thing", never-answer topics

export function setTwinEveryoneIntro(agentAccountId: string, intro: string, input: TwinStatusTransportInput = {}): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneIntroCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, intro });
  return homeCommand({ method: 'PUT', path: TWIN_EVERYONE_EDIT_PATHS.intro, agentAccountId, command }, input);
}

export function answerTwinEveryoneQuestion(
  agentAccountId: string,
  answer: { questionId: TwinEveryoneQuestionId; text: string; facet?: DigitalTwinEveryoneFacetV1; language?: Language },
  idempotencyKey: string = twinEveryoneIdempotencyKey(),
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneAnswerCommandV1({
    schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION,
    questionId: answer.questionId,
    text: answer.text,
    ...(answer.facet ? { facet: answer.facet } : {}),
    ...(answer.language ? { language: answer.language } : {}),
  });
  return homeCommand({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.answers, agentAccountId, command, idempotencyKey }, input);
}

/** "Not now": the card moves on and the question comes back later. */
export function skipTwinEveryoneQuestion(
  agentAccountId: string,
  questionId: TwinEveryoneQuestionId,
  idempotencyKey: string = twinEveryoneIdempotencyKey(),
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneAnswerCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, questionId, skipped: true });
  return homeCommand({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.answers, agentAccountId, command, idempotencyKey }, input);
}

/** Deletes the current answer; the twin stops using it. */
export function removeTwinEveryoneAnswer(
  agentAccountId: string,
  questionId: TwinEveryoneQuestionId,
  idempotencyKey: string = twinEveryoneIdempotencyKey(),
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneAnswerCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, questionId, remove: true });
  return homeCommand({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.answers, agentAccountId, command, idempotencyKey }, input);
}

/**
 * "Tell it one thing." With `reviewRef` the note answers a visitor's question the twin could not answer; that question
 * then leaves the pending list, and the note is public unless `facet` says otherwise (the server's default).
 */
export function addTwinEveryoneNote(
  agentAccountId: string,
  note: { text: string; facet?: DigitalTwinEveryoneFacetV1; reviewRef?: string },
  idempotencyKey: string = twinEveryoneIdempotencyKey(),
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneNoteCommandV1({
    schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION,
    text: note.text,
    ...(note.facet ? { facet: note.facet } : {}),
    ...(note.reviewRef ? { reviewRef: note.reviewRef } : {}),
  });
  return homeCommand({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.notes, agentAccountId, command, idempotencyKey }, input);
}

export function removeTwinEveryoneNote(agentAccountId: string, noteId: string, input: TwinStatusTransportInput = {}): Promise<TwinEveryoneEditResult> {
  if (!NOTE_ID.test(noteId)) return Promise.resolve({ kind: 'absent' });
  return homeCommand({ method: 'DELETE', path: `${TWIN_EVERYONE_EDIT_PATHS.notes}/${noteId}`, agentAccountId, command: null }, input);
}

/** Replaces the whole list of topics the twin never answers. */
export function setTwinEveryoneBoundaries(agentAccountId: string, boundaries: string[], input: TwinStatusTransportInput = {}): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryoneBoundariesCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, boundaries });
  return homeCommand({ method: 'PUT', path: TWIN_EVERYONE_EDIT_PATHS.boundaries, agentAccountId, command }, input);
}

// ---------------------------------------------------------------------------
// Ask it privately

export interface TwinEveryoneAskAnswer {
  /** How the twin got there: the owner's own words, an inference, or it does not know. */
  marker: TwinAnswerOutputV1['marker'];
  /** For display only: citation markers removed. */
  text: string;
  output: TwinAnswerOutputV1;
}

export type TwinEveryoneAskResult = { kind: 'answered'; answer: TwinEveryoneAskAnswer } | TwinEveryoneEditProblem;

export async function askTwinEveryone(
  agentAccountId: string,
  question: string,
  language?: Language,
  idempotencyKey: string = twinEveryoneIdempotencyKey(),
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryoneAskResult> {
  const command = decodeDigitalTwinEveryoneAskCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, question, ...(language ? { language } : {}) });
  const sent = await send({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.ask, agentAccountId, command, idempotencyKey }, input);
  if ('problem' in sent) return sent.problem;
  const read = readEnvelope(sent.response.status, sent.response.body, decodeTwinAnswerOutputV1);
  if (read.kind !== 'value') return read;
  return { kind: 'answered', answer: { marker: read.value.marker, text: stripTwinCitationMarkersForDisplayV1(read.value.text), output: read.value } };
}

// ---------------------------------------------------------------------------
// 公开: preview, publish (loosening), unpublish (tightening)

export interface TwinEveryonePublishPreview {
  /** The name exactly as the card will show it (cleaned by the shared decoder). */
  displayName: string;
  previewDigest: string;
  /** False when the server will not ask for a recent sign-in for this change. */
  requiresStepUp: boolean;
}

export type TwinEveryonePublishPreviewResult = { kind: 'preview'; preview: TwinEveryonePublishPreview } | TwinEveryoneEditProblem;

export type TwinEveryoneIdentityProblem =
  /** This build, or this phone, has no registered phone key: the step cannot be confirmed here. */
  | { kind: 'unavailable'; reason: 'no_phone_key' }
  | Exclude<DeviceKeyStepUpResult, { kind: 'done' }>;

export type TwinEveryonePublishResult =
  | { kind: 'done'; home: DigitalTwinEveryoneHomeV1; steppedUp: boolean }
  /** What was previewed no longer matches (or no digest arrived): preview again and show it to the owner again. */
  | { kind: 'changed' }
  /** The server wants a sign-in from the last 10 minutes and the phone could not supply one. Nothing was published. */
  | { kind: 'identity'; problem: TwinEveryoneIdentityProblem }
  | TwinEveryoneEditProblem;

export interface TwinEveryonePublishOptions extends TwinStatusTransportInput {
  /** `deviceKeyStepUpDeps(prompt)` (deviceKeyStepUpSession.ts); null or absent when there is no phone key to confirm with. */
  stepUp?: (DeviceKeyStepUpDeps & { onToken: (accessToken: string) => Promise<void> | void }) | null;
}

function publishCommand(displayName: string, adultAttested: boolean, previewDigest?: string) {
  return decodeDigitalTwinEveryonePublishCommandV1({
    schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION,
    action: 'publish',
    displayName,
    adultAttested,
    attestationCopyVersion: DIGITAL_TWIN_EVERYONE_ATTESTATION_V1.version,
    ...(previewDigest ? { previewDigest } : {}),
  });
}

/**
 * Asks the server what publishing this card does. `adultAttested` is the owner's tick on the statement
 * (`DIGITAL_TWIN_EVERYONE_ATTESTATION_V1`); without it nothing is sent.
 */
export async function previewTwinEveryonePublish(
  agentAccountId: string,
  card: { displayName: string; adultAttested: boolean },
  input: TwinStatusTransportInput = {},
): Promise<TwinEveryonePublishPreviewResult> {
  const command = publishCommand(card.displayName, card.adultAttested);
  const sent = await send({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.publishPreview, agentAccountId, command }, input);
  if ('problem' in sent) return sent.problem;
  const { status, body } = sent.response;
  if (status !== 200) return problemOf(status, body);
  const data = isRecord(body) && body.success === true ? body.data : undefined;
  const visibility = isRecord(data) ? data.visibility : undefined;
  if (
    !isRecord(visibility) ||
    visibility.v !== VISIBILITY_ACTION_SCHEMA_VERSION ||
    visibility.objectKind !== 'twin_public' ||
    !(VISIBILITY_TIERS as readonly unknown[]).includes(visibility.tier) ||
    !isVisibilityDigestV1(visibility.previewDigest) ||
    typeof visibility.requiresStepUp !== 'boolean'
  ) {
    return { kind: 'failed', reason: 'preview_malformed' };
  }
  // `command` passed the decoder (send refused it otherwise), so the cleaned name is there.
  const displayName = command.ok === true ? command.value.displayName ?? card.displayName : card.displayName;
  return { kind: 'preview', preview: { displayName, previewDigest: visibility.previewDigest, requiresStepUp: visibility.requiresStepUp } };
}

/**
 * Publishes exactly the previewed card. When the server asks for a recent sign-in and `stepUp` is given, the phone key
 * confirms (one biometric prompt) and the same request is sent once more with the fresh token.
 */
export async function publishTwinEveryone(
  agentAccountId: string,
  preview: TwinEveryonePublishPreview,
  options: TwinEveryonePublishOptions = {},
): Promise<TwinEveryonePublishResult> {
  if (!SAFE_AGENT_ID.test(agentAccountId)) return { kind: 'invalid', reason: 'agent_account_required', detail: [] };
  // A publish never leaves the phone without the digest of what the owner was shown.
  if (!isVisibilityDigestV1(preview.previewDigest)) return { kind: 'changed' };
  const command = publishCommand(preview.displayName, true, preview.previewDigest);
  if (command.ok === false) return { kind: 'invalid', reason: command.reasonCode, detail: command.errors };
  const { baseUrl, token, transport } = resolveTwinTransport(options);
  const stepUp = options.stepUp ?? null;
  const bearer = stepUp ? stepUp.token : token;
  if (!bearer) return { kind: 'unauthorized' };
  const call = async (withToken: string): Promise<HttpResponseV1> => {
    const response = await transport.request({
      method: 'POST',
      path: commandUrl(baseUrl, TWIN_EVERYONE_EDIT_PATHS.publish, agentAccountId),
      headers: commandHeaders(withToken, true),
      body: command.value,
    });
    // Flattened so the step-up check sees `code` / `reasonCode` whichever way the error body is nested.
    return response.status === 200 ? response : { ...response, body: errorBody(response.body) };
  };
  let response: HttpResponseV1;
  let steppedUp = false;
  try {
    if (stepUp) {
      const outcome = await withDeviceKeyStepUp(call, stepUp);
      if (outcome.kind === 'step_up_failed') return { kind: 'identity', problem: outcome.result };
      response = outcome.response;
      steppedUp = outcome.steppedUp;
    } else {
      response = await call(bearer);
    }
  } catch {
    return { kind: 'failed', reason: 'network' };
  }
  if (isRecentSignInRequiredErrorV1(response.status, response.body)) {
    // No phone key: nothing to confirm with. After a confirmation, a server that still asks did not accept it.
    return { kind: 'identity', problem: stepUp ? { kind: 'refused' } : { kind: 'unavailable', reason: 'no_phone_key' } };
  }
  const code = isRecord(response.body) ? response.body.code : undefined;
  if (response.status === 428 || code === VISIBILITY_PREVIEW_REQUIRED_CODE || code === VISIBILITY_PREVIEW_MISMATCH_CODE) return { kind: 'changed' };
  const read = readTwinEveryoneCommand(response.status, response.body);
  return read.kind === 'done' ? { kind: 'done', home: read.home, steppedUp } : read;
}

/** Takes the card back. Tightening: at once, no preview, no confirmation. */
export function unpublishTwinEveryone(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinEveryoneEditResult> {
  const command = decodeDigitalTwinEveryonePublishCommandV1({ schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, action: 'unpublish' });
  return homeCommand({ method: 'POST', path: TWIN_EVERYONE_EDIT_PATHS.publish, agentAccountId, command }, input);
}

// ---------------------------------------------------------------------------
// What the three pages show (same words as the Web home, `TwinEveryoneHome.tsx`)

export function twinEveryoneTwin(home: DigitalTwinEveryoneHomeV1 | null | undefined): DigitalTwinEveryoneTwinViewV1 | null {
  return home && home.status === 'ready' && home.twin ? home.twin : null;
}

/** A twin just made: nothing told to it yet, no intro, answer or note (C-29 item 7). */
export function twinEveryoneNothingAdded(twin: Pick<DigitalTwinEveryoneTwinViewV1, 'intro' | 'answers' | 'notes'>): boolean {
  return twin.intro.trim() === '' && twin.answers.length === 0 && twin.notes.length === 0;
}

export const TWIN_EVERYONE_LEVEL_COPY: Record<0 | 1 | 2 | 3, Copy> = {
  0: { zh: '还不了解你', en: 'Doesn’t know you yet' },
  1: { zh: '刚认识你', en: 'Just met you' },
  2: { zh: '有点了解你', en: 'Knows you a little' },
  3: { zh: '挺懂你了', en: 'Knows you well' },
};

export const TWIN_EVERYONE_PUBLISH_ACTION: Copy = { zh: '公开我的分身', en: 'Publish my twin' };

/** The progress bar under "它懂你多少": full at 20 points, as on the Web. */
export function twinEveryoneKnowledgePercent(points: number): number {
  if (!Number.isFinite(points)) return 0;
  return Math.max(0, Math.min(100, Math.round((points / 20) * 100)));
}

const STEP_UP_MINUTES = Math.round(STEP_UP_MAX_AGE_SECONDS / 60);

const INVALID_COPY: ReadonlyArray<readonly [needle: string, copy: Copy]> = [
  ['intro too long', { zh: `介绍最多 ${LIMITS.introMaxChars} 个字。`, en: `The intro can be at most ${LIMITS.introMaxChars} characters.` }],
  ['text too long', { zh: '这段话太长了，请分成几条。', en: 'That is too long; split it into a few.' }],
  ['text is required', { zh: '先写点内容。', en: 'Write something first.' }],
  ['question is required', { zh: '先写下你想问的。', en: 'Write your question first.' }],
  ['question too long', { zh: '问题太长了，请缩短一点。', en: 'The question is too long; shorten it a little.' }],
  ['boundary too long', { zh: `每个话题最多 ${LIMITS.boundaryMaxChars} 个字。`, en: `A topic can be at most ${LIMITS.boundaryMaxChars} characters.` }],
  ['at most 20', { zh: `最多 ${LIMITS.boundariesMax} 个话题，先删掉几个再加。`, en: `At most ${LIMITS.boundariesMax} topics; delete a few first.` }],
  ['displayName looks like a secret', { zh: '名字看起来像密码或密钥，请换一个。', en: 'That name looks like a password or key; use another.' }],
  ['displayName', { zh: `请填名片上的名字，最多 ${LIMITS.displayNameMaxChars} 个字。`, en: `Enter the name for the card, at most ${LIMITS.displayNameMaxChars} characters.` }],
  ['adultAttested', { zh: '请先勾选下面的声明。', en: 'Tick the statement below first.' }],
];

const GENERIC_FAILURE: Copy = { zh: '没有成功，请稍后再试。', en: 'That did not work; please try again later.' };

/** One sentence for the owner about why a write did not happen. */
export function twinEveryoneProblemCopy(problem: TwinEveryoneEditProblem): Copy {
  switch (problem.kind) {
    case 'invalid': {
      const said = problem.detail.join(' ');
      const known = INVALID_COPY.find(([needle]) => said.includes(needle));
      return known ? known[1] : { zh: '内容不符合要求，没有保存。请检查后再试。', en: 'That was not accepted, so nothing was saved. Check it and try again.' };
    }
    case 'rejected': {
      if (problem.reasonCode === 'secret_prohibited') return { zh: '这段话看起来像密码或密钥，没有保存。', en: 'That looks like a password or key, so it was not saved.' };
      switch (problem.blockedBy) {
        case 'twin_everyone:agent_choice_required':
          return { zh: '你有几个 Agent，先选一个。', en: 'You have several Agents; pick one first.' };
        case 'twin_everyone:agent_inactive':
          return { zh: '你的 Agent 已停用。请先在 Agent 页面恢复它。', en: 'Your Agent is suspended. Resume it on the Agent page first.' };
        case 'twin_everyone:revoked':
          return { zh: '你的身份核验已被撤销，暂时不能公开名片。', en: 'Your identity verification was revoked, so the card cannot be published for now.' };
        case 'twin_everyone:step_up_required':
          return {
            zh: `为了安全，这一步要你最近 ${STEP_UP_MINUTES} 分钟内登录过。这台手机现在没法完成这一步，请到网页上公开。`,
            en: `For safety, this step needs a sign-in from the last ${STEP_UP_MINUTES} minutes. This phone cannot do that right now; publish on the web.`,
          };
        case 'twin_everyone:mandate_unavailable':
          return { zh: '现在记不下这条授权，名片没有公开。请稍后再试。', en: 'The grant could not be recorded right now, so the card was not published. Please try again later.' };
        case 'twin_everyone:notes_full':
          return { zh: `已经记了 ${LIMITS.notesMax} 件事，先删掉几件再加。`, en: `It already holds ${LIMITS.notesMax} notes; delete a few first.` };
        // The licensed-trade card: its five identity lines are filled in on the Web for now.
        case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing:
          return { zh: '请先在网页上填五项身份信息，再公开名片。', en: 'Fill in the five identity lines on the web first, then publish the card.' };
        case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaCheckPending:
          return { zh: '五项身份信息在等后台核对，核对好以后才能公开。', en: 'The five identity lines are waiting for the back-office check; the card can go public once it is done.' };
        case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.nameMismatch:
          return { zh: '名片上的名字要和 CEA 登记册上的名字一样。请改成登记册上的名字再公开。', en: 'The name on the card must be the name on the CEA register. Change it to that name and publish again.' };
        case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.agencyReviewMissing:
          return { zh: '这一版内容还没经公司审核。请在网页上把摘要值发给公司，审核后再公开。', en: 'Your agency has not reviewed this version yet. Send it the digest from the web and publish once it is reviewed.' };
        case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.frozenAfterReview:
          return { zh: '名片已公开并经公司审核，现在不能改。要改，先收回名片，改完请公司重新审核。', en: 'The card is public and your agency reviewed it, so it cannot change now. To change it, withdraw the card first, then have your agency review it again.' };
        default:
          break;
      }
      if (problem.reasonCode === 'profile_stopped') return { zh: '分身已停用。要恢复，请到网页的专业设置里操作。', en: 'The twin is stopped. Resume it in the professional settings on the web.' };
      if (problem.reasonCode === 'version_conflict' || problem.reasonCode === 'idempotency_conflict') {
        return { zh: '刚才在别处改过了，页面已刷新，请再试一次。', en: 'It changed elsewhere; the page was refreshed, please try again.' };
      }
      return GENERIC_FAILURE;
    }
    case 'unavailable':
      return { zh: '分身暂时不可用，请稍后再试。', en: 'The twin is unavailable right now; please try again later.' };
    case 'absent':
      return { zh: '没找到要改的内容，可能已经在别处改过。请刷新后再试。', en: 'That is no longer there; it may have changed elsewhere. Refresh and try again.' };
    case 'unauthorized':
      return { zh: '需要登录后才能操作。', en: 'Sign in to do this.' };
    case 'failed':
    default:
      return problem.kind === 'failed' && problem.reason === 'network'
        ? { zh: '网络不通，没有保存。请检查网络后再试。', en: 'No connection, so nothing was saved. Check the network and try again.' }
        : GENERIC_FAILURE;
  }
}

/** Why the card was not published when the server wanted to know it is the owner. */
export function twinEveryoneIdentityCopy(problem: TwinEveryoneIdentityProblem): Copy {
  switch (problem.kind) {
    case 'cancelled':
      return { zh: '你取消了确认，名片没有公开。', en: 'You cancelled the confirmation, so the card was not published.' };
    case 'refused':
      return { zh: '没有通过确认，名片没有公开。请再试一次。', en: 'The confirmation was not accepted, so the card was not published. Please try again.' };
    case 'rate_limited':
      return { zh: '试太多次了，名片没有公开。请稍后再试。', en: 'Too many tries, so the card was not published. Try again shortly.' };
    case 'failed':
      return { zh: '没能确认是你本人，名片没有公开。请再试一次。', en: 'Could not confirm it is you, so the card was not published. Please try again.' };
    case 'unavailable':
    default:
      // The same place the status screen names for a phone without a key (TwinStatusScreen republishProblem).
      if (problem.kind === 'unavailable' && problem.reason === 'not_registered') {
        return {
          zh: '为了安全，公开前要确认是你本人。这台手机还没登记设备钥匙：到「我的 → 设备 → 这台手机」登记后再回来公开，或者到网页上做这一步。名片没有公开。',
          en: 'For safety, publishing needs to know it is you. This phone has no device key yet: register it in My → Devices → This phone and come back, or do this step on the web. The card was not published.',
        };
      }
      return {
        zh: `为了安全，公开前要确认是你本人：最近 ${STEP_UP_MINUTES} 分钟内登录过，或者用这台手机的面容 / 指纹确认。这台手机现在还不能这样确认，这一步请到网页上做。名片没有公开。`,
        en: `For safety, publishing needs to know it is you: a sign-in from the last ${STEP_UP_MINUTES} minutes, or this phone’s face / fingerprint. This phone cannot confirm that way yet, so do this step on the web. The card was not published.`,
      };
  }
}

/** Shown when what was previewed changed before the owner confirmed. */
export const TWIN_EVERYONE_PREVIEW_CHANGED_COPY: Copy = {
  zh: `确认之前内容有变化。请再看一眼现在的内容，没问题再点「${TWIN_EVERYONE_PUBLISH_ACTION.zh}」。`,
  en: `Something changed before you confirmed. Check what is shown now, then press “${TWIN_EVERYONE_PUBLISH_ACTION.en}” again.`,
};
