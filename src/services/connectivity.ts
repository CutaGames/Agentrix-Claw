/**
 * Whether the phone can reach our server right now (mobile audit M-26). The app has no network-state library, so the
 * requests say it: one that fails before any HTTP answer marks the server unreachable, and any HTTP answer, whatever
 * its status, marks it reachable again. While unreachable, a light probe asks `/health` every few seconds, so the
 * "no connection" line goes away and the pages refresh without the user doing anything.
 */
export type Connectivity = 'online' | 'offline';

export const OFFLINE_TEXT: Readonly<{ zh: string; en: string }> = Object.freeze({
  zh: '没有网络，连上后再试。',
  en: "No connection. Try again once you're back online.",
});

export const PROBE_INTERVAL_MS = 10_000;
export const PROBE_TIMEOUT_MS = 5_000;
/** For short reads that would otherwise spin as long as the platform lets a request hang. */
export const REQUEST_DEADLINE_MS = 15_000;

const UNREACHABLE_NAME = 'ServerUnreachableError';

let current: Connectivity = 'online';
let probeBase: string | null = null;
let probeTimer: ReturnType<typeof setInterval> | null = null;
let probing = false;
const listeners = new Set<() => void>();
const reconnectListeners = new Set<() => void>();

function emit(set: Set<() => void>): void {
  set.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      console.warn('[connectivity] listener failed:', e);
    }
  });
}

function rememberBase(baseUrl: string | undefined): void {
  if (baseUrl) probeBase = baseUrl.replace(/\/+$/, '');
}

export function getConnectivity(): Connectivity {
  return current;
}

export function subscribeConnectivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called when the server answers again after being unreachable. */
export function onReconnect(listener: () => void): () => void {
  reconnectListeners.add(listener);
  return () => {
    reconnectListeners.delete(listener);
  };
}

/** A request that never got an HTTP answer. A caller's own abort is not evidence either way. */
export function isNetworkFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if (typeof (error as { status?: unknown }).status === 'number') return false;
  const name = (error as { name?: unknown }).name;
  if (name === UNREACHABLE_NAME) return true;
  if (name === 'AbortError') return false;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && /network request failed|failed to fetch|network error/i.test(message);
}

export function markReachable(baseUrl?: string): void {
  rememberBase(baseUrl);
  stopProbe();
  if (current === 'online') return;
  current = 'online';
  emit(listeners);
  emit(reconnectListeners);
}

export function markUnreachable(baseUrl?: string): void {
  rememberBase(baseUrl);
  if (current !== 'offline') {
    current = 'offline';
    emit(listeners);
  }
  startProbe();
}

function startProbe(): void {
  if (probeTimer || !probeBase || typeof fetch !== 'function') return;
  probeTimer = setInterval(() => void probeOnce(), PROBE_INTERVAL_MS);
  // Never keeps a Node process (tests) alive; React Native timers have no unref.
  (probeTimer as { unref?: () => void }).unref?.();
}

function stopProbe(): void {
  if (!probeTimer) return;
  clearInterval(probeTimer);
  probeTimer = null;
}

async function probeOnce(): Promise<void> {
  if (probing || !probeBase) return;
  probing = true;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(`${probeBase}/health`, { method: 'GET', signal: controller?.signal });
    markReachable();
  } catch {
    // Still unreachable; the next tick asks again.
  } finally {
    clearTimeout(timer);
    probing = false;
  }
}

/** Settles a read within `ms`: past that the server counts as unreachable and the read fails, so nothing spins forever. */
export async function withRequestDeadline<T>(run: () => Promise<T>, ms: number = REQUEST_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      markUnreachable();
      reject(Object.assign(new Error(OFFLINE_TEXT.en), { name: UNREACHABLE_NAME }));
    }, ms);
  });
  try {
    return await Promise.race([run(), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
