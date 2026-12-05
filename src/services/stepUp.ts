/**
 * E84 B on the phone: confirm on the spot with an e-mail code instead of signing in again
 * (contract `shared/types/auth-step-up.ts`; REQ-backend-073 / 075 answers: the phone does `email_code` only).
 * The first caller will be the in-chat approval card (D2, REQ-backend-094: payments above the step-up
 * threshold need a recent sign-in).
 *
 * - `GET /api/auth/step-up/methods` first. No usable e-mail code (no e-mail on the account, mail is down,
 *   passkey only): the caller offers 到网页上确认 and 重新登录 instead (`web_only`).
 * - `start` sends the code; `finish` returns a fresh token for the same user (`iat` now). Only a decoded
 *   `finish` answer counts as confirmed; the caller then replaces the session token (stepUpSession.ts).
 * - Same failure names as the web client (`frontend/lib/auth/step-up.ts`); 429 waits `retryAfterSeconds`
 *   (body or `Retry-After`), whatever the code.
 * - A wrong code is a 401 `step_up_invalid`: this client never treats it as "signed out".
 * No React Native import: the transport and the token are injected.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { parseApiErrorBodyV1 } from '../../shared/types/api-error';
import {
  AUTH_STEP_UP_EMAIL_CODE_PATTERN,
  AUTH_STEP_UP_ERROR_CODES,
  AUTH_STEP_UP_SCHEMA_VERSION,
  decodeAuthStepUpFinishResponseV1,
  decodeAuthStepUpMethodsResponseV1,
  decodeAuthStepUpStartResponseV1,
  isRecentSignInRequiredErrorV1,
  type AuthStepUpFinishResponseV1,
  type AuthStepUpMethodsResponseV1,
  type AuthStepUpMethodUnavailableReasonV1,
} from '../../shared/types/auth-step-up';

export type StepUpFailureV1 = 'invalid' | 'method_unavailable' | 'email_unavailable' | 'rate_limited' | 'not_allowed' | 'unavailable';

export class StepUpError extends Error {
  readonly failure: StepUpFailureV1;
  readonly retryAfterSeconds: number | null;
  constructor(failure: StepUpFailureV1, retryAfterSeconds: number | null = null) {
    super(failure);
    this.name = 'StepUpError';
    this.failure = failure;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** A business answer that asks for a recent sign-in (only 403 `STEP_UP_REQUIRED` + `recent_sign_in_required`). */
export function needsStepUp(status: number, body: unknown): boolean {
  const raw = body as Record<string, unknown> | null;
  const inner = raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' ? raw.data : raw;
  return isRecentSignInRequiredErrorV1(status, raw) || isRecentSignInRequiredErrorV1(status, inner);
}

export type StepUpPlanV1 =
  | { kind: 'email_code' }
  /** No e-mail code on the phone: offer 到网页上确认 and 重新登录. */
  | { kind: 'web_only'; reason: AuthStepUpMethodUnavailableReasonV1 | 'passkey_only' | 'unknown' };

export function planStepUp(methods: AuthStepUpMethodsResponseV1 | null): StepUpPlanV1 {
  const email = methods?.methods.find((m) => m.method === 'email_code');
  if (email?.available) return { kind: 'email_code' };
  if (email && 'reason' in email) return { kind: 'web_only', reason: email.reason };
  if (methods?.methods.some((m) => m.method === 'passkey' && m.available)) return { kind: 'web_only', reason: 'passkey_only' };
  return { kind: 'web_only', reason: 'unknown' };
}

function failureOf(code: string | null): StepUpFailureV1 {
  switch (code) {
    case AUTH_STEP_UP_ERROR_CODES.invalid:
      return 'invalid';
    case AUTH_STEP_UP_ERROR_CODES.methodUnavailable:
      return 'method_unavailable';
    case AUTH_STEP_UP_ERROR_CODES.emailUnavailable:
      return 'email_unavailable';
    case AUTH_STEP_UP_ERROR_CODES.rateLimited:
      return 'rate_limited';
    case AUTH_STEP_UP_ERROR_CODES.notAllowed:
      return 'not_allowed';
    default:
      return 'unavailable';
  }
}

