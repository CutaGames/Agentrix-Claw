/**
 * M-19 (mobile-audit, 11-21): two fixes on the sign-in page.
 * - Q-3: with no network the sign-in requests waited for the system (about 80 s) and then said "Network request failed"
 *   in English. Each of the five sign-in requests now has a 15 s deadline and a two-language "can't reach the server".
 * - M-28 (Q-11): the email + password page says it is for accounts that have a password, and offers the email code for a
 *   forgotten one, only when the server serves email codes (I-058: not when the provider list could not be read).
 */
import { describe, it, expect, jest, afterEach } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { AUTH_PROVIDER_IDS, decodeAuthProvidersResponseV1, type AuthProviderIdV1 } from '../../../shared/types/auth-providers';
import {
  SIGN_IN_TIMEOUT_MS,
  SIGN_IN_UNREACHABLE_TEXT,
  emailCodeOffered,
  isSignInUnreachable,
  loginLayout,
  signInUnreachableError,
  withSignInTimeout,
} from '../loginOptions';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function providers(available: AuthProviderIdV1[]) {
  return decodeAuthProvidersResponseV1({
    schemaVersion: 1,
    providers: AUTH_PROVIDER_IDS.map((id) => {
      const on = available.includes(id);
      return { id, available: on, ...(on ? {} : { reason: 'not_configured' }), browserRedirect: on && id !== 'wallet' && id !== 'password', nativeSdk: false };
    }),
  });
}

function abortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

afterEach(() => {
  jest.useRealTimers();
});

describe('Q-3: which failures mean "no answer"', () => {
  it('counts no network, a stopped request and its own error', () => {
    expect(isSignInUnreachable(new TypeError('Network request failed'))).toBe(true);
    expect(isSignInUnreachable(new TypeError('Failed to fetch'))).toBe(true);
    expect(isSignInUnreachable(abortError())).toBe(true);
    expect(isSignInUnreachable(signInUnreachableError())).toBe(true);
  });

  it('does not count an answer from the server, a plain error or a non-error', () => {
    expect(isSignInUnreachable(Object.assign(new Error('Invalid credentials'), { status: 401 }))).toBe(false);
    expect(isSignInUnreachable(Object.assign(new Error('Server error (502). Please try again later.'), { status: 502 }))).toBe(false);
    expect(isSignInUnreachable(Object.assign(new Error('Network request failed'), { status: 0 }))).toBe(false);
    expect(isSignInUnreachable(new Error('Guest token not returned by server'))).toBe(false);
    expect(isSignInUnreachable(null)).toBe(false);
    expect(isSignInUnreachable(undefined)).toBe(false);
    expect(isSignInUnreachable('Network request failed')).toBe(false);
  });

  it('says it in both languages, without the English transport message', () => {
    const error = signInUnreachableError();
    expect(error.localized).toEqual({ en: SIGN_IN_UNREACHABLE_TEXT.en, zh: SIGN_IN_UNREACHABLE_TEXT.zh });
    expect(error.localized.zh).toBe('连不上服务器，请检查网络后再试。');
    expect(error.localized.zh).not.toMatch(/Network|request|failed/i);
    expect(error.message).toBe(SIGN_IN_UNREACHABLE_TEXT.en);
  });
});

describe('Q-3: withSignInTimeout', () => {
  it('gives up after 15 s, aborts the request and says the server is out of reach', async () => {
    jest.useFakeTimers();
    expect(SIGN_IN_TIMEOUT_MS).toBe(15_000);
    let seen: AbortSignal | undefined;
    const pending = withSignInTimeout((signal) => {
      seen = signal;
      return new Promise<never>(() => undefined);
    });
    const outcome = pending.then(
      () => 'resolved',
      (error: unknown) => error,
    );
    jest.advanceTimersByTime(SIGN_IN_TIMEOUT_MS - 1);
    await Promise.resolve();
    expect(seen?.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    const error = (await outcome) as { localized?: { en: string; zh: string } };
    expect(seen?.aborted).toBe(true);
    expect(error.localized?.zh).toBe(SIGN_IN_UNREACHABLE_TEXT.zh);
  });

  it('turns an early network failure into the same message', async () => {
    await expect(withSignInTimeout(() => Promise.reject(new TypeError('Network request failed')))).rejects.toMatchObject({
      localized: { zh: SIGN_IN_UNREACHABLE_TEXT.zh },
    });
  });

  it('passes a server answer and a server error through unchanged', async () => {
    await expect(withSignInTimeout(async () => ({ access_token: 'x' }))).resolves.toEqual({ access_token: 'x' });
    const refused = Object.assign(new Error('Invalid credentials'), { status: 401 });
    await expect(withSignInTimeout(() => Promise.reject(refused))).rejects.toBe(refused);
  });

  it('stops its timer once the request settles', async () => {
    jest.useFakeTimers();
    await withSignInTimeout(async () => 'ok');
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('Q-3: the five sign-in requests use the deadline', () => {
  const auth = read('src/services/auth.ts');

  it.each(['/auth/email/send-code', '/auth/email/verify-code', '/auth/login', '/auth/register', '/auth/guest'])('%s', (route) => {
    const at = auth.indexOf(`'${route}'`);
    expect(at).toBeGreaterThan(0);
    expect(auth.indexOf(`'${route}'`, at + 1)).toBe(-1);
    const before = auth.slice(Math.max(0, at - 160), at);
    const after = auth.slice(at, at + 260);
    expect(before).toMatch(/withSignInTimeout\(\(signal\) =>\s*apiFetch(<[^>]*>)?\($/);
    expect(after).toMatch(/^'[^']+', \{[\s\S]*?\n\s+signal,\n\s+\}\),\n\s+\);/);
  });
});

describe('M-28: the email + password page', () => {
  const screen = read('src/screens/auth/LoginScreen.tsx');

  it('offers the email code for a forgotten password only when the server serves it', () => {
    expect(emailCodeOffered(loginLayout(providers(['email_code', 'google', 'password']), 'android'))).toBe(true);
    expect(emailCodeOffered(loginLayout(providers(['password', 'wallet']), 'android'))).toBe(false);
    expect(emailCodeOffered(loginLayout(null, 'android'))).toBe(false);
  });

  it('shows the way out only on the sign-in side, and it opens the email code with the same address', () => {
    expect(screen).toMatch(/\{!isSignUp && emailCodeOffered\(layout\) \? \(\s*<TouchableOpacity[^>]*onPress=\{forgotPassword\}[^>]*testID="login-email-password-forgot"/);
    expect(screen).toContain("zh: '忘记密码？用邮箱验证码登录'");
    const forgot = screen.slice(screen.indexOf('const forgotPassword = () => {'), screen.indexOf('const back = () => {'));
    expect(forgot).toContain("setMode('email_code')");
    expect(forgot).toContain("setPassword('')");
    expect(forgot).not.toContain('setEmail');
  });

  it('says the password side is for accounts that already have one', () => {
    expect(screen).toMatch(/\{isSignUp \? null : \(\s*<Text style=\{styles\.sub\} testID="login-email-password-hint">/);
    expect(screen).toContain("zh: '已经设过密码的账号在这里登录。'");
  });
});
