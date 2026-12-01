/**
 * DESK-23: the Maestro UI-test build signs in with a made-up token, and the server refuses it on every request. Since
 * M-25 (03ebfce98) a refused sign-in is ended, so the 12-01 build 559 went to the sign-in page 1.7 s after launch and
 * both four-zone Maestro flows failed there. `keepSeededSessionSignedIn` keeps that made-up sign-in, only in a build
 * made with EXPO_PUBLIC_MAESTRO_E2E=1; every other build keeps M-25 as it is.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// Same reason as sessionGuard.test.ts: apiFetch reads the platform through a lazy require('react-native').
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

const ROOT = path.resolve(__dirname, '..', '..', '..');

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
}

async function settle() {
  for (let i = 0; i < 25; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/** A fresh API client and auth store, signed in the way App.tsx's seedMaestroE2ESession does it. */
async function seededApp() {
  let app: any;
  jest.isolateModules(() => {
    app = {
      api: require('../api'),
      auth: require('../../stores/authStore'),
      notice: require('../sessionNotice'),
      keep: require('../../testing/maestroE2ESession'),
    };
  });
  app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
  app.auth.useAuthStore.setState({
    user: { id: 'e2e-user-1', agentrixId: 'maestro-e2e', roles: ['tester'] },
    token: 'e2e-token',
    isAuthenticated: true,
    isLoading: false,
    isInitialized: true,
  });
  app.api.setApiConfig({ token: 'e2e-token' });
  return app;
}

/** Every request is refused the way the real server refuses 'e2e-token'; returns the paths asked, in order. */
function refuseEverything(): string[] {
  const asked: string[] = [];
  global.fetch = jest.fn(async (url: unknown) => {
    asked.push(String(url).replace('https://api.example/api', ''));
    return respond(401, { message: 'Unauthorized' });
  }) as unknown as typeof fetch;
  return asked;
}

describe('the Maestro UI-test build keeps its made-up sign-in', () => {
  const realFetch = global.fetch;
  const realFlag = process.env.EXPO_PUBLIC_MAESTRO_E2E;
  afterEach(() => {
    global.fetch = realFetch;
    if (realFlag === undefined) delete process.env.EXPO_PUBLIC_MAESTRO_E2E;
    else process.env.EXPO_PUBLIC_MAESTRO_E2E = realFlag;
  });

  it('with the flag: a refused request does not ask "who am I" and does not sign out', async () => {
    process.env.EXPO_PUBLIC_MAESTRO_E2E = '1';
    const app = await seededApp();
    expect(app.keep.keepSeededSessionSignedIn()).toBe(true);
    const asked = refuseEverything();
    await expect(app.api.apiFetch('/twin-huddle/mine')).rejects.toThrow('Unauthorized');
    await settle();
    expect(asked).toEqual(['/twin-huddle/mine']);
    const state = app.auth.useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.id).toBe('e2e-user-1');
    expect(app.api.getApiConfig().token).toBe('e2e-token');
    expect(app.notice.getSessionNotice()).toBeNull();
  });

  it('with the flag: a "signed out of all devices" answer does not sign out either', async () => {
    process.env.EXPO_PUBLIC_MAESTRO_E2E = '1';
    const app = await seededApp();
    app.keep.keepSeededSessionSignedIn();
    global.fetch = jest.fn(async () => respond(401, { message: 'Signed out', code: 'token_revoked' })) as unknown as typeof fetch;
    await expect(app.api.apiFetch('/twin-huddle/mine')).rejects.toThrow();
    await settle();
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(true);
    expect(app.api.getApiConfig().token).toBe('e2e-token');
  });

  it('without the flag (store and preview builds) it does nothing, and M-25 still ends a refused sign-in', async () => {
    delete process.env.EXPO_PUBLIC_MAESTRO_E2E;
    const app = await seededApp();
    expect(app.keep.keepSeededSessionSignedIn()).toBe(false);
    const asked = refuseEverything();
    await expect(app.api.apiFetch('/twin-huddle/mine')).rejects.toThrow('Unauthorized');
    await settle();
    expect(asked).toEqual(['/twin-huddle/mine', '/auth/me']);
    expect(app.auth.useAuthStore.getState().isAuthenticated).toBe(false);
    expect(app.notice.getSessionNotice()).toBe('expired');
  });

  it('App.tsx calls it right after giving the API client the made-up token, inside the Maestro seed', () => {
    const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    const seed = app.slice(app.indexOf('function seedMaestroE2ESession'), app.indexOf('function SplashScreen'));
    expect(seed).toContain("setApiConfig({ token: 'e2e-token' });");
    expect(seed.indexOf('keepSeededSessionSignedIn();')).toBeGreaterThan(seed.indexOf("setApiConfig({ token: 'e2e-token' });"));
    expect(app).toContain("import { keepSeededSessionSignedIn } from './src/testing/maestroE2ESession';");
    // Called nowhere else.
    expect(app.split('keepSeededSessionSignedIn()').length - 1).toBe(1);
  });
});