function payloadOf(response: HttpResponseV1): unknown {
  const body = response.body as Record<string, unknown> | undefined;
  return body && typeof body === 'object' && body.data && typeof body.data === 'object' && !('schemaVersion' in body) ? body.data : body;
}

export interface MobileStepUpClientV1 {
  methods(): Promise<AuthStepUpMethodsResponseV1>;
  startEmailCode(): Promise<{ stepUpRef: string; maskedEmail: string; resendAfterSeconds: number; expiresAt: string }>;
  finishEmailCode(stepUpRef: string, code: string): Promise<AuthStepUpFinishResponseV1>;
}

export function createMobileStepUpClient(deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined }): MobileStepUpClientV1 {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const call = async (method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> => {
    const token = deps.token();
    if (!token) throw new StepUpError('not_allowed');
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(body === undefined ? {} : { body }),
      });
    } catch {
      throw new StepUpError('unavailable');
    }
    if (response.status < 200 || response.status >= 300) {
      const parsed = parseApiErrorBodyV1(payloadOf(response));
      const header = Number(response.headers?.['retry-after'] ?? response.headers?.['Retry-After']);
      const retryAfter = parsed.retryAfterSeconds ?? (Number.isInteger(header) && header > 0 ? header : null);
      throw new StepUpError(response.status === 429 ? 'rate_limited' : failureOf(parsed.code), retryAfter);
    }
    return payloadOf(response);
  };
  return {
    async methods() {
      const decoded = decodeAuthStepUpMethodsResponseV1(await call('GET', '/auth/step-up/methods'));
      if (!decoded) throw new StepUpError('unavailable');
      return decoded;
    },
    async startEmailCode() {
      const decoded = decodeAuthStepUpStartResponseV1(
        await call('POST', '/auth/step-up/start', { schemaVersion: AUTH_STEP_UP_SCHEMA_VERSION, method: 'email_code' }),
      );
      if (!decoded || decoded.method !== 'email_code') throw new StepUpError('unavailable');
      return { stepUpRef: decoded.stepUpRef, maskedEmail: decoded.maskedEmail, resendAfterSeconds: decoded.resendAfterSeconds, expiresAt: decoded.expiresAt };
    },
    async finishEmailCode(stepUpRef, code) {
      const digits = code.replace(/\s+/g, '');
      // Checked before sending: a malformed code never uses up one of the five tries.
      if (!AUTH_STEP_UP_EMAIL_CODE_PATTERN.test(digits)) throw new StepUpError('invalid');
      const decoded = decodeAuthStepUpFinishResponseV1(
        await call('POST', '/auth/step-up/finish', { schemaVersion: AUTH_STEP_UP_SCHEMA_VERSION, stepUpRef, method: 'email_code', code: digits }),
      );
      if (!decoded) throw new StepUpError('unavailable');
      return decoded;
    },
  };
}

export const STEP_UP_COPY = {
  title: { zh: '确认是你本人', en: 'Confirm it is you' },
  sent: (maskedEmail: string) => ({ zh: `验证码已发到 ${maskedEmail}，10 分钟内有效。`, en: `A code was sent to ${maskedEmail}. It works for 10 minutes.` }),
  codePlaceholder: { zh: '6 位验证码', en: '6-digit code' },
  confirm: { zh: '确认', en: 'Confirm' },
  resend: { zh: '重新发送', en: 'Send again' },
  resendIn: (seconds: number) => ({ zh: `${seconds} 秒后可以重新发送`, en: `Send again in ${seconds}s` }),
  cancel: { zh: '取消', en: 'Cancel' },
  onWeb: { zh: '到网页上确认', en: 'Confirm on the web' },
  signInAgain: { zh: '重新登录', en: 'Sign in again' },
  webOnly: {
    zh: '这个账户现在不能在手机上用邮箱验证码确认。可以到网页上确认，或者重新登录。',
    en: 'This account cannot confirm with an e-mail code on the phone right now. Confirm on the web, or sign in again.',
  },
} as const;

