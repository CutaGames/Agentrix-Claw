/**
 * Whether this phone can get pushes, and if not, why (m154 fix 8). Production had no push token at all: on Android the
 * build carries no Firebase config, so `getExpoPushTokenAsync` throws and the failure was only a console warning. Now
 * the reason is kept as a short code with its time — never the token, the raw error text or anything about the person —
 * and 设置 → 通知 says plainly that new things only show when the app is opened, with a retry.
 */
import { mmkv } from '../stores/mmkvStorage';

export type PushFailureReason =
  | 'permission_denied'
  | 'not_a_device'
  | 'push_service_missing'
  | 'token_failed'
  | 'server_unreachable'
  | 'server_refused';

export type PushRegistrationStatus =
  | { kind: 'unknown' }
  | { kind: 'registered'; at: number }
  | { kind: 'failed'; reason: PushFailureReason; at: number };

export const PUSH_STATUS_KEY = 'agentrix-push-registration-status-v1';

const REASONS: readonly PushFailureReason[] = ['permission_denied', 'not_a_device', 'push_service_missing', 'token_failed', 'server_unreachable', 'server_refused'];

interface KeyValue {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
}

let store: KeyValue = mmkv;
let current: PushRegistrationStatus = readStored();
const listeners = new Set<() => void>();
const retryListeners = new Set<() => void>();

function readStored(): PushRegistrationStatus {
  try {
    const raw = store.getString(PUSH_STATUS_KEY);
    if (!raw) return { kind: 'unknown' };
    const parsed = JSON.parse(raw) as { kind?: unknown; reason?: unknown; at?: unknown };
    const at = typeof parsed.at === 'number' && Number.isFinite(parsed.at) ? parsed.at : 0;
    if (parsed.kind === 'registered') return { kind: 'registered', at };
    if (parsed.kind === 'failed' && REASONS.includes(parsed.reason as PushFailureReason)) {
      return { kind: 'failed', reason: parsed.reason as PushFailureReason, at };
    }
  } catch {
    // An unreadable record is the same as none.
  }
  return { kind: 'unknown' };
}

function save(next: PushRegistrationStatus): void {
  current = next;
  try {
    // Only the kind, a reason code and a time: no token, no error text, no device or account detail.
    store.set(PUSH_STATUS_KEY, JSON.stringify(next));
  } catch {
    // Not kept across restarts; still shown for this run.
  }
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A broken listener does not stop the others.
    }
  });
}

/**
 * Sorts a failure from the push library into a reason code. The raw message is read here and dropped; only the code is
 * kept. A missing Firebase setup (Android without google-services.json) is `push_service_missing`.
 */
export function pushTokenFailureReason(error: unknown): PushFailureReason {
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  if (/firebase|fcm|google-services|FirebaseApp|gcm|play services/i.test(message)) return 'push_service_missing';
  if (/aps-environment|apns|entitlement/i.test(message)) return 'push_service_missing';
  if (/physical device|simulator|emulator/i.test(message)) return 'not_a_device';
  return 'token_failed';
}

/** A failure telling the server about the token: no HTTP answer, or the server said no. */
export function pushRegisterFailureReason(error: unknown): PushFailureReason {
  return typeof (error as { status?: unknown } | null)?.status === 'number' ? 'server_refused' : 'server_unreachable';
}

export function recordPushRegistered(now: number = Date.now()): void {
  save({ kind: 'registered', at: now });
}

export function recordPushFailed(reason: PushFailureReason, now: number = Date.now()): void {
  save({ kind: 'failed', reason, at: now });
}

export function getPushRegistrationStatus(): PushRegistrationStatus {
  return current;
}

export function subscribePushRegistrationStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 设置 → 通知 「重试」: asks the app to try registering again. */
export function requestPushRetry(): void {
  retryListeners.forEach((listener) => listener());
}

export function onPushRetry(listener: () => void): () => void {
  retryListeners.add(listener);
  return () => {
    retryListeners.delete(listener);
  };
}

/** Tests only. */
export function resetPushRegistrationStatusForTests(next?: KeyValue): void {
  if (next) store = next;
  current = readStored();
  listeners.clear();
  retryListeners.clear();
}

export const PUSH_UNAVAILABLE_LINE = Object.freeze({
  zh: '这台手机现在收不到推送，新的事要打开 Agentrix 才看得到。',
  en: "This phone can't get push notifications right now. New things show up when you open the app.",
});

export const PUSH_FAILURE_WHY: Readonly<Record<PushFailureReason, { zh: string; en: string }>> = Object.freeze({
  permission_denied: { zh: '系统设置里没有允许 Agentrix 发通知。', en: "Notifications for Agentrix are off in the phone's settings." },
  not_a_device: { zh: '模拟器收不到推送。', en: "An emulator can't get pushes." },
  push_service_missing: { zh: '这一版 Agentrix 还没接上手机的推送服务。', en: "This version of the app isn't connected to the phone's push service yet." },
  token_failed: { zh: '手机的推送服务没有给出推送地址。', en: "The phone's push service didn't give an address for pushes." },
  server_unreachable: { zh: '连不上服务器，推送地址没有登记上。', en: "Can't reach the server, so this phone wasn't registered for pushes." },
  server_refused: { zh: '服务器没有接受这台手机的推送登记。', en: "The server didn't accept this phone's push registration." },
});

export const PUSH_RETRY_LABEL = Object.freeze({ zh: '重试', en: 'Try again' });
