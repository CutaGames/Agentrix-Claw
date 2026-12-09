/**
 * loginOptions — which sign-in methods the phone shows, and in what order (E84 A, E86; I-049, I-051, I-052;
 * `briefs/login-simplify-v1.md`).
 *
 * The server says which methods it can serve right now (`GET /api/auth/providers`, contract
 * `shared/types/auth-providers.ts`); the split into main buttons and "更多方式" comes from the contract's own
 * `splitAuthProvidersV1`, so the phone, the Web and the desktop cannot drift. A method the server cannot serve
 * is not shown. What the phone adds:
 * - Apple: on iOS it needs `nativeSdk` or `browserRedirect`; on Android only `browserRedirect` (no native SDK).
 * - "连接自己部署的服务器" (a self-hosted OpenClaw-compatible instance; method id `openclaw`) does not depend
 *   on this server's configuration: always under "更多方式", last.
 * - "先逛逛" (guest) is always shown by the screen.
 * Pure, so the layout is pinned by a test.
 */
import {
  AUTH_PROVIDER_PRIMARY_V1,
  splitAuthProvidersV1,
  type AuthProviderIdV1,
  type AuthProvidersResponseV1,
} from '../../shared/types/auth-providers';
import { SESSION_USER_INACTIVE_SIGN_IN_TEXT_V1, isUserInactiveErrorV1, isUserInactiveMessageV1 } from '../../shared/types/session-revocation';

export type LoginMethodId = 'google' | 'apple' | 'email_code' | 'email_password' | 'wallet' | 'x' | 'discord' | 'telegram' | 'openclaw';

export interface LoginMethod {
  id: LoginMethodId;
  label: { zh: string; en: string };
  /** A one- or two-character mark drawn in a circle next to the label. */
  mark: string;
  /** Literal, so the Maestro selector check can find it. */
  testId: string;
}

export const LOGIN_METHODS: Readonly<Record<LoginMethodId, LoginMethod>> = {
  email_code: { id: 'email_code', label: { zh: '用邮箱验证码继续', en: 'Continue with an email code' }, mark: '@', testId: 'login-email-code' },
  google: { id: 'google', label: { zh: '用 Google 继续', en: 'Continue with Google' }, mark: 'G', testId: 'login-google' },
  apple: { id: 'apple', label: { zh: '用 Apple 继续', en: 'Continue with Apple' }, mark: 'A', testId: 'login-apple' },
  email_password: { id: 'email_password', label: { zh: '邮箱和密码', en: 'Email and password' }, mark: '✉', testId: 'login-email-password' },
  wallet: { id: 'wallet', label: { zh: '连接钱包', en: 'Connect a wallet' }, mark: 'W', testId: 'login-wallet' },
  x: { id: 'x', label: { zh: 'X', en: 'X' }, mark: 'X', testId: 'login-x' },
  discord: { id: 'discord', label: { zh: 'Discord', en: 'Discord' }, mark: 'D', testId: 'login-discord' },
  telegram: { id: 'telegram', label: { zh: 'Telegram', en: 'Telegram' }, mark: 'T', testId: 'login-telegram' },
  // The id and test id stay `openclaw` (Maestro selectors, sign-in function); what the person reads does not
  // use the retired names (T7 r1, 10-16).
  openclaw: { id: 'openclaw', label: { zh: '连接自己部署的服务器', en: 'Connect your own server' }, mark: 'S', testId: 'login-openclaw' },
};

/** Where "服务条款" and "隐私政策" under the sign-in buttons open (same pages as 设置 → 关于). */
export const LOGIN_LEGAL_URLS = {
  terms: 'https://agentrix.top/terms',
  privacy: 'https://agentrix.top/privacy',
} as const;

/** Contract id → the phone's method. */
const FROM_CONTRACT: Readonly<Record<AuthProviderIdV1, LoginMethodId>> = {
  email_code: 'email_code',
  google: 'google',
  apple: 'apple',
  discord: 'discord',
  x: 'x',
  telegram: 'telegram',
  wallet: 'wallet',
  password: 'email_password',
};

