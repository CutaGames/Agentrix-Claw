/**
 * m154 fix 2: with the server out of reach, the model pickers listed a built-in cloud list (「Claude Haiku 4.5（平台默认
 * API）」) that the server no longer used, and the chat bar named the phone's own default. Now: the server's list when it
 * answers (kept with the time), the kept copy while it cannot be reached, and only on-device models once that copy is
 * missing or too old.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  CACHED_MODEL_LIST_LINE,
  CLOUD_MODELS_NEED_SERVER_LINE,
  SERVER_LIST_EMPTY_LINE,
  SERVER_MODEL_LIST_KEY,
  SERVER_MODEL_LIST_MAX_AGE_MS,
  chatBarModelId,
  isOnDeviceModelId,
  modelsWhenServerListEmpty,
  modelsWhileServerUnreachable,
  readServerModels,
  rememberServerModels,
} from '../serverModelList';
import { SUPPORTED_MODELS, type ModelOption } from '../../stores/settingsStore';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (name: string) => map.get(name) ?? null,
    setItem: (name: string, value: string) => {
      map.set(name, value);
    },
  };
}

const isLocal = (id: string) => SUPPORTED_MODELS.some((model) => model.id === id);
const server: ModelOption[] = [
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', provider: 'Agentrix', icon: '🤖', availability: 'available', costTier: 'free_trial', selectionId: 'sel-1' },
  { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra', provider: 'Agentrix', icon: '💎', availability: 'available', costTier: 'free_trial' },
];
const NOW = 1_800_000_000_000;

describe('the phone carries no cloud list of its own', () => {
  it('the built-in list is on-device models only', () => {
    expect(SUPPORTED_MODELS.length).toBeGreaterThan(0);
    expect(SUPPORTED_MODELS.every((model) => model.provider === 'On-device')).toBe(true);
    expect(JSON.stringify(SUPPORTED_MODELS)).not.toContain('平台默认 API');
    expect(SUPPORTED_MODELS.some((model) => model.id === 'claude-haiku-4-5')).toBe(false);
  });
});

describe('online: the server list is kept with the time', () => {
  it('keeps the cloud models, never the on-device ones', () => {
    const store = memoryStore();
    rememberServerModels([SUPPORTED_MODELS[0], ...server], NOW, store);
    const saved = JSON.parse(store.map.get(SERVER_MODEL_LIST_KEY) as string);
    expect(saved.savedAt).toBe(NOW);
    expect(saved.models.map((m: ModelOption) => m.id)).toEqual(['claude-haiku-5-5', 'gpt-5.6-terra']);
    expect(saved.models[0].selectionId).toBe('sel-1');
    expect(readServerModels(NOW + 1000, store)?.models.map((m) => m.id)).toEqual(['claude-haiku-5-5', 'gpt-5.6-terra']);
  });

  it('an empty answer does not wipe the last good copy', () => {
    const store = memoryStore();
    rememberServerModels(server, NOW, store);
    rememberServerModels([], NOW + 5, store);
    expect(readServerModels(NOW + 10, store)?.savedAt).toBe(NOW);
  });
});

describe('offline', () => {
  it('no copy: only on-device models, and the line says cloud models need the server', () => {
    const store = memoryStore();
    const list = modelsWhileServerUnreachable(SUPPORTED_MODELS, NOW, store);
    expect(list.models).toEqual(SUPPORTED_MODELS);
    expect(list.line).toBe(CLOUD_MODELS_NEED_SERVER_LINE);
    expect(list.line.zh).toBe('连上服务器以后才能选云端模型。');
  });

  it('a fresh copy: on-device models, then the server list it last gave', () => {
    const store = memoryStore();
    rememberServerModels(server, NOW, store);
    const list = modelsWhileServerUnreachable(SUPPORTED_MODELS, NOW + 60_000, store);
    expect(list.models.map((m) => m.id)).toEqual([...SUPPORTED_MODELS.map((m) => m.id), 'claude-haiku-5-5', 'gpt-5.6-terra']);
    expect(list.line).toBe(CACHED_MODEL_LIST_LINE);
    // Every cloud id offered came from the server.
    const cloudIds = list.models.filter((m) => !isLocal(m.id)).map((m) => m.id);
    expect(cloudIds.every((id) => server.some((s) => s.id === id))).toBe(true);
  });
});

describe('a copy too old', () => {
  it('is not offered: only on-device models and the need-the-server line', () => {
    const store = memoryStore();
    rememberServerModels(server, NOW, store);
    expect(readServerModels(NOW + SERVER_MODEL_LIST_MAX_AGE_MS, store)).not.toBeNull();
    const list = modelsWhileServerUnreachable(SUPPORTED_MODELS, NOW + SERVER_MODEL_LIST_MAX_AGE_MS + 1, store);
    expect(list.models).toEqual(SUPPORTED_MODELS);
    expect(list.line).toBe(CLOUD_MODELS_NEED_SERVER_LINE);
  });

  it('a copy from the future (clock moved) or a broken one is not offered either', () => {
    const store = memoryStore();
    rememberServerModels(server, NOW + 10_000, store);
    expect(readServerModels(NOW, store)).toBeNull();
    store.map.set(SERVER_MODEL_LIST_KEY, '{not json');
    expect(readServerModels(NOW, store)).toBeNull();
    store.map.set(SERVER_MODEL_LIST_KEY, JSON.stringify({ savedAt: NOW, models: [{ nope: 1 }] }));
    expect(readServerModels(NOW, store)).toBeNull();
  });
});

describe('the chat bar', () => {
  const base = { localModelSelected: false, selectedModelId: 'claude-haiku-4-5', userPickedModelId: null, agentPreferredModel: null };

  it("names the server's model for the Agent, not the phone default", () => {
    expect(chatBarModelId({ ...base, instanceResolvedModel: 'gpt-5.6-terra' })).toBe('gpt-5.6-terra');
    expect(chatBarModelId({ ...base, instanceResolvedModel: null })).toBeNull();
  });

  it('a pick wins, then the Agent account choice; an on-device pick names itself', () => {
    expect(chatBarModelId({ ...base, userPickedModelId: 'claude-sonnet-4-6', instanceResolvedModel: 'gpt-5.6-terra' })).toBe('claude-sonnet-4-6');
    expect(chatBarModelId({ ...base, agentPreferredModel: 'claude-haiku-5-5', instanceResolvedModel: 'gpt-5.6-terra' })).toBe('claude-haiku-5-5');
    expect(chatBarModelId({ ...base, localModelSelected: true, selectedModelId: 'gemma-4-2b', instanceResolvedModel: 'gpt-5.6-terra' })).toBe('gemma-4-2b');
  });

  it('both pickers use the kept list and the line; routing keeps its fallback id', () => {
    const chat = fs.readFileSync(path.join(ROOT, 'src/screens/agent/AgentChatScreen.tsx'), 'utf8');
    // O-33: the list loading and 选模型面板 moved to src/screens/agent/chat/ (the screen calls both).
    const modelList = fs.readFileSync(path.join(ROOT, 'src/screens/agent/chat/useChatModelList.ts'), 'utf8');
    const picker = fs.readFileSync(path.join(ROOT, 'src/screens/agent/chat/ChatModelPicker.tsx'), 'utf8');
    expect(chat).toContain("import { useChatModelList } from './chat/useChatModelList';");
    expect(chat).toContain('<ChatModelPicker');
    expect(modelList).toContain('rememberServerModels(cloudModels);');
    expect(modelList).toContain('const fallback = modelsWhileServerUnreachable(SUPPORTED_MODELS);');
    expect(picker).toContain('subtitle={modelListLine ? t(modelListLine) :');
    expect(chat).toContain("finalFallbackModel: 'claude-haiku-4-5',");
    const engine = fs.readFileSync(path.join(ROOT, 'src/components/SelectEngineModal.tsx'), 'utf8');
    expect(engine).toContain('const fallback = modelsWhileServerUnreachable(SUPPORTED_MODELS);');
    expect(engine).toContain('{listLine ? t(listLine) :');
  });
});

describe('m154 review #2 and #7: both writers keep the same fields', () => {
  it('one on-device check: it covers the built-in list, and the chat screen builds its list from it', () => {
    expect(SUPPORTED_MODELS.every((model) => isOnDeviceModelId(model.id))).toBe(true);
    expect(isOnDeviceModelId('claude-haiku-5-5')).toBe(false);
    expect(isOnDeviceModelId(null)).toBe(false);
    // O-33: the chat screen's on-device list lives in src/screens/agent/chat/chatModels.ts (the screen imports it).
    const chat = fs.readFileSync(path.join(ROOT, 'src/screens/agent/AgentChatScreen.tsx'), 'utf8');
    const chatModels = fs.readFileSync(path.join(ROOT, 'src/screens/agent/chat/chatModels.ts'), 'utf8');
    expect(chat).toMatch(/import \{[^}]*\bisLocalOnlyModelId\b[^}]*\} from '\.\/chat\/chatModels';/);
    expect(chatModels).toContain('export const LOCAL_ONLY_MODEL_IDS = new Set([MobileLocalInferenceService.modelId, ...ON_DEVICE_MODEL_IDS]);');
  });

  it('selectionId, billing type and provider name survive the copy; availability is always available', () => {
    const store = memoryStore();
    rememberServerModels(
      [
        { ...server[0], billingType: 'subscription', providerName: 'Agentrix 账号池', availability: 'requires_key' },
        { ...server[1], billingType: 'bogus' as never },
      ],
      NOW,
      store,
    );
    const kept = readServerModels(NOW + 1, store)?.models ?? [];
    expect(kept[0]).toMatchObject({ selectionId: 'sel-1', billingType: 'subscription', providerName: 'Agentrix 账号池', availability: 'available' });
    expect(kept[1].billingType).toBeUndefined();
  });

  it('the engine picker maps selectionId and billing like the chat picker, with no checks of its own', () => {
    const engine = fs.readFileSync(path.join(ROOT, 'src/components/SelectEngineModal.tsx'), 'utf8');
    expect(engine).toContain('selectionId: m.selectionId,');
    expect(engine).toContain('rememberServerModels(next);');
    expect(engine).not.toMatch(/rememberServerModels\(next, /);
    // O-33: the chat picker's list is read in src/screens/agent/chat/useChatModelList.ts.
    const chat = fs.readFileSync(path.join(ROOT, 'src/screens/agent/chat/useChatModelList.ts'), 'utf8');
    expect(chat).toContain("billingType: m.billingType || 'platform',");
    expect(chat).toContain('providerName: m.provider,');
  });
});

describe('m154 review #3: the server answers with an empty list', () => {
  it('on-device models only and a line saying so; the kept copy stays for a later outage', () => {
    const store = memoryStore();
    rememberServerModels(server, NOW, store);
    const empty = modelsWhenServerListEmpty(SUPPORTED_MODELS);
    expect(empty.models).toEqual(SUPPORTED_MODELS);
    expect(empty.line).toBe(SERVER_LIST_EMPTY_LINE);
    expect(empty.line.zh).toBe('服务器现在没有可选的云端模型。');
    expect(readServerModels(NOW + 1, store)?.models).toHaveLength(2);
  });

  it('both pickers use it for an empty answer', () => {
    // O-33: the chat picker's list is read in src/screens/agent/chat/useChatModelList.ts.
    for (const file of ['src/screens/agent/chat/useChatModelList.ts', 'src/components/SelectEngineModal.tsx']) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
      expect(source).toContain('} else if (Array.isArray(models)) {');
      expect(source).toContain('const empty = modelsWhenServerListEmpty(SUPPORTED_MODELS);');
    }
  });
});
