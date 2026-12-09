/**
 * three-end-1121 N-14: right after a new Agent was made the chat page named 「Claude Haiku 4.5」, and after a restart
 * 「GPT-5.6 Terra」. The record from provisioning carries no model the server settled on (only `/auth/me` works that
 * out), so the page fell back to the phone's own default and sent it with every message, where the server takes a
 * model in the request as the owner's choice. Each way of making an Agent now reads `/auth/me` once the Agent is added.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// apiFetch reads the platform through a lazy require('react-native'); see sessionGuard.test.ts.
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { resolvedModelFromMe } from '../instanceResolvedModel';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
}

const TERRA = {
  resolvedModel: 'kiro-sub-gpt-5.6-terra',
  resolvedModelLabel: 'GPT-5.6 Terra',
  resolvedProvider: 'kiro-subscription',
  hasCustomProvider: false,
};

describe('what /auth/me says about one instance', () => {
  it('takes the model, its label and provider for that instance only', () => {
    const me = { id: 'u1', openClawInstances: [{ id: 'a', resolvedModel: 'x' }, { id: 'new', ...TERRA, agentAccountId: 'acct-1' }] };
    expect(resolvedModelFromMe(me, 'new')).toEqual({ ...TERRA, agentAccountId: 'acct-1' });
  });

  it('names the model by its id when the server sends no label', () => {
    expect(resolvedModelFromMe({ openClawInstances: [{ id: 'new', resolvedModel: 'gpt-x' }] }, 'new')).toEqual({
      resolvedModel: 'gpt-x',
      resolvedModelLabel: 'gpt-x',
      resolvedProvider: undefined,
      hasCustomProvider: undefined,
      agentAccountId: undefined,
    });
  });

  it('is null when the instance is not listed or has no model', () => {
    expect(resolvedModelFromMe({ openClawInstances: [{ id: 'other', ...TERRA }] }, 'new')).toBeNull();
    expect(resolvedModelFromMe({ openClawInstances: [{ id: 'new' }] }, 'new')).toBeNull();
    expect(resolvedModelFromMe({ openClawInstances: [{ id: 'new', resolvedModel: '' }] }, 'new')).toBeNull();
    expect(resolvedModelFromMe({ id: 'u1' }, 'new')).toBeNull();
    expect(resolvedModelFromMe(null, 'new')).toBeNull();
  });
});

describe('a new Agent has the server model before any restart', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  /** A fresh API client and store, signed in with an older Agent `old` and a new one `new` just added from provisioning. */
  async function appWithNewAgent() {
    let app: any;
    jest.isolateModules(() => {
      app = {
        api: require('../api'),
        auth: require('../../stores/authStore'),
        model: require('../instanceResolvedModel'),
      };
    });
    app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
    const store = app.auth.useAuthStore;
    await store.getState().setAuth({
      id: 'u1',
      agentrixId: 'ax-1',
      roles: ['user'],
      openClawInstances: [{ id: 'old', name: 'Old', instanceUrl: '', status: 'active', deployType: 'cloud', ...TERRA }],
    }, 'tok-1');
    store.getState().addInstance({
      id: 'new',
      name: 'New',
      instanceUrl: '',
      status: 'active',
      deployType: 'cloud',
      capabilities: { activeModel: 'kiro-sub-gpt-5.6-terra', modelPinned: false, platformHosted: true },
    });
    return app;
  }

  function serveMe(answer: () => Response) {
    const asked: string[] = [];
    global.fetch = jest.fn(async (url: unknown) => {
      asked.push(String(url).replace('https://api.example/api', ''));
      return answer();
    }) as unknown as typeof fetch;
    return asked;
  }

  const ME = { id: 'u1', agentrixId: 'ax-1', openClawInstances: [{ id: 'new', ...TERRA, agentAccountId: 'acct-9' }, { id: 'old', ...TERRA }] };

  it('the new Agent, the active one, names and sends GPT-5.6 Terra', async () => {
    const app = await appWithNewAgent();
    const store = app.auth.useAuthStore;
    expect(store.getState().activeInstance.id).toBe('new');
    expect(store.getState().activeInstance.resolvedModel).toBeUndefined();
    const asked = serveMe(() => respond(200, ME));
    await app.model.refreshResolvedModel('new');
    expect(asked).toEqual(['/auth/me']);
    const { activeInstance, user } = store.getState();
    expect(activeInstance).toMatchObject({ id: 'new', name: 'New', ...TERRA, agentAccountId: 'acct-9' });
    expect(user.openClawInstances.find((instance: any) => instance.id === 'new')).toMatchObject({ ...TERRA, agentAccountId: 'acct-9' });
    expect(user.openClawInstances.map((instance: any) => instance.id)).toEqual(['old', 'new']);
  });

  it('an Agent picked meanwhile stays the active one, and an account id the phone has stays', async () => {
    const app = await appWithNewAgent();
    const store = app.auth.useAuthStore;
    store.getState().updateInstance('new', { agentAccountId: 'acct-1' });
    store.getState().setActiveInstance('old');
    const before = store.getState().activeInstance;
    serveMe(() => respond(200, ME));
    await app.model.refreshResolvedModel('new');
    expect(store.getState().activeInstance).toBe(before);
    expect(store.getState().user.openClawInstances.find((instance: any) => instance.id === 'new'))
      .toMatchObject({ ...TERRA, agentAccountId: 'acct-1' });
  });

  it('no answer, a server error or no model for it: nothing changes', async () => {
    const app = await appWithNewAgent();
    const store = app.auth.useAuthStore;
    const before = store.getState().user;
    const answers: Array<() => Response> = [
      () => {
        throw new TypeError('Network request failed');
      },
      () => respond(500, { message: 'boom' }),
      () => respond(200, { id: 'u1', openClawInstances: [{ id: 'new' }] }),
    ];
    for (const answer of answers) {
      serveMe(answer);
      await app.model.refreshResolvedModel('new');
      expect(store.getState().user).toBe(before);
    }
  });
});