/** Display order inside "更多方式" (the contract decides which, the phone decides the order). */
const MORE_ORDER: readonly LoginMethodId[] = ['email_password', 'wallet', 'x', 'discord', 'telegram'];

export interface LoginLayout {
  primary: LoginMethod[];
  more: LoginMethod[];
}

export function loginLayout(providers: AuthProvidersResponseV1 | null, platform: string): LoginLayout {
  const split = splitAuthProvidersV1(providers);
  const apple = providers?.providers.find((item) => item.id === 'apple');
  const appleUsable = !!apple && apple.available && (apple.browserRedirect || (platform === 'ios' && apple.nativeSdk));
  const usable = (id: AuthProviderIdV1) => id !== 'apple' || appleUsable;
  const primaryIds = split.primary.filter(usable).map((id) => FROM_CONTRACT[id]);
  const moreSet = new Set(split.more.filter(usable).map((id) => FROM_CONTRACT[id]));
  return {
    primary: primaryIds.map((id) => LOGIN_METHODS[id]),
    more: [...MORE_ORDER.filter((id) => moreSet.has(id)), 'openclaw' as const].map((id) => LOGIN_METHODS[id]),
  };
}

/**
 * What the screen draws (T7 r1, 10-16): the page always has one clear way in.
 * - The first main button is drawn solid; the others stay outlined.
 * - When the server offers no main method (staging today serves only email + password and a wallet), the
 *   first usable "更多方式" method is drawn as the main button, instead of opening the whole list under a
 *   "收起" toggle with nothing above it. The self-hosted server option is never promoted.
 * - Only when nothing at all can be promoted does "更多方式" open by itself.
 */
export interface LoginScreenLayout {
  main: LoginMethod[];
  more: LoginMethod[];
  openMore: boolean;
}

export function loginScreenLayout(layout: LoginLayout): LoginScreenLayout {
  if (layout.primary.length > 0) return { main: layout.primary, more: layout.more, openMore: false };
  const promoted = layout.more.find((method) => method.id !== 'openclaw');
  if (!promoted) return { main: [], more: layout.more, openMore: true };
  return { main: [promoted], more: layout.more.filter((method) => method.id !== promoted.id), openMore: false };
}

/**
 * m154 fix 3: when this network cannot reach Google, 「用 Google 继续」 goes after the other main buttons (the email code
 * is already first), so it is never the solid one; if it was the only main button, the first usable 更多方式 method
 * takes the solid place. Google stays listed: the check can be wrong, and a VPN may come on later.
 */
export function googleLastWhenUnreachable(shown: LoginScreenLayout, googleUnreachable: boolean): LoginScreenLayout {
  if (!googleUnreachable) return shown;
  const google = shown.main.find((method) => method.id === 'google');
  if (!google) return shown;
  const others = shown.main.filter((method) => method.id !== 'google');
  if (others.length > 0) return { ...shown, main: [...others, google] };
  const promoted = shown.more.find((method) => method.id !== 'openclaw');
  if (!promoted) return shown;
  return { main: [promoted, google], more: shown.more.filter((method) => method.id !== promoted.id), openMore: false };
}

/** The main-button order the contract uses, re-exported for the screen's comment and the tests. */
export const LOGIN_PRIMARY_ORDER = AUTH_PROVIDER_PRIMARY_V1;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /^\d{4,8}$/;

export function isLoginEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

export function isLoginCode(value: string): boolean {
  return CODE.test(value.trim());
}

export const EMAIL_CODE_RESEND_SECONDS = 60;

/**
 * L8-9 item 5: a frozen account (server code `user_inactive`) gets one sentence in the app language with the support
 * address instead of the server's mixed text; null for any other error.
 */
