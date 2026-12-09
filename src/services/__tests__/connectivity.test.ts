/**
 * M-26 (mobile-audit): offline, nothing said "no connection", and the 需要你 row could spin forever. Requests now tell
 * the app whether the server answers; the line under the status bar says so, a probe notices when it is back (and the
 * pages refresh), and the 需要你 reads give up after 15 seconds.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// Same stub as apiSessionRevoked.test.ts: a real apiFetch call reads the platform through appInstallHeaders.ts.
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { apiFetch, setApiConfig } from '../api';
import { getConnectivity, markReachable, markUnreachable } from '../connectivity';

type ConnectivityModule = typeof import('../connectivity');

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

function freshModule(): ConnectivityModule {
  let mod: ConnectivityModule | undefined;
  jest.isolateModules(() => {
    mod = require('../connectivity') as ConnectivityModule;
  });
  return mod as ConnectivityModule;
}

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
}

const realFetch = global.fetch;

describe('what counts as "the server did not answer"', () => {
  const { isNetworkFailure } = freshModule();

  it('a request that failed before any HTTP answer', () => {
    expect(isNetworkFailure(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkFailure(new TypeError('Failed to fetch'))).toBe(true);
  });

  it('not an HTTP error, not the caller\'s own abort, not junk', () => {
    expect(isNetworkFailure(Object.assign(new Error('Server error (502).'), { status: 502 }))).toBe(false);
    expect(isNetworkFailure(Object.assign(new Error('Aborted'), { name: 'AbortError' }))).toBe(false);
    expect(isNetworkFailure(new Error('Request failed: 404'))).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
    expect(isNetworkFailure('Network request failed')).toBe(false);
  });
});

describe('online / offline', () => {
  it('starts online, says each change once, and calls reconnect only on the way back', () => {
    const mod = freshModule();
    const changes = jest.fn();
    const reconnects = jest.fn();
    mod.subscribeConnectivity(changes);
    mod.onReconnect(reconnects);

    expect(mod.getConnectivity()).toBe('online');
    mod.markReachable('https://api.example/api');
    expect(changes).not.toHaveBeenCalled();

    mod.markUnreachable();
    mod.markUnreachable();
    expect(mod.getConnectivity()).toBe('offline');
    expect(changes).toHaveBeenCalledTimes(1);
    expect(reconnects).not.toHaveBeenCalled();

    mod.markReachable();
    expect(mod.getConnectivity()).toBe('online');
    expect(changes).toHaveBeenCalledTimes(2);
    expect(reconnects).toHaveBeenCalledTimes(1);
  });
});

describe('the probe while offline', () => {
  let fetchMock: jest.Mock<(input: unknown, init?: unknown) => Promise<Response>>;

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock = jest.fn(async (_input: unknown, _init?: unknown) => respond(200, { status: 'ok' }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it('asks /health every 10 seconds; the first answer brings it back online and stops asking', async () => {
    const mod = freshModule();
    const reconnects = jest.fn();
    mod.onReconnect(reconnects);
    mod.markUnreachable('https://api.example/api/');

    await jest.advanceTimersByTimeAsync(9_999);
    expect(fetchMock).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example/api/health');
    expect(mod.getConnectivity()).toBe('online');
    expect(reconnects).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('an error status still counts as an answer', async () => {
    fetchMock.mockImplementation(async () => respond(403, { message: 'gate' }));
    const mod = freshModule();
    mod.markUnreachable('https://api.example/api');
    await jest.advanceTimersByTimeAsync(10_000);
    expect(mod.getConnectivity()).toBe('online');
  });

  it('keeps asking while there is no answer', async () => {
    fetchMock.mockImplementation(async () => {
      throw new TypeError('Network request failed');
    });
    const mod = freshModule();
    mod.markUnreachable('https://api.example/api');
    await jest.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(mod.getConnectivity()).toBe('offline');
  });

  it('does not ask before it knows which server to ask', async () => {
    const mod = freshModule();
    mod.markUnreachable();
    await jest.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mod.getConnectivity()).toBe('offline');
  });
});

describe('withRequestDeadline', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('passes answers and server errors through and leaves the state alone', async () => {
    const mod = freshModule();
    await expect(mod.withRequestDeadline(async () => 7)).resolves.toBe(7);
    const serverError = Object.assign(new Error('boom'), { status: 500 });
    await expect(
      mod.withRequestDeadline(async () => {
        throw serverError;
      }),
    ).rejects.toBe(serverError);
    expect(mod.getConnectivity()).toBe('online');
  });

  it('says the server is out of reach, not that the phone has no network (12-08: the phone had network)', () => {
    const mod = freshModule();
    expect(mod.OFFLINE_TEXT).toEqual({ zh: '连不上服务器，稍后再试。', en: "Can't reach the server. Try again in a moment." });
    expect(mod.OFFLINE_TEXT.zh).not.toContain('网络');
  });

  it('a read with no answer after 15 seconds fails as "no connection"', async () => {
    jest.useFakeTimers();
    const mod = freshModule();
    expect(mod.REQUEST_DEADLINE_MS).toBe(15_000);
    const settled = mod.withRequestDeadline(() => new Promise<never>(() => {})).catch((error: unknown) => error);

    await jest.advanceTimersByTimeAsync(14_999);
    expect(mod.getConnectivity()).toBe('online');
    await jest.advanceTimersByTimeAsync(1);
    const error = await settled;
    expect(mod.isNetworkFailure(error)).toBe(true);
    expect((error as Error).message).toBe(mod.OFFLINE_TEXT.en);
    expect(mod.getConnectivity()).toBe('offline');
  });
});

describe('apiFetch reports whether the server answered', () => {
  beforeEach(() => {
    setApiConfig({ baseUrl: 'https://api.example/api', token: 'tok' });
  });
  afterEach(() => {
    global.fetch = realFetch;
    markReachable();
  });

  it('no answer: offline, and the error is passed on unchanged', async () => {
    const failure = new TypeError('Network request failed');
    global.fetch = jest.fn(async () => {
      throw failure;
    }) as unknown as typeof fetch;
    await expect(apiFetch('/anything')).rejects.toBe(failure);
    expect(getConnectivity()).toBe('offline');
  });

  it('any HTTP answer, even an error, is online again', async () => {
    markUnreachable('https://api.example/api');
    global.fetch = jest.fn(async () => respond(500, { message: 'boom' })) as unknown as typeof fetch;
    await expect(apiFetch('/anything')).rejects.toThrow('boom');
    expect(getConnectivity()).toBe('online');
  });

  it("the caller's own abort says nothing either way", async () => {
    global.fetch = jest.fn(async () => {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }) as unknown as typeof fetch;
    await expect(apiFetch('/anything')).rejects.toMatchObject({ name: 'AbortError' });
    expect(getConnectivity()).toBe('online');
  });
});

describe('wiring', () => {
  it('the shared-client transport reports the same way as apiFetch', () => {
    const transport = read('src/services/mobileV6Runtime.ts');
    expect(transport).toContain('      if (isNetworkFailure(error)) markUnreachable(getApiConfig().baseUrl);\n      throw error;\n');
    expect(transport).toContain('    markReachable(getApiConfig().baseUrl);\n    return {\n');
  });

  it('the line sits where the M-25 notice does, which wins while it shows', () => {
    const banner = read('src/components/SessionNoticeBanner.tsx');
    expect(banner).toContain(
      "notice === 'offline' ? t(SESSION_NOTICE_TEXT.offline) : connectivity === 'offline' ? t(OFFLINE_TEXT) : null;",
    );
    expect(banner).toContain("testID={notice === 'offline' ? 'session-notice-banner' : 'offline-banner'}");
    const app = read('App.tsx');
    expect(app.split('<SessionNoticeBanner />')).toHaveLength(2);
  });

  it('pages on screen refresh once the server answers again', () => {
    const app = read('App.tsx');
    expect(app).toContain("onReconnect(() => {\n  void queryClient.refetchQueries({ type: 'active' });\n});");
  });

  it('the 需要你 reads give up after the deadline instead of spinning', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('queryFn: () => withRequestDeadline(fetchDesktopState),');
    expect(matters).toContain('queryFn: () => withRequestDeadline(() => fetchTwinEveryoneHome()),');
    expect(matters).toContain('queryFn: () => withRequestDeadline(() => fetchTwinReviewQueue(agentAccountId)),');
    expect(matters.match(/retry: 0,/g)).toHaveLength(3);
  });
});
