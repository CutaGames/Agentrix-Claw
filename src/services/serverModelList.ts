/**
 * The model list a picker shows (m154 fix 2). Online it is the server's list, and the phone keeps a copy with the time
 * it got it. When the server cannot be reached, the picker shows that copy if it is fresh enough, and otherwise only the
 * models on this phone, with a line saying cloud models need the server. It never makes up a cloud list of its own: the
 * old built-in fallback named 「Claude Haiku 4.5（平台默认 API）」 while the server's default was something else.
 */
import type { ModelOption } from '../stores/settingsStore';
import { mmkvStorage } from '../stores/mmkvStorage';

export const SERVER_MODEL_LIST_KEY = 'agentrix-server-model-list-v1';
/** A copy older than this is not shown: the server may have dropped those models since. */
export const SERVER_MODEL_LIST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const CLOUD_MODELS_NEED_SERVER_LINE = Object.freeze({
  zh: '连上服务器以后才能选云端模型。',
  en: 'Cloud models can be picked once the server can be reached.',
});

export const CACHED_MODEL_LIST_LINE = Object.freeze({
  zh: '连不上服务器，这是上次从服务器拿到的名单。',
  en: "Can't reach the server. This is the list it last gave this phone.",
});

/** Shown when the server answered but offered no cloud model: the picker lists on-device models only. */
export const SERVER_LIST_EMPTY_LINE = Object.freeze({
  zh: '服务器现在没有可选的云端模型。',
  en: 'The server has no cloud models to pick right now.',
});

/** Shown in the chat bar when the server has not named this Agent's model yet. */
export const PLATFORM_DEFAULT_MODEL_LABEL = Object.freeze({ zh: '平台默认模型', en: 'Platform default model' });

/**
 * The models that run on this phone. The one check both pickers use before keeping the server's list, so the two writers
 * of the kept copy never disagree on what is on-device (m154 fix review #2).
 */
export const ON_DEVICE_MODEL_IDS: ReadonlyArray<string> = Object.freeze([
  'gemma-4-2b',
  'gemma-4-4b',
  'qwen3.5-omni-light',
  'qwen2.5-omni-3b',
  'gemma-nano-2b',
  'gemma-nano-2b-local',
]);

export function isOnDeviceModelId(modelId?: string | null): boolean {
  return !!modelId && ON_DEVICE_MODEL_IDS.includes(modelId);
}

export interface SavedServerModelList {
  savedAt: number;
  models: ModelOption[];
}

interface KeyValueStore {
  getItem: (name: string) => string | null | Promise<string | null>;
  setItem: (name: string, value: string) => unknown;
  removeItem?: (name: string) => unknown;
}

function storeOf(store?: KeyValueStore): KeyValueStore {
  return store ?? mmkvStorage;
}

const BILLING_TYPES = new Set(['platform', 'subscription', 'api-key']);

function cleanModel(value: unknown): ModelOption | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || !row.id || typeof row.label !== 'string') return null;
  return {
    id: row.id,
    label: row.label,
    provider: typeof row.provider === 'string' ? row.provider : '',
    icon: typeof row.icon === 'string' ? row.icon : '💎',
    ...(typeof row.badge === 'string' ? { badge: row.badge } : {}),
    availability: 'available',
    costTier: typeof row.costTier === 'string' ? row.costTier : '',
    ...(typeof row.selectionId === 'string' ? { selectionId: row.selectionId } : {}),
    ...(typeof row.billingType === 'string' && BILLING_TYPES.has(row.billingType)
      ? { billingType: row.billingType as ModelOption['billingType'] }
      : {}),
    ...(typeof row.providerName === 'string' ? { providerName: row.providerName } : {}),
  };
}

/** Keeps the server's cloud models (never on-device ones) with the time they came. */
export function rememberServerModels(
  models: ReadonlyArray<ModelOption>,
  now: number = Date.now(),
  store?: KeyValueStore,
): void {
  const cloud = models.filter((model) => !isOnDeviceModelId(model.id)).map(cleanModel).filter((m): m is ModelOption => !!m);
  if (cloud.length === 0) return;
  try {
    storeOf(store).setItem(SERVER_MODEL_LIST_KEY, JSON.stringify({ savedAt: now, models: cloud }));
  } catch {
    // A copy that could not be kept only means the next offline picker shows on-device models.
  }
}

/**
 * Drops the kept copy. Called when the account signed in changes (accountSwitch.ts): the list names the previous
 * account's own AI accounts and pool entries, which the next account on this phone must not see.
 */
export function forgetServerModels(store?: KeyValueStore): void {
  const s = storeOf(store);
  try {
    if (s.removeItem) s.removeItem(SERVER_MODEL_LIST_KEY);
    else s.setItem(SERVER_MODEL_LIST_KEY, '');
  } catch {
    // Nothing kept to drop.
  }
}

/** The kept copy, or null when there is none, it cannot be read, or it is older than the limit. */
export function readServerModels(now: number = Date.now(), store?: KeyValueStore): SavedServerModelList | null {
  let raw: unknown;
  try {
    raw = storeOf(store).getItem(SERVER_MODEL_LIST_KEY);
  } catch {
    return null;
  }
  if (typeof raw !== 'string' || !raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const savedAt = (parsed as { savedAt?: unknown })?.savedAt;
  const rows = (parsed as { models?: unknown })?.models;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || !Array.isArray(rows)) return null;
  if (savedAt > now || now - savedAt > SERVER_MODEL_LIST_MAX_AGE_MS) return null;
  const models = rows.map(cleanModel).filter((m): m is ModelOption => !!m);
  return models.length > 0 ? { savedAt, models } : null;
}

export interface UnreachablePickerList {
  models: ModelOption[];
  /** Which line the picker shows under its title. */
  line: typeof CLOUD_MODELS_NEED_SERVER_LINE | typeof CACHED_MODEL_LIST_LINE | typeof SERVER_LIST_EMPTY_LINE;
}

/**
 * The server answered with no cloud model: list on-device models only and say so. The kept copy is not shown (it would
 * look like the current list) and not wiped either (an empty answer may be a passing fault).
 */
export function modelsWhenServerListEmpty(localModels: ReadonlyArray<ModelOption>): UnreachablePickerList {
  return { models: [...localModels], line: SERVER_LIST_EMPTY_LINE };
}

/** What a picker lists while the server cannot be reached: on-device models, then the kept server copy if fresh. */
export function modelsWhileServerUnreachable(
  localModels: ReadonlyArray<ModelOption>,
  now: number = Date.now(),
  store?: KeyValueStore,
): UnreachablePickerList {
  const saved = readServerModels(now, store);
  if (!saved) return { models: [...localModels], line: CLOUD_MODELS_NEED_SERVER_LINE };
  const localIds = new Set(localModels.map((model) => model.id));
  return { models: [...localModels, ...saved.models.filter((model) => !localIds.has(model.id))], line: CACHED_MODEL_LIST_LINE };
}

/**
 * The model the chat bar names: an on-device pick, else what the person picked or the server gave this Agent. Never the
 * phone's own default id, which is only a routing fallback. Null means the server has not named one yet.
 */
export function chatBarModelId(args: {
  localModelSelected: boolean;
  selectedModelId: string | null | undefined;
  userPickedModelId: string | null | undefined;
  agentPreferredModel: string | null | undefined;
  instanceResolvedModel: string | null | undefined;
}): string | null {
  if (args.localModelSelected) return args.selectedModelId || null;
  return args.userPickedModelId || args.agentPreferredModel || args.instanceResolvedModel || null;
}
