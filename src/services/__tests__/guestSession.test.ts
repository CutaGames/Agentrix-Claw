/**
 * Mobile audit Q-2: tapping 「先逛逛」 lasted only until the app was closed. The guest flag was not saved and the guest
 * token lives only in the saved auth store (never in SecureStore), so every start went back to the sign-in page.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { guestTokenUsable, tokenExpiresAt } from '../guestSession';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const base64url = (value: string) =>
  Buffer.from(value).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (claims: Record<string, unknown>) =>
  `${base64url('{"alg":"HS256","typ":"JWT"}')}.${base64url(JSON.stringify(claims))}.signature`;

const NOW = Date.UTC(2026, 10, 21, 12, 0, 0);
const secondsFromNow = (seconds: number) => Math.floor(NOW / 1000) + seconds;

describe('a saved guest token at start', () => {
  it('reads the expiry the server wrote', () => {
    expect(tokenExpiresAt(jwt({ sub: 'guest:dev-1', type: 'guest', exp: 1795300000 }))).toBe(1795300000);
  });

  it('keeps a token with days left', () => {
    expect(guestTokenUsable(jwt({ sub: 'guest:dev-1', type: 'guest', exp: secondsFromNow(6 * 24 * 3600) }), NOW)).toBe(true);
  });

  it('drops a token that has run out or has under a minute left', () => {
    expect(guestTokenUsable(jwt({ exp: secondsFromNow(-10) }), NOW)).toBe(false);
    expect(guestTokenUsable(jwt({ exp: secondsFromNow(30) }), NOW)).toBe(false);
  });

  it('drops what it cannot read', () => {
    for (const token of [null, undefined, '', 'not-a-jwt', 'a.%%%.c', jwt({ sub: 'guest:dev-1' }), jwt({ exp: 'soon' })]) {
      expect(guestTokenUsable(token, NOW)).toBe(false);
    }
  });
});

describe('the guest flag is saved', () => {
  it('setGuest ends up in what the auth store writes to the phone', () => {
    let auth: any;
    jest.isolateModules(() => {
      auth = require('../../stores/authStore');
    });
    auth.useAuthStore.getState().setGuest('guest-tok');
    const saved = auth.useAuthStore.persist.getOptions().partialize(auth.useAuthStore.getState());
    expect(saved).toMatchObject({ isGuest: true, token: 'guest-tok', isAuthenticated: false });
  });
});

describe('start of the app', () => {
  const app = read('App.tsx');
  const start = app.indexOf('const token = await loadTokenFromStorage();');
  const noToken = app.slice(start, app.indexOf('setApiConfig({ token });', start));

  it('a saved guest goes back to browsing with the saved token, and one that ran out goes to the sign-in page', () => {
    expect(app).toContain("import { guestTokenUsable } from './src/services/guestSession';");
    expect(start).toBeGreaterThan(-1);
    expect(noToken).toMatch(
      /if \(cachedStore\.isGuest\) \{\n\s+if \(guestTokenUsable\(cachedStore\.token\)\) \{\n\s+setApiConfig\(\{ token: cachedStore\.token \}\);\n\s+\} else \{\n\s+useAuthStore\.setState\(\{ isGuest: false, token: null \}\);\n\s+\}\n\s+setInitialized\(true\);\n\s+return;\n\s+\}/,
    );
  });

  it('a guest is never taken for a signed-in user whose token went missing', () => {
    expect(noToken.indexOf('if (cachedStore.isGuest)')).toBeGreaterThan(-1);
    expect(noToken.indexOf('if (cachedStore.isGuest)')).toBeLessThan(noToken.indexOf('await clearAuth();'));
  });
});