/**
 * L8-13 item 11: what the sheet says for each action, the same title and sentence the web dialog uses
 * (frontend/lib/auth/step-up-reasons.ts: approvePayment, raiseBudget), so the owner sees the same words on every surface.
 * `confirmAutomation` is phone-only (no web dialog for it); L8-14 item 8 words it with 批准 / Approve (coord 10-31) so the one
 * screen no longer says 确认 three times, and gives it its own second sentence (`then`).
 */
export type StepUpReasonCopyV0 = {
  title: { zh: string; en: string };
  why: { zh: string; en: string };
  /** The sentence after `why`. Without it the sheet says the one the web dialog says (STEP_UP_REASON_THEN_V0). */
  then?: { zh: string; en: string };
};

/** What follows `why` in the web dialog (`StepUpDialog.tsx`): payments and budgets keep it word for word. */
export const STEP_UP_REASON_THEN_V0 = { zh: '要先确认一下是你本人。', en: 'First, please confirm it is you.' } as const;

/** The whole body line under the sheet title: `why`, then the second sentence. Chinese joins with no space (as on the web), English with one. */
export function stepUpReasonBodyV0(reason: StepUpReasonCopyV0): { zh: string; en: string } {
  const then = reason.then ?? STEP_UP_REASON_THEN_V0;
  return { zh: `${reason.why.zh}${then.zh}`, en: `${reason.why.en} ${then.en}` };
}

export const STEP_UP_REASONS_V0: Readonly<Record<'approvePayment' | 'raiseBudget' | 'confirmAutomation', StepUpReasonCopyV0>> = {
  approvePayment: {
    title: { zh: '确认付款', en: 'Confirm this payment' },
    why: { zh: '批准以后，这笔钱会付出去。', en: 'Once approved, this money is paid out.' },
  },
  raiseBudget: {
    title: { zh: '确认提高预算', en: 'Confirm the higher budget' },
    why: { zh: '提高以后，Agent 自己能花的钱会变多。', en: 'With a higher budget your Agent can spend more on its own.' },
  },
  confirmAutomation: {
    title: { zh: '批准这个自动任务', en: 'Approve this automation' },
    why: { zh: '批准以后，它会照设定自己跑。', en: 'Once approved, it runs on its own as set.' },
    then: { zh: '先确认一下是你本人。', en: "First, let's check it's you." },
  },
};

export const STEP_UP_FAILURE_COPY: Readonly<Record<StepUpFailureV1, { zh: string; en: string }>> = {
  invalid: { zh: '验证码不对或已过期，请重新输入。', en: 'The code is wrong or expired. Try again.' },
  method_unavailable: { zh: '这个账户没有可用的邮箱。', en: 'This account has no usable e-mail.' },
  email_unavailable: { zh: '现在发不了验证码。', en: 'Codes cannot be sent right now.' },
  rate_limited: { zh: '尝试太多次，请稍后再试。', en: 'Too many tries. Try again later.' },
  not_allowed: { zh: '这次登录不能在这里确认，请重新登录。', en: 'This session cannot be confirmed here. Sign in again.' },
  unavailable: { zh: '暂时连不上，请稍后再试。', en: 'Not reachable right now. Try again later.' },
};

/**
 * fix7 F-8 (C-121): when the phone cannot use an e-mail code, the sheet says why, from the server's own answer, and offers
 * the step that works: registering this phone (then face / fingerprint), signing in again, or the web. The requirement is
 * unchanged: every one of these still confirms it is you; nothing here skips the check.
 * - `email_unavailable`: the server cannot send code e-mails right now (staging has no mail sender);
 * - `no_email`: the account has no e-mail to send a code to;
 * - anything else (passkey only, an answer that could not be read): the general sentence, as before.
 * `canRegisterPhone`: the server confirms with a phone key, the build has it, and this phone has none yet.
 */
