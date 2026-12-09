/**
 * F-6 (three-end-1121 C-15): with the network gone in the middle of a request, the birth step sat on 灵魂正在苏醒 for
 * 2 min 20 s with no way out, and 立即开始 on the chat page spun for 41 s and more. Every request on both paths now has
 * the M-26 deadline (inside the birth step's 90 s), and a try after an answer was lost takes the cloud instance the
 * server already made instead of being refused (one cloud instance each).
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// Same stub as connectivity.test.ts: a real apiFetch call reads the platform through appInstallHeaders.ts.
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { setApiConfig } from '../api';
import { getConnectivity, markReachable } from '../connectivity';
import { findOwnCloudInstance, hasOwnAgentAccount } from '../openclaw.service';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
}

const realFetch = global.fetch;

describe('the cloud instance a lost answer left behind', () => {
  beforeEach(() => {
    setApiConfig({ baseUrl: 'https://api.example/api', token: 'tok' });
  });
  afterEach(() => {
    global.fetch = realFetch;
    markReachable();
  });

  it('is the active or provisioning cloud one', async () => {
    global.fetch = jest.fn(async () =>
      respond(200, [
        { id: 'local-1', instanceType: 'local', status: 'active' },
        { id: 'cloud-old', instanceType: 'cloud', status: 'error' },
        { id: 'cloud-new', instanceType: 'cloud', status: 'provisioning' },
      ]),
    ) as unknown as typeof fetch;
    await expect(findOwnCloudInstance()).resolves.toMatchObject({ id: 'cloud-new' });
  });

  it('none that stops a new one, an error answer or no answer: null, never a throw', async () => {
    global.fetch = jest.fn(async () => respond(200, [{ id: 'cloud-paused', instanceType: 'cloud', status: 'paused' }])) as unknown as typeof fetch;
    await expect(findOwnCloudInstance()).resolves.toBeNull();
    global.fetch = jest.fn(async () => respond(500, { message: 'boom' })) as unknown as typeof fetch;
    await expect(findOwnCloudInstance()).resolves.toBeNull();
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await expect(findOwnCloudInstance()).resolves.toBeNull();
  });

  it('a list that never comes is given up at the deadline it was handed', async () => {
    jest.useFakeTimers();
    try {
      global.fetch = jest.fn(() => new Promise<Response>(() => {})) as unknown as typeof fetch;
      const found = findOwnCloudInstance(2_000);
      await jest.advanceTimersByTimeAsync(2_000);
      await expect(found).resolves.toBeNull();
      expect(getConnectivity()).toBe('offline');
    } finally {
      markReachable();
      jest.useRealTimers();
    }
  });
});

describe('prod QA 12-06 issue 5: an Agent made on the web needs no 立即开始 on the phone', () => {
  beforeEach(() => {
    setApiConfig({ baseUrl: 'https://api.example/api', token: 'tok' });
  });
  afterEach(() => {
    global.fetch = realFetch;
    markReachable();
  });

  it('says yes for one own Agent, in a bare list, an items page or a data wrapper', async () => {
    for (const body of [[{ id: 'a1', name: '测试P1的助手' }], { items: [{ id: 'a1' }], total: 1 }, { success: true, data: [{ id: 'a1' }] }]) {
      const fetchMock = jest.fn(async (_url: string) => respond(200, body));
      global.fetch = fetchMock as unknown as typeof fetch;
      await expect(hasOwnAgentAccount()).resolves.toBe(true);
      expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.example/api/agent-accounts?page=1&limit=1');
    }
  });

  it('says no for none, an error answer or no answer, never a throw', async () => {
    global.fetch = jest.fn(async () => respond(200, { items: [], total: 0 })) as unknown as typeof fetch;
    await expect(hasOwnAgentAccount()).resolves.toBe(false);
    global.fetch = jest.fn(async () => respond(500, { message: 'boom' })) as unknown as typeof fetch;
    await expect(hasOwnAgentAccount()).resolves.toBe(false);
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await expect(hasOwnAgentAccount()).resolves.toBe(false);
  });

  it('the chat page sets the instance up by itself once, only when the account has an Agent, and not on the voice path', () => {
    const chat = read('src/screens/agent/AgentChatScreen.tsx');
    expect(chat).toContain(
      'if (activeInstance || instanceId || !signedIn || voiceModeRequested || provisioning || provisionFailed || existingAgentCheckedRef.current) return;',
    );
    expect(chat).toContain('existingAgentCheckedRef.current = true;');
    expect(chat).toContain('if (hasAgent && !useAuthStore.getState().activeInstance) void autoProvisionRef.current();');
  });
});

describe('both paths are bounded', () => {
  it('the birth step: the provision request and every poll have a deadline inside the 90 s', () => {
    const birth = read('src/components/onboarding/steps/BirthStep.tsx');
    expect(birth).toContain('const HARD_TIMEOUT_MS = 90_000;');
    expect(birth).toContain('const left = () => Math.max(1, Math.min(REQUEST_DEADLINE_MS, deadline - Date.now()));');
    expect(birth).toContain("await withRequestDeadline(() => provisionCloudAgent({ name, llmProvider: 'default' }), left()).catch(");
    expect(birth).toContain('info = await withRequestDeadline(() => getInstanceById(result.id), left());');
    expect(birth).not.toMatch(/await (provisionCloudAgent|getInstanceById)\(/);
  });

  it('the birth step: a lost answer takes the instance already there; no answer says 连不上服务器', () => {
    const birth = read('src/components/onboarding/steps/BirthStep.tsx');
    expect(birth).toContain(
      '          if (isNetworkFailure(e)) throw e;\n          const existing = await findOwnCloudInstance(left());\n          if (!existing) throw e;\n          return existing;\n',
    );
    expect(birth).toContain('setErrorMsg(isNetworkFailure(e) ? t(OFFLINE_TEXT) : e?.message || t(PROVISION_FAILED_TEXT));');
  });

  it('立即开始 on the chat page', () => {
    const chat = read('src/screens/agent/AgentChatScreen.tsx');
    expect(chat).toContain(
      "const instance: any = await withRequestDeadline(() => apiFetch<{ instance: any }>('/openclaw/auto-provision', { method: 'POST' }))",
    );
    expect(chat).toContain('          if (isNetworkFailure(error)) throw error;\n          return findOwnCloudInstance();\n');
    expect(chat).not.toContain("await apiFetch<{ instance: any }>('/openclaw/auto-provision'");
  });
});
