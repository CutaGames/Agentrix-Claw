/**
 * m154 fix 3: in mainland China our server answers but Google does not. One short check per run tells the sign-in page,
 * the Gmail connect button and the search button; it does not blame Google when our own server is out of reach too.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  GOOGLE_PROBE_TIMEOUT_MS,
  GOOGLE_PROBE_URL,
  GOOGLE_UNREACHABLE_RECHECK_MS,
  GOOGLE_UNREACHABLE_SIGN_IN_LINE,
  checkGoogleReachable,
  googleReachabilityNow,
  resetGoogleReachabilityForTests,
} from '../googleReachability';
import { markReachable, markUnreachable } from '../connectivity';
import { LOGIN_METHODS, googleLastWhenUnreachable, loginScreenLayout } from '../loginOptions';
import { composioToolkitNeedsGoogle } from '../composioConnect';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

beforeEach(() => {
  resetGoogleReachabilityForTests();
  markReachable();
});
afterEach(() => {
  jest.useRealTimers();
  markReachable();
});

describe('the Google check', () => {
  it('reachable: any HTTP answer, asked once per run', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init: { method: string; signal?: AbortSignal }) => ({ status: 204 }));
    expect(await checkGoogleReachable(fetchImpl)).toBe('reachable');
    expect(await checkGoogleReachable(fetchImpl)).toBe('reachable');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(GOOGLE_PROBE_URL);
    expect(googleReachabilityNow()).toBe('reachable');
  });

  it('unreachable: the request fails while our server answers; kept for a minute', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await checkGoogleReachable(fetchImpl)).toBe('unreachable');
    expect(await checkGoogleReachable(fetchImpl)).toBe('unreachable');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('m154 review #4: unreachable is asked again after a minute (a VPN turned on); reachable is kept', async () => {
    let clock = 1_000_000;
    const now = () => clock;
    const failing = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await checkGoogleReachable(failing, GOOGLE_PROBE_TIMEOUT_MS, now)).toBe('unreachable');
    clock += GOOGLE_UNREACHABLE_RECHECK_MS - 1;
    expect(googleReachabilityNow(clock)).toBe('unreachable');
    expect(await checkGoogleReachable(failing, GOOGLE_PROBE_TIMEOUT_MS, now)).toBe('unreachable');
    expect(failing).toHaveBeenCalledTimes(1);
    clock += 1;
    expect(googleReachabilityNow(clock)).toBeNull();
    const answering = jest.fn(async () => ({ status: 204 }));
    expect(await checkGoogleReachable(answering, GOOGLE_PROBE_TIMEOUT_MS, now)).toBe('reachable');
    clock += 10 * GOOGLE_UNREACHABLE_RECHECK_MS;
    expect(await checkGoogleReachable(answering, GOOGLE_PROBE_TIMEOUT_MS, now)).toBe('reachable');
    expect(answering).toHaveBeenCalledTimes(1);
  });

  it('the hook asks again when the app comes back while Google was unreachable', () => {
    const hook = read('src/hooks/useGoogleReachability.ts');
    expect(hook).toContain("if (state !== 'unreachable') return undefined;");
    expect(hook).toContain("if (next === 'active') setAttempt((n) => n + 1);");
  });

  it('times out: no answer within 4 s counts as unreachable', async () => {
    jest.useFakeTimers();
    expect(GOOGLE_PROBE_TIMEOUT_MS).toBe(4_000);
    let signal: AbortSignal | undefined;
    const fetchImpl = jest.fn((_url: string, init: { method: string; signal?: AbortSignal }) => {
      signal = init.signal;
      return new Promise<never>(() => {});
    });
    const result = checkGoogleReachable(fetchImpl);
    await jest.advanceTimersByTimeAsync(GOOGLE_PROBE_TIMEOUT_MS);
    expect(await result).toBe('unreachable');
    expect(signal?.aborted).toBe(true);
  });

  it('our server out of reach too: says nothing about Google, keeps nothing, asks again later', async () => {
    markUnreachable();
    const failing = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await checkGoogleReachable(failing)).toBe('unknown');
    expect(googleReachabilityNow()).toBeNull();
    markReachable();
    const answering = jest.fn(async () => ({ status: 204 }));
    expect(await checkGoogleReachable(answering)).toBe('reachable');
    expect(answering).toHaveBeenCalledTimes(1);
  });

  it('callers at the same time share one request', async () => {
    const fetchImpl = jest.fn(async () => ({ status: 204 }));
    const [a, b] = await Promise.all([checkGoogleReachable(fetchImpl), checkGoogleReachable(fetchImpl)]);
    expect([a, b]).toEqual(['reachable', 'reachable']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('the sign-in page', () => {
  const main = [LOGIN_METHODS.email_code, LOGIN_METHODS.google, LOGIN_METHODS.apple];
  const more = [LOGIN_METHODS.email_password, LOGIN_METHODS.openclaw];

  it('Google reachable: the layout is unchanged', () => {
    const shown = loginScreenLayout({ primary: main, more });
    expect(googleLastWhenUnreachable(shown, false)).toBe(shown);
  });

  it('Google unreachable: Google goes after the email code and Apple, never the solid button', () => {
    const shown = googleLastWhenUnreachable(loginScreenLayout({ primary: main, more }), true);
    expect(shown.main.map((m) => m.id)).toEqual(['email_code', 'apple', 'google']);
  });

  it('Google the only main button: the first 更多方式 method takes the solid place', () => {
    const shown = googleLastWhenUnreachable(loginScreenLayout({ primary: [LOGIN_METHODS.google], more }), true);
    expect(shown.main.map((m) => m.id)).toEqual(['email_password', 'google']);
    expect(shown.more.map((m) => m.id)).toEqual(['openclaw']);
  });

  it('the screen shows the line under Google and points to the email code', () => {
    expect(GOOGLE_UNREACHABLE_SIGN_IN_LINE.zh).toBe('当前网络连不上 Google，请用邮箱验证码登录。');
    const login = read('src/screens/auth/LoginScreen.tsx');
    expect(login).toContain("const googleUnreachable = googleReach === 'unreachable';");
    expect(login).toContain('googleLastWhenUnreachable(loginScreenLayout(layout), googleUnreachable)');
    expect(login).toContain('testID="login-google-unreachable"');
  });
});

describe('Gmail in 我的 → 连接', () => {
  it('Gmail needs Google; Notion and GitHub do not', () => {
    expect(composioToolkitNeedsGoogle('gmail')).toBe(true);
    expect(composioToolkitNeedsGoogle('notion')).toBe(false);
    expect(composioToolkitNeedsGoogle('github')).toBe(false);
  });

  it('connect asks first when Google is out of reach', () => {
    const screen = read('src/screens/four-zone/MyConnectionsScreen.tsx');
    expect(screen).toContain("if (!composioToolkitNeedsGoogle(toolkit) || googleReach !== 'unreachable') {");
    expect(screen).toContain('onPress={() => startConnect(toolkit)}');
    expect(screen).not.toContain('onPress={() => connect.mutate(toolkit)} accessibilityRole');
  });
});
