/**
 * Mobile audit M-25: the app signs this device out only when the server refuses the token (a 401 on "who am I").
 * No network, a timeout, a server error or an odd body keep the saved sign-in, because signing out also deletes the
 * wallet shard and the recovery code kept on the phone.
 *   - On start, the old code signed out whenever the one request failed, a dead network included.
 *   - While in use, an ordinary 401 did nothing: the app kept showing "signed in" while every request failed.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// Every real apiFetch call reads the platform through a lazy require('react-native') in appInstallHeaders.ts, and jest
// remembers for the whole worker process how that require resolved the first time. Without this stub the tests below
// would settle it as "the real package", and appInstallHeaders.test.ts would fail whenever it ran later in the same worker.
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { apiFetch, setApiConfig, setSessionRevokedHandler, setUnauthorizedHandler, type UnauthorizedEvent } from '../api';
import {
  SESSION_PROBE_PATH,
  createSessionGuard,
  probeSession,
  startSessionProbe,
  startupSessionAction,
  type SessionGuardDeps,
  type SessionProbe,
} from '../sessionGuard';
import { SESSION_NOTICE_TEXT, getSessionNotice, setSessionNotice, subscribeSessionNotice } from '../sessionNotice';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

function respond(status: number, body: unknown, raw?: string) {
  const text = raw ?? JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
}

const httpError = (status: number) => Object.assign(new Error(`Request failed: ${status}`), { status });

/** Lets everything that was started without being awaited (the guard's own question) run to its end. */
async function settle() {
  for (let i = 0; i < 25; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('probeSession · what one answer to "who am I" means', () => {
  it('a profile with an id is "signed in" and carries the profile', async () => {
    const me = { id: 'u1', email: 'a@b.c' };
    await expect(probeSession(async () => me)).resolves.toEqual({ kind: 'signed-in', me });
  });

  it('only a 401 is "signed out"', async () => {
    await expect(probeSession(async () => Promise.reject(httpError(401)))).resolves.toEqual({ kind: 'signed-out' });
  });

  it('no network, a 403, a 5xx and a thrown non-error are "unknown", never "signed out"', async () => {
    const failures: unknown[] = [new TypeError('Network request failed'), httpError(403), httpError(500), httpError(502), 'boom', null];
    for (const failure of failures) {
      await expect(probeSession(async () => Promise.reject(failure))).resolves.toEqual({ kind: 'unknown', reason: 'unreachable' });
    }
  });

  it('a 200 without an id is "unknown" too', async () => {
    for (const body of [null, undefined, {}, { id: '' }, 'ok']) {
      await expect(probeSession(async () => body)).resolves.toEqual({ kind: 'unknown', reason: 'malformed' });
    }
  });
});

describe('startSessionProbe · the start screen does not wait forever', () => {
  it('an answer inside the wait is used as it is', async () => {
    const probe = startSessionProbe(1000, async () => ({ id: 'u1' }));
    await expect(probe.first).resolves.toEqual({ kind: 'signed-in', me: { id: 'u1' } });
    await expect(probe.settled).resolves.toEqual({ kind: 'signed-in', me: { id: 'u1' } });
  });

  it('a slow answer counts as "unknown / timeout" first, and still arrives later', async () => {
    let answer: (me: unknown) => void = () => undefined;
    const probe = startSessionProbe(20, () => new Promise((resolve) => {
      answer = resolve;
    }));
    await expect(probe.first).resolves.toEqual({ kind: 'unknown', reason: 'timeout' });
    answer({ id: 'u1' });
    await expect(probe.settled).resolves.toEqual({ kind: 'signed-in', me: { id: 'u1' } });
  });

  it('a slow refusal still arrives later as "signed out"', async () => {
    let refuse: (error: unknown) => void = () => undefined;
    const probe = startSessionProbe(20, () => new Promise((_resolve, reject) => {
      refuse = reject;
    }));
    await expect(probe.first).resolves.toEqual({ kind: 'unknown', reason: 'timeout' });
    refuse(httpError(401));
    await expect(probe.settled).resolves.toEqual({ kind: 'signed-out' });
  });

  it('with no wait, there is only the real answer', async () => {
    const probe = startSessionProbe(0, async () => Promise.reject(httpError(401)));
    expect(probe.first).toBe(probe.settled);
    await expect(probe.first).resolves.toEqual({ kind: 'signed-out' });
  });
});

describe('startupSessionAction · what the start does with the answer', () => {
  const signedIn: SessionProbe = { kind: 'signed-in', me: { id: 'u1' } };
  const signedOut: SessionProbe = { kind: 'signed-out' };
  const unknowns: SessionProbe[] = [
    { kind: 'unknown', reason: 'unreachable' },
    { kind: 'unknown', reason: 'timeout' },
    { kind: 'unknown', reason: 'malformed' },
  ];

  it('uses the fresh profile, with or without a saved one', () => {
    expect(startupSessionAction(signedIn, true)).toBe('use-fresh');
    expect(startupSessionAction(signedIn, false)).toBe('use-fresh');
  });

  it('signs out only on a refusal', () => {
    expect(startupSessionAction(signedOut, true)).toBe('sign-out');
    expect(startupSessionAction(signedOut, false)).toBe('sign-out');
  });

  it('with no answer it keeps the saved profile, or waits on the sign-in page when there is none to show', () => {
    for (const unknown of unknowns) {
      expect(startupSessionAction(unknown, true)).toBe('keep-saved');
      expect(startupSessionAction(unknown, false)).toBe('sign-in-page');
    }
  });
});

describe('createSessionGuard · a 401 while in use', () => {
  function setup(overrides: Partial<SessionGuardDeps> = {}) {
    const state = { signedIn: true, token: 'tok-1' as string | undefined, clock: 1_000_000 };
    const answers: SessionProbe[] = [];
    const probe = jest.fn(async (): Promise<SessionProbe> => answers.shift() ?? { kind: 'unknown', reason: 'unreachable' });
    const expire = jest.fn(async (_token: string) => {
      state.signedIn = false;
      state.token = undefined;
    });
    const guard = createSessionGuard({
      isSignedIn: () => state.signedIn,
      currentToken: () => state.token,
      probe,
      expire,
      now: () => state.clock,
      quietMs: 60_000,
      ...overrides,
    });
    return { state, answers, probe, expire, guard };
  }
  const event = (overrides: Partial<UnauthorizedEvent> = {}): UnauthorizedEvent => ({ path: '/things', token: 'tok-1', ...overrides });

  it('asks once, and signs out when the server refuses the token there as well', async () => {
    const { answers, probe, expire, guard } = setup();
    answers.push({ kind: 'signed-out' });
    await expect(guard.onUnauthorized(event())).resolves.toBe('expired');
    expect(probe).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledWith('tok-1');
  });

  it('does not sign out when the server still accepts the sign-in, and stays quiet for a while', async () => {
    const { state, answers, probe, expire, guard } = setup();
    answers.push({ kind: 'signed-in', me: { id: 'u1' } });
    await expect(guard.onUnauthorized(event())).resolves.toBe('still-valid');
    state.clock += 59_000;
    await expect(guard.onUnauthorized(event({ path: '/other' }))).resolves.toBe('ignored');
    expect(probe).toHaveBeenCalledTimes(1);
    state.clock += 2_000;
    answers.push({ kind: 'signed-out' });
    await expect(guard.onUnauthorized(event())).resolves.toBe('expired');
    expect(probe).toHaveBeenCalledTimes(2);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('does not sign out when there is no answer, and asks again next time', async () => {
    const { answers, probe, expire, guard } = setup();
    answers.push({ kind: 'unknown', reason: 'unreachable' }, { kind: 'unknown', reason: 'timeout' });
    await expect(guard.onUnauthorized(event())).resolves.toBe('unknown');
    await expect(guard.onUnauthorized(event())).resolves.toBe('unknown');
    expect(probe).toHaveBeenCalledTimes(2);
    expect(expire).not.toHaveBeenCalled();
  });

  it('several 401s at once make one question', async () => {
    const { answers, probe, expire, guard } = setup();
    answers.push({ kind: 'signed-out' });
    const results = await Promise.all([guard.onUnauthorized(event()), guard.onUnauthorized(event({ path: '/b' })), guard.onUnauthorized(event({ path: '/c' }))]);
    expect(results).toEqual(['expired', 'expired', 'expired']);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('a 401 on "who am I" itself is the answer: no second question', async () => {
    for (const refusedPath of [SESSION_PROBE_PATH, `${SESSION_PROBE_PATH}?fresh=1`]) {
      const { probe, expire, guard } = setup();
      await expect(guard.onUnauthorized(event({ path: refusedPath }))).resolves.toBe('expired');
      expect(probe).not.toHaveBeenCalled();
      expect(expire).toHaveBeenCalledTimes(1);
    }
  });

  it('a 401 on "who am I" ends the sign-in even inside the quiet time', async () => {
    const { answers, expire, guard } = setup();
    answers.push({ kind: 'signed-in', me: { id: 'u1' } });
    await guard.onUnauthorized(event());
    await expect(guard.onUnauthorized(event({ path: SESSION_PROBE_PATH }))).resolves.toBe('expired');
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('ignores a guest, the sign-in page, and a request sent with an earlier token', async () => {
    const guest = setup();
    guest.state.signedIn = false;
    await expect(guest.guard.onUnauthorized(event())).resolves.toBe('ignored');
    const stale = setup();
    await expect(stale.guard.onUnauthorized(event({ token: 'tok-0' }))).resolves.toBe('ignored');
    const empty = setup();
    await expect(empty.guard.onUnauthorized(event({ token: '' }))).resolves.toBe('ignored');
    for (const each of [guest, stale, empty]) {
      expect(each.probe).not.toHaveBeenCalled();
      expect(each.expire).not.toHaveBeenCalled();
    }
  });

  it('does not sign out a new sign-in because the old token was refused', async () => {
    const { state, expire, guard } = setup({
      probe: async () => {
        state.token = 'tok-2';
        return { kind: 'signed-out' };
      },
    });
    await expect(guard.onUnauthorized(event())).resolves.toBe('ignored');
    expect(expire).not.toHaveBeenCalled();
  });

  it('a question or a sign-out that throws does not break the next one', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    let calls = 0;
    const { expire, guard } = setup({
      probe: async () => {
        calls += 1;
        if (calls === 1) throw new Error('probe bug');
        return { kind: 'signed-out' };
      },
    });
    await expect(guard.onUnauthorized(event())).resolves.toBe('unknown');
    await expect(guard.onUnauthorized(event())).resolves.toBe('expired');
    expect(expire).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('apiFetch · tells the app about an ordinary 401', () => {
  const realFetch = global.fetch;
  const handler = jest.fn();
  const revoked = jest.fn();

  beforeEach(() => {
    handler.mockReset();
    revoked.mockReset();
    setApiConfig({ baseUrl: 'https://api.example/api', token: 'tok-1' });
    setUnauthorizedHandler(handler as unknown as (event: UnauthorizedEvent) => void);
    setSessionRevokedHandler(revoked as unknown as () => void);
  });
  afterEach(() => {
    global.fetch = realFetch;
    setUnauthorizedHandler(null);
    setSessionRevokedHandler(null);
    setApiConfig({ token: undefined });
  });

  it('a 401 calls the handler once with the path and the token that was sent, and still throws the server\'s message', async () => {
    global.fetch = jest.fn(async () => respond(401, { message: 'Unauthorized' })) as unknown as typeof fetch;
    await expect(apiFetch('/things?page=2')).rejects.toThrow('Unauthorized');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ path: '/things?page=2', token: 'tok-1' });
    expect(revoked).not.toHaveBeenCalled();
  });

  it('a 401 whose body is not JSON calls it too', async () => {
    global.fetch = jest.fn(async () => respond(401, null, 'Unauthorized')) as unknown as typeof fetch;
    await expect(apiFetch('/things')).rejects.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('a 401 that already ends the sign-in on purpose goes to the other handler only', async () => {
    for (const code of ['token_revoked', 'user_inactive']) {
      global.fetch = jest.fn(async () => respond(401, { code, message: 'ended' })) as unknown as typeof fetch;
      await expect(apiFetch('/things')).rejects.toThrow('ended');
    }
    expect(revoked).toHaveBeenCalledTimes(2);
    expect(handler).not.toHaveBeenCalled();
  });

  it('a 403, a 500, an HTML error page and a 200 never call it', async () => {
    for (const answer of [respond(403, { message: 'no' }), respond(500, { message: 'broken' }), respond(502, null, '<html>Bad Gateway</html>')]) {
      global.fetch = jest.fn(async () => answer) as unknown as typeof fetch;
      await expect(apiFetch('/things')).rejects.toThrow();
    }
    global.fetch = jest.fn(async () => respond(200, { ok: true })) as unknown as typeof fetch;
    await expect(apiFetch('/things')).resolves.toEqual({ ok: true });
    expect(handler).not.toHaveBeenCalled();
  });

  it('a 401 on a request sent without a token does not call it (a wrong password is not an expired sign-in)', async () => {
    setApiConfig({ token: undefined });
    global.fetch = jest.fn(async () => respond(401, { message: 'Invalid credentials' })) as unknown as typeof fetch;
    await expect(apiFetch('/auth/login')).rejects.toThrow('Invalid credentials');
    expect(handler).not.toHaveBeenCalled();
  });

  it('a handler that throws does not change the error the caller gets, and no handler is fine', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    setUnauthorizedHandler(() => {
      throw new Error('handler bug');
    });
    global.fetch = jest.fn(async () => respond(401, { message: 'Unauthorized' })) as unknown as typeof fetch;
    await expect(apiFetch('/things')).rejects.toThrow('Unauthorized');
    setUnauthorizedHandler(null);
    await expect(apiFetch('/things')).rejects.toThrow('Unauthorized');
    warn.mockRestore();
  });
});

describe('sessionNotice · the one line about the saved sign-in', () => {
  afterEach(() => setSessionNotice(null));

  it('tells its listeners once per change, and stops after unsubscribing', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeSessionNotice(listener);
    setSessionNotice('offline');
    setSessionNotice('offline');
    expect(getSessionNotice()).toBe('offline');
    expect(listener).toHaveBeenCalledTimes(1);
    setSessionNotice('expired');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    setSessionNotice(null);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getSessionNotice()).toBeNull();
  });

  it('has both languages for both lines', () => {
    for (const kind of ['expired', 'offline'] as const) {
      expect(SESSION_NOTICE_TEXT[kind].zh).toMatch(/[\u4e00-\u9fff]/);
      expect(SESSION_NOTICE_TEXT[kind].en).toMatch(/^[\x20-\x7e]+$/);
    }
  });
});

describe('wired through the auth store', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  /** A fresh copy of the API client, the store and the notice, signed in as u1 with a wallet shard on the phone. */
  async function signedInApp() {
    let app: any;
    jest.isolateModules(() => {
      app = {
        api: require('../api'),
        auth: require('../../stores/authStore'),
        notice: require('../sessionNotice'),
        secure: require('expo-secure-store'),
      };
    });
    app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
    await app.auth.useAuthStore.getState().setAuth({ id: 'u1', agentrixId: 'ax-1', roles: ['user'] }, 'tok-1');
    await app.secure.setItemAsync('mpc_shard_a', 'shard');
    return app;
  }

  /** Answers by path; a path that is not listed fails like a dead network. Returns the paths asked, in order. */
  function serve(routes: Record<string, () => Response>) {
    const asked: string[] = [];
    global.fetch = jest.fn(async (url: unknown) => {
      const asPath = String(url).replace('https://api.example/api', '');
      asked.push(asPath);
      const route = routes[asPath];
      if (!route) throw new TypeError('Network request failed');
      return route();
    }) as unknown as typeof fetch;
    return asked;
  }

  it('a 401, confirmed by "who am I": signed out, token gone, and the sign-in page says why', async () => {
    const app = await signedInApp();
    const asked = serve({
      '/things': () => respond(401, { message: 'Unauthorized' }),
      '/auth/me': () => respond(401, { message: 'Unauthorized' }),
    });
    await expect(app.api.apiFetch('/things')).rejects.toThrow('Unauthorized');
    await settle();
    expect(asked).toEqual(['/things', '/auth/me']);
    const state = app.auth.useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.user).toBeNull();
    expect(state.token).toBeNull();
    expect(app.api.getApiConfig().token).toBeUndefined();
    expect(await app.secure.getItemAsync('clawlink_token')).toBeNull();
    expect(app.notice.getSessionNotice()).toBe('expired');
    // Signing in again clears the line.
    await app.auth.useAuthStore.getState().setAuth({ id: 'u1', agentrixId: 'ax-1', roles: ['user'] }, 'tok-2');
    expect(app.notice.getSessionNotice()).toBeNull();
  });

  it('a 401 that "who am I" does not confirm: still signed in, and no second question right after', async () => {
    const app = await signedInApp();
    const asked = serve({
      '/things': () => respond(401, { message: 'Unauthorized' }),
      '/auth/me': () => respond(200, { id: 'u1' }),
    });
    await expect(app.api.apiFetch('/things')).rejects.toThrow('Unauthorized');
    await settle();
    await expect(app.api.apiFetch('/things')).rejects.toThrow('Unauthorized');
    await settle();
    expect(asked).toEqual(['/things', '/auth/me', '/things']);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
    expect(app.api.getApiConfig().token).toBe('tok-1');
    expect(app.notice.getSessionNotice()).toBeNull();
  });

  it('a 401 and then no network or a server error: still signed in, the wallet shard is still on the phone', async () => {
    for (const meRoute of [undefined, () => respond(500, { message: 'broken' }), () => respond(502, null, '<html>Bad Gateway</html>')]) {
      const app = await signedInApp();
      const asked = serve({ '/things': () => respond(401, { message: 'Unauthorized' }), ...(meRoute ? { '/auth/me': meRoute } : {}) });
      await expect(app.api.apiFetch('/things')).rejects.toThrow('Unauthorized');
      await settle();
      expect(asked).toEqual(['/things', '/auth/me']);
      expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
      expect(app.auth.useAuthStore.getState().user?.id).toBe('u1');
      expect(await app.secure.getItemAsync('clawlink_token')).toBe('tok-1');
      expect(await app.secure.getItemAsync('mpc_shard_a')).toBe('shard');
      expect(app.notice.getSessionNotice()).toBeNull();
    }
  });

  it('three 401s at once make one question', async () => {
    const app = await signedInApp();
    const asked = serve({
      '/a': () => respond(401, { message: 'Unauthorized' }),
      '/b': () => respond(401, { message: 'Unauthorized' }),
      '/c': () => respond(401, { message: 'Unauthorized' }),
      '/auth/me': () => respond(401, { message: 'Unauthorized' }),
    });
    await Promise.all(['/a', '/b', '/c'].map((each) => app.api.apiFetch(each).catch(() => undefined)));
    await settle();
    expect(asked.filter((each) => each === '/auth/me')).toHaveLength(1);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('a guest is left alone', async () => {
    const app = await signedInApp();
    await app.auth.useAuthStore.getState().clearAuth();
    app.auth.useAuthStore.getState().setGuest('guest-tok');
    const asked = serve({ '/things': () => respond(401, { message: 'Unauthorized' }), '/auth/me': () => respond(401, { message: 'Unauthorized' }) });
    await expect(app.api.apiFetch('/things')).rejects.toThrow('Unauthorized');
    await settle();
    expect(asked).toEqual(['/things']);
    expect(app.auth.useAuthStore.getState().isGuest).toBe(true);
    expect(app.api.getApiConfig().token).toBe('guest-tok');
    expect(app.notice.getSessionNotice()).toBeNull();
  });

  it('"signed out of all devices" keeps its own path: no question asked', async () => {
    const app = await signedInApp();
    const asked = serve({ '/things': () => respond(401, { code: 'token_revoked', message: 'ended' }) });
    await expect(app.api.apiFetch('/things')).rejects.toThrow('ended');
    await settle();
    expect(asked).toEqual(['/things']);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('endExpiredSession does nothing for a token the app no longer uses', async () => {
    const app = await signedInApp();
    await expect(app.auth.endExpiredSession('tok-0')).resolves.toBe(false);
    await expect(app.auth.endExpiredSession('')).resolves.toBe(false);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
    expect(app.notice.getSessionNotice()).toBeNull();
    await expect(app.auth.endExpiredSession('tok-1')).resolves.toBe(true);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(false);
    expect(app.notice.getSessionNotice()).toBe('expired');
  });
});

describe('wiring (source)', () => {
  it('App.tsx: the start asks through the session probe and signs out only on a refusal', () => {
    const app = read('App.tsx');
    expect(app).toContain('startSessionProbe(SESSION_PROBE_STARTUP_WAIT_MS)');
    expect(app).toContain('startupSessionAction(answer, hasSavedUser)');
    expect(app).toContain('await endExpiredSession(token);');
    expect(app).toContain("setSessionNotice('offline');");
    expect(app).toContain('<SessionNoticeBanner />');
    // The old path: "no user for any reason" meant sign out; and the branch meant to keep the sign-in could never run.
    expect(app).not.toContain('fetchCurrentUser');
    expect(app).not.toContain("msg.includes('401')");
  });

  it('authStore registers the guard, and a sign-in or a guest start clears the line', () => {
    const store = read('src/stores/authStore.ts');
    expect(store).toContain('setUnauthorizedHandler(');
    expect(store).toContain('createSessionGuard({');
    expect(store.match(/setSessionNotice\(null\);/g)).toHaveLength(2);
  });

  it('the sign-in page shows the "expired" line; the banner shows only the "offline" one', () => {
    const login = read('src/screens/auth/LoginScreen.tsx');
    expect(login).toContain("sessionNotice === 'expired'");
    expect(login).toContain('t(SESSION_NOTICE_TEXT.expired)');
    const banner = read('src/components/SessionNoticeBanner.tsx');
    expect(banner).toContain("notice === 'offline' ? t(SESSION_NOTICE_TEXT.offline)");
    expect(banner).not.toContain('SESSION_NOTICE_TEXT.expired');
    expect(banner).toContain('pointerEvents="none"');
  });
});
