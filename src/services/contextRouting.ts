/**
 * The owner's data-level routing settings on the phone (L8 1b A3, `/ai-providers/context-routing`), only as far as the
 * bring-in needs them (C-120, owner 12-02): what the owner brought in is private, so the platform's own models (the
 * shared pool) do not get it unless the owner allows the `imported` category. The full settings page is the web's
 * 「模型与密钥」; the phone only offers this one switch right after a bring-in.
 *
 * - Server switch off (404): `closed`. Nothing is filtered then, so there is nothing to offer.
 * - A body the shared decoder refuses: `unreadable` (shown as nothing; never guessed).
 * - Saving keeps every other setting and every other category as stored (`withPoolOptInCategoryV1`).
 */
import { apiFetch } from './api';
import {
  decodeContextRoutingSettingsV1,
  withPoolOptInCategoryV1,
  type ContextRoutingSettingsV1,
} from '../../shared/types/context-data-class';

export const CONTEXT_ROUTING_PATH = '/ai-providers/context-routing' as const;

export type ContextRoutingRead =
  | { status: 'open'; settings: ContextRoutingSettingsV1; importedAllowed: boolean }
  | { status: 'closed' }
  | { status: 'unreadable' };

type Fetcher = <T>(path: string, options?: RequestInit) => Promise<T>;

const statusOf = (error: unknown): number | undefined => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
};

export function readContextRoutingBody(body: unknown): ContextRoutingRead {
  const decoded = decodeContextRoutingSettingsV1(body);
  if (decoded.ok === false) return { status: 'unreadable' };
  return { status: 'open', settings: decoded.value, importedAllowed: decoded.value.poolOptInCategories?.includes('imported') === true };
}

export async function readContextRouting(fetcher: Fetcher = apiFetch): Promise<ContextRoutingRead> {
  try {
    return readContextRoutingBody(await fetcher<unknown>(CONTEXT_ROUTING_PATH));
  } catch (error) {
    if (statusOf(error) === 404) return { status: 'closed' };
    throw error;
  }
}

/** Turn `imported` on for the platform-paid models, keeping everything else as the server stored it. */
export async function allowImportedForPlatformModels(
  current: ContextRoutingSettingsV1,
  fetcher: Fetcher = apiFetch,
): Promise<ContextRoutingRead> {
  return setImportedForPlatformModels(current, true, fetcher);
}
/** Turn `imported` on or off for the platform-paid models (the memory center's switch), keeping everything else as stored. */
export async function setImportedForPlatformModels(
  current: ContextRoutingSettingsV1,
  allowed: boolean,
  fetcher: Fetcher = apiFetch,
): Promise<ContextRoutingRead> {
  const next: ContextRoutingSettingsV1 = {
    ...current,
    poolOptInCategories: withPoolOptInCategoryV1(current.poolOptInCategories, 'imported', allowed),
  };
  const body = await fetcher<unknown>(CONTEXT_ROUTING_PATH, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next),
  });
  return readContextRoutingBody(body);
}

/** Words for the offer under 「写好了 N 条」. */
export const BRING_IN_POOL_COPY = {
  heading: { zh: '要让平台的模型也用这些吗？', en: 'Let the platform’s models use these too?' },
  body: {
    zh: '带进来的内容算私密级。现在只有你自己的 Key 或本机模型能用；平台提供的模型（额度池）用不上，问它会说不知道。打开以后，平台的模型也能用你勾过、带进来的内容，受限级的照旧不给。随时可以在网页「模型与密钥」里关掉。',
    en: 'What you bring in counts as private. Right now only your own key or a model on your device can use it; the platform’s models (the shared pool) cannot, and will say they do not know. Turn this on and the platform’s models can use what you ticked and brought in; restricted items still stay out. You can turn it off any time under Models & keys on the web.',
  },
  allow: { zh: '让平台的模型也用', en: 'Let them use it' },
  allowed: { zh: '平台的模型也会用你带进来的内容，下一条消息起生效。可以在网页「模型与密钥」里关掉。', en: 'The platform’s models will use what you brought in, from your next message. You can turn this off under Models & keys on the web.' },
  failed: { zh: '没开成，请稍后再试，或者到网页「模型与密钥」里打开。', en: 'That did not work. Try again later, or turn it on under Models & keys on the web.' },
} as const;