describe('each way of making an Agent asks once the Agent is added', () => {
  it.each([
    [
      'src/components/onboarding/steps/BirthStep.tsx',
      "import { refreshResolvedModel } from '../../../services/instanceResolvedModel';",
      '        addInstance(instance);\n        setActiveInstance(instance.id);\n        void refreshResolvedModel(instance.id);\n',
    ],
    [
      'src/screens/agent/AgentChatScreen.tsx',
      "import { refreshResolvedModel } from '../../services/instanceResolvedModel';",
      '        useAuthStore.getState().addInstance(newInstance);\n        useAuthStore.getState().setActiveInstance(newInstance.id);\n        void refreshResolvedModel(newInstance.id);\n',
    ],
    [
      'src/screens/onboarding/CloudDeployScreen.tsx',
      "import { refreshResolvedModel } from '../../services/instanceResolvedModel';",
      '      addInstance(instance);\n      setActiveInstance(instance.id);\n      void refreshResolvedModel(instance.id);\n',
    ],
  ])('%s', (file, importLine, call) => {
    const source = read(file);
    expect(source).toContain(importLine);
    expect(source).toContain(call);
  });

  it('the chat page names and sends the model the instance holds, and follows it when it changes', () => {
    const chat = read('src/screens/agent/AgentChatScreen.tsx');
    // O-33: the effect that names the model and follows it moved to chat/useChatModelList.ts, which the screen calls.
    const modelList = read('src/screens/agent/chat/useChatModelList.ts');
    expect(chat).toContain('  useChatModelList({\n');
    expect(modelList).toContain('        : activeInstance?.resolvedModelLabel || null,\n');
    expect(modelList).toContain('    activeInstance?.resolvedModelLabel,\n    isLocalModelSelected,\n');
    expect(chat).toContain(': (userPickedModelId || agentPreferredModel || activeInstance?.resolvedModel || selectedModelId);');
  });
});
