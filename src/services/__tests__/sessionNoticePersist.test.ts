/**
 * C-81 #4 (staging logged the accounts out 7 days after sign-in): the app that was closed after the sign-in ended opened on a
 * bare sign-in page, because the 「登录已过期，请重新登录。」 line lived in memory only. 'expired' is now saved until the next
 * sign-in; 'offline' never is.
 */
import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

type Notice = typeof import('../sessionNotice');

function freshModule(): Notice {
  let loaded: Notice | undefined;
  jest.isolateModules(() => {
    loaded = require('../sessionNotice') as Notice;
  });
  return loaded as Notice;
}

function memoryStore(initial = false) {
  const state = { saved: initial, writes: [] as boolean[] };
  return { state, store: { read: () => state.saved, write: (value: boolean) => { state.saved = value; state.writes.push(value); } } };
}

describe('the expired sign-in line survives a restart', () => {
  let notice: Notice;
  beforeEach(() => {
    notice = freshModule();
  });

  it('is saved when it is set, and gone when a sign-in clears it', () => {
    const { state, store } = memoryStore();
    notice.registerSessionNoticePersistence(store);
    expect(notice.getSessionNotice()).toBeNull();
    notice.setSessionNotice('expired');
    expect(state.saved).toBe(true);
    notice.setSessionNotice(null);
    expect(state.saved).toBe(false);
  });

  it('shows again on the next start, and stays until a sign-in clears it', () => {
    const { state, store } = memoryStore(true);
    notice.registerSessionNoticePersistence(store);
    expect(notice.getSessionNotice()).toBe('expired');
    expect(notice.SESSION_NOTICE_TEXT.expired.zh).toBe('登录已过期，请重新登录。');
    expect(state.saved).toBe(true);
    notice.setSessionNotice(null);
    expect(notice.getSessionNotice()).toBeNull();
    expect(state.saved).toBe(false);
  });

  it('tells its listeners when the saved line comes back', () => {
    const listener = jest.fn();
    notice.subscribeSessionNotice(listener);
    notice.registerSessionNoticePersistence(memoryStore(true).store);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('nothing saved: nothing shown; the offline line is never saved and does not clear the saved one', () => {
    const { state, store } = memoryStore();
    notice.registerSessionNoticePersistence(store);
    expect(notice.getSessionNotice()).toBeNull();
    notice.setSessionNotice('offline');
    expect(state.writes).toEqual([]);
    state.saved = true;
    notice.setSessionNotice('offline');
    expect(state.saved).toBe(true);
  });

  it('a store that throws never breaks the notice', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    notice.registerSessionNoticePersistence({ read: () => { throw new Error('read'); }, write: () => { throw new Error('write'); } });
    expect(() => notice.setSessionNotice('expired')).not.toThrow();
    expect(notice.getSessionNotice()).toBe('expired');
    warn.mockRestore();
  });
});

describe('where it is wired', () => {
  const read = (...parts: string[]) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', ...parts), 'utf8').replace(/\r\n/g, '\n');
  const authStore = read('src', 'stores', 'authStore.ts');
  const app = read('App.tsx');

  it('the auth store keeps the flag in MMKV, and nothing but the flag', () => {
    expect(authStore).toMatch(/registerSessionNoticePersistence\(\{\n\s+read: \(\) => mmkvStorage\.getItem\(SESSION_EXPIRED_NOTICE_KEY\) === '1',/);
    expect(authStore).toMatch(/mmkvStorage\.setItem\(SESSION_EXPIRED_NOTICE_KEY, '1'\)/);
    expect(authStore).toMatch(/mmkvStorage\.removeItem\(SESSION_EXPIRED_NOTICE_KEY\)/);
  });

  it('opening the app with a sign-in whose token is gone says 登录已过期 before it goes back to the sign-in page', () => {
    const branch = app.slice(app.indexOf('isAuthenticated persisted but token gone'), app.indexOf('setApiConfig({ token });'));
    expect(branch).toMatch(/setSessionNotice\('expired'\);\n\s+await clearAuth\(\);/);
  });
});