export type StepUpWebOnlyWhyV1 = 'mail_down' | 'no_email' | 'other';

export function stepUpWebOnlyWhy(methods: AuthStepUpMethodsResponseV1 | null): StepUpWebOnlyWhyV1 {
  const email = methods?.methods.find((m) => m.method === 'email_code');
  if (email && email.available === false && 'reason' in email) {
    if (email.reason === 'email_unavailable') return 'mail_down';
    if (email.reason === 'no_email') return 'no_email';
  }
  return 'other';
}

/** The server offers phone-key confirming for this account (a key on some phone, or none yet). */
export function stepUpServerTakesDeviceKey(methods: AuthStepUpMethodsResponseV1 | null): boolean {
  const key = methods?.methods.find((m) => m.method === 'device_key');
  return !!key && (key.available === true || ('reason' in key && key.reason === 'no_device_key'));
}

/**
 * fix8 N-9 (review M2): offer 去登记这台手机 only when all five hold: the build confirms with a phone key (`onPhone`), the key
 * module is in this binary (`canHoldKey`), the 我的 → 设备 route is built (`routeBuilt`), the server takes a phone key
 * (`stepUpServerTakesDeviceKey`) and this phone has none yet. Offering it confirms nothing: tapping it cancels the action.
 */
export function canOfferRegisterPhone(input: {
  onPhone: boolean;
  canHoldKey: boolean;
  routeBuilt: boolean;
  methods: AuthStepUpMethodsResponseV1 | null;
  phoneHasKey: boolean;
}): boolean {
  return input.onPhone && input.canHoldKey && input.routeBuilt && stepUpServerTakesDeviceKey(input.methods) && !input.phoneHasKey;
}

export const STEP_UP_WEB_ONLY_WHY_COPY: Readonly<Record<StepUpWebOnlyWhyV1, { zh: string; en: string }>> = {
  mail_down: {
    zh: '服务器现在发不了验证码邮件，所以这台手机不能用邮箱验证码确认。',
    en: 'The server cannot send code e-mails right now, so this phone cannot confirm with an e-mail code.',
  },
  no_email: {
    zh: '这个账户没有登记邮箱，收不到验证码，所以这台手机不能用邮箱验证码确认。',
    en: 'This account has no e-mail to send a code to, so this phone cannot confirm with an e-mail code.',
  },
  other: STEP_UP_COPY.webOnly,
};

export const STEP_UP_REGISTER_PHONE_COPY = {
  line: {
    zh: '登记这台手机以后，就能用面容或指纹确认是你本人。也可以重新登录，或者到网页上确认。',
    en: 'Once this phone is registered you can confirm with face or fingerprint. You can also sign in again, or confirm on the web.',
  },
  noPhoneLine: { zh: '可以重新登录，或者到网页上确认。', en: 'You can sign in again, or confirm on the web.' },
  button: { zh: '去登记这台手机', en: 'Register this phone' },
} as const;

/** The sheet's lines when the e-mail code is out: why, then what to do. */
export function stepUpWebOnlyLines(why: StepUpWebOnlyWhyV1, canRegisterPhone: boolean): Array<{ zh: string; en: string }> {
  if (why === 'other' && !canRegisterPhone) return [STEP_UP_COPY.webOnly];
  const first = why === 'other' ? { zh: '这台手机现在不能用邮箱验证码确认。', en: 'This phone cannot confirm with an e-mail code right now.' } : STEP_UP_WEB_ONLY_WHY_COPY[why];
  return [first, canRegisterPhone ? STEP_UP_REGISTER_PHONE_COPY.line : STEP_UP_REGISTER_PHONE_COPY.noPhoneLine];
}

/** After these failures the sheet switches to 到网页上确认 / 重新登录. */
export function stepUpFallsBackToWeb(failure: StepUpFailureV1): boolean {
  return failure === 'method_unavailable' || failure === 'email_unavailable' || failure === 'not_allowed';
}
