/**
 * D-121 (owner 11-30, decision 1): the phone renews its sign-in on start and on coming to the foreground when less than
 * half of the token's lifetime is left. A failed renewal keeps the old token and never signs out.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { createSessionRenewal } from '../sessionRenewal';

const DAY = 86400;
const NOW = Math.floor(Date.now() / 1000);
/** A JWT-shaped string (signature not checked by the phone) issued `ageDays` ago, living `lifeDays`. */
function token(ageDays: number, lifeDays = 7, tag = 'a') {
  const iat = NOW - ageDays * DAY;
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'HS256' })}.${part({ sub: 'u1', iat, exp: iat + lifeDays * DAY, tag })}.sig`;
}
const httpError = (status: number) => Object.assign(new Error(`Request failed: ${status}`), { status });

function harness(start: string, opts: { signedIn?: boolean; request?: () => Promise<any> } = {}) {
  const held = { token: start as string | null, replaced: [] as Array<[string, string]> };
  const request = jest.fn(opts.request ?? (async () => ({ ok: true, access_token: token(0, 7, 'new'), expiresAt: NOW + 7 * DAY })));
  const renewal = createSessionRenewal({
    isSignedIn: () => opts.signedIn ?? true,
    currentToken: () => held.token,
    replaceToken: async (oldToken, newToken) => {
      if (held.token !== oldToken) return false;
      held.token = newToken;
      held.replaced.push([oldToken, newToken]);
      return true;
    },
    request: request as any,
    nowMs: () => NOW * 1000,
  });
  return { held, request, renewal };
}

describe('createSessionRenewal', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  afterEach(() => warn.mockClear());

  it('more than half the lifetime left: no call', async () => {
    const { request, renewal, held } = harness(token(3));
    expect(await renewal.maybeRenew()).toBe('not-due');
    expect(request).not.toHaveBeenCalled();
    expect(held.replaced).toEqual([]);
  });

  it('less than half left: one call, and the new token replaces the old one', async () => {
    const old = token(4);
    const { request, renewal, held } = harness(old);
    expect(await renewal.maybeRenew()).toBe('renewed');
    expect(request).toHaveBeenCalledTimes(1);
    expect(held.replaced).toEqual([[old, token(0, 7, 'new')]]);
  });

  it('a guest or nobody signed in: no call', async () => {
    const { request, renewal } = harness(token(5), { signedIn: false });
    expect(await renewal.maybeRenew()).toBe('not-signed-in');
    expect(request).not.toHaveBeenCalled();
  });

  it('an unreadable or already run-out token: no call', async () => {
    for (const t of ['not-a-jwt', token(8)]) {
      const { request, renewal } = harness(t);
      expect(await renewal.maybeRenew()).toBe('not-due');
      expect(request).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['no network', () => Promise.reject(new TypeError('Network request failed')), 'failed'],
    ['a server error', () => Promise.reject(httpError(502)), 'failed'],
    ['a 401', () => Promise.reject(httpError(401)), 'failed'],
    ['an odd body', () => Promise.resolve({ ok: true }), 'failed'],
    ['90 days since signing in (403)', () => Promise.reject(httpError(403)), 'refused'],
  ])('%s: the old token stays, nobody is signed out', async (_label, request, outcome) => {
    const old = token(5);
    const { renewal, held } = harness(old, { request });
    expect(await renewal.maybeRenew()).toBe(outcome);
    expect(held.token).toBe(old);
    expect(held.replaced).toEqual([]);
    for (const call of warn.mock.calls) expect(call.join(' ')).not.toContain(old);
  });

  it('after a 403 the same token is not asked about again; a new sign-in is', async () => {
    const { renewal, request, held } = harness(token(5), { request: () => Promise.reject(httpError(403)) });
    await renewal.maybeRenew();
    expect(await renewal.maybeRenew()).toBe('refused');
    expect(request).toHaveBeenCalledTimes(1);
    held.token = token(5, 7, 'signed-in-again');
    await renewal.maybeRenew();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('two calls at once ask the server once', async () => {
    const { renewal, request } = harness(token(5));
    const [a, b] = await Promise.all([renewal.maybeRenew(), renewal.maybeRenew()]);
    expect([a, b]).toEqual(['renewed', 'busy']);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('the app moved on to another sign-in meanwhile: the answer is dropped', async () => {
    const h = harness(token(5), {
      request: async () => {
        h.held.token = token(0, 7, 'other');
        return { ok: true, access_token: token(0, 7, 'new'), expiresAt: NOW + 7 * DAY };
      },
    });
    expect(await h.renewal.maybeRenew()).toBe('moved-on');
    expect(h.held.token).toBe(token(0, 7, 'other'));
  });
});

describe('wired through the auth store', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('a due token is swapped in the API client, the store and SecureStore; a refusal changes nothing', async () => {
    let app: any;
    jest.isolateModules(() => {
      app = { api: require('../api'), auth: require('../../stores/authStore'), secure: require('expo-secure-store') };
    });
    const old = token(4);
    const fresh = token(0, 7, 'new');
    app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
    await app.auth.useAuthStore.getState().setAuth({ id: 'u1', agentrixId: 'ax-1', roles: ['user'] }, old);
    const asked: Array<[string, string, string | undefined]> = [];
    let answer = () => ({ ok: true, status: 200, json: async () => ({ ok: true, access_token: fresh, expiresAt: NOW + 7 * DAY }) });
    global.fetch = jest.fn(async (url: unknown, init: any) => {
      asked.push([String(url), init?.method, init?.headers?.Authorization]);
      return answer();
    }) as unknown as typeof fetch;

    expect(await app.auth.renewSessionIfDue()).toBe('renewed');
    expect(asked).toEqual([['https://api.example/api/auth/renew', 'POST', `Bearer ${old}`]]);
    expect(app.api.getApiConfig().token).toBe(fresh);
    expect(app.auth.useAuthStore.getState().token).toBe(fresh);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
    expect(await app.secure.getItemAsync('clawlink_token')).toBe(fresh);

    // The new token is fresh: nothing more to do.
    expect(await app.auth.renewSessionIfDue()).toBe('not-due');
    expect(asked).toHaveLength(1);

    // A later due token that the server refuses stays, signed in.
    const later = token(5, 7, 'later');
    await app.auth.useAuthStore.getState().setAuth({ id: 'u1', agentrixId: 'ax-1', roles: ['user'] }, later);
    answer = () => ({ ok: false, status: 403, text: async () => JSON.stringify({ code: 'session_renew_limit_reached' }) }) as any;
    expect(await app.auth.renewSessionIfDue()).toBe('refused');
    expect(app.api.getApiConfig().token).toBe(later);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
    expect(await app.secure.getItemAsync('clawlink_token')).toBe(later);
  });

  it('a guest token is never sent to /auth/renew', async () => {
    let app: any;
    jest.isolateModules(() => {
      app = { api: require('../api'), auth: require('../../stores/authStore') };
    });
    app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
    app.auth.useAuthStore.getState().setGuest(token(5));
    global.fetch = jest.fn() as unknown as typeof fetch;
    expect(await app.auth.renewSessionIfDue()).toBe('not-signed-in');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('App.tsx asks on start and on coming to the foreground', () => {
  const app = fs.readFileSync(path.join(__dirname, '../../../App.tsx'), 'utf8');
  it('after the server confirmed the sign-in on start', () => {
    expect(app).toMatch(/if \(answer\.kind === 'signed-in'\) \{\s*await useFreshUser\(answer\.me\);[\s\S]{0,200}void renewSessionIfDue\(\);/);
  });
  it('each time the app becomes active', () => {
    expect(app).toMatch(/const handleAppStateChange = \(state: AppStateStatus\) => \{[\s\S]{0,400}if \(state === 'active'\) void renewSessionIfDue\(\);/);
  });
});