export function frozenSignInText(error: unknown, language: 'zh' | 'en'): string | null {
  if (isUserInactiveErrorV1(error)) return SESSION_USER_INACTIVE_SIGN_IN_TEXT_V1[language];
  // L8-13 item 10: after Google / Apple / Discord / X in the browser the redirect carries only the server's message, which
  // `parseCallbackUrl` throws as a plain Error without a code.
  return error instanceof Error && isUserInactiveMessageV1(error.message) ? SESSION_USER_INACTIVE_SIGN_IN_TEXT_V1[language] : null;
}

/** HTTP reason phrases the server sends as the whole message (Nest's default exception bodies). */
const HTTP_REASON_PHRASES = new Set([
  'unauthorized', 'forbidden', 'bad request', 'not found', 'conflict', 'too many requests', 'internal server error',
  'bad gateway', 'service unavailable', 'gateway timeout', 'request timeout', 'unprocessable entity', 'invalid credentials',
]);
const CJK = /[\u3400-\u9fff]/;

/**
 * Production QA (12-06): a wrong password showed 「登录失败 / Unauthorized」 on a Chinese phone. A server message is shown
 * only when it says more than a bare HTTP reason phrase and, in Chinese, when it is Chinese; otherwise the screen's own
 * fallback sentence (null here).
 */
export function signInServerMessage(error: unknown, language: 'zh' | 'en'): string | null {
  const raw = (error as { message?: unknown } | null)?.message;
  if (typeof raw !== 'string') return null;
  const message = raw.trim();
  if (!message || message.length > 200) return null;
  if (HTTP_REASON_PHRASES.has(message.toLowerCase().replace(/[.!]+$/, ''))) return null;
  if (/^(http )?\d{3}\b/i.test(message)) return null;
  if (language === 'zh' && !CJK.test(message)) return null;
  return message;
}

/**
 * Q-3 (11-21 walk-through): with no network a sign-in request waited for the system, about 80 s, then said
 * "Network request failed" in English. The sign-in page's own requests give up after `SIGN_IN_TIMEOUT_MS` and say
 * so in the app language (the screen shows an error's `localized` text first).
 */
export const SIGN_IN_TIMEOUT_MS = 15_000;

export const SIGN_IN_UNREACHABLE_TEXT: { readonly en: string; readonly zh: string } = {
  en: "Can't reach the server. Check your connection and try again.",
  zh: '连不上服务器，请检查网络后再试。',
};

const SIGN_IN_UNREACHABLE_NAME = 'SignInUnreachableError';

export function signInUnreachableError(): Error & { localized: { en: string; zh: string } } {
  return Object.assign(new Error(SIGN_IN_UNREACHABLE_TEXT.en), { name: SIGN_IN_UNREACHABLE_NAME, localized: { ...SIGN_IN_UNREACHABLE_TEXT } });
}

/** No answer at all: no network, the server out of reach, or the request was stopped. An HTTP error has a status and is not this. */
export function isSignInUnreachable(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if (typeof (error as { status?: unknown }).status === 'number') return false;
  const name = (error as { name?: unknown }).name;
  if (name === 'AbortError' || name === SIGN_IN_UNREACHABLE_NAME) return true;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && /network request failed|failed to fetch|network error|aborted/i.test(message);
}

/**
 * Runs one sign-in request with a deadline. The request gets an abort signal; at the deadline it is aborted and the
 * caller gets `signInUnreachableError()` even if the transport ignores the signal. A network failure before the
 * deadline becomes the same error; anything else (a 4xx or 5xx answer) passes through unchanged.
 */
export async function withSignInTimeout<T>(run: (signal: AbortSignal | undefined) => Promise<T>, timeoutMs: number = SIGN_IN_TIMEOUT_MS): Promise<T> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort();
      reject(signInUnreachableError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller?.signal), deadline]);
  } catch (error) {
    throw isSignInUnreachable(error) ? signInUnreachableError() : error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** M-28: the password page offers the email code as the way out of a forgotten password, only when the server serves it. */
export function emailCodeOffered(layout: LoginLayout): boolean {
  return [...layout.primary, ...layout.more].some((method) => method.id === 'email_code');
}
