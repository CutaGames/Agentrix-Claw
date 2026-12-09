/**
 * One short line the app shows about the saved sign-in (mobile audit M-25):
 *   - 'expired': the server no longer accepts it, so the app went back to the sign-in page (shown there).
 *   - 'offline': the server could not be reached when the app opened, so the last sign-in is being used
 *     (shown for a few seconds under the status bar).
 * 'offline' is kept in memory only. 'expired' is also saved on the phone, so it is still there when the app is opened
 * again; a new sign-in clears both.
 */
export type SessionNotice = 'expired' | 'offline';

export const SESSION_NOTICE_TEXT: Readonly<Record<SessionNotice, Readonly<{ zh: string; en: string }>>> = Object.freeze({
  expired: Object.freeze({ zh: '登录已过期，请重新登录。', en: 'Your sign-in has expired. Please sign in again.' }),
  offline: Object.freeze({ zh: '连不上服务器，先用上次的登录。', en: "Can't reach the server. Using your last sign-in." }),
});

let current: SessionNotice | null = null;
const listeners = new Set<() => void>();

export function getSessionNotice(): SessionNotice | null {
  return current;
}

/**
 * Where "expired" is kept so it survives the app being closed (C-81 #4): the sign-in can end while the app runs in the
 * background (a 401 signs it out), the system then stops the app, and the next start would open on a bare sign-in page.
 * Only 'expired' is kept; 'offline' is a few seconds long and never saved. Registered by the auth store.
 */
export interface SessionNoticePersistence {
  read(): boolean;
  write(expired: boolean): void;
}

let persistence: SessionNoticePersistence | null = null;

/** Registers where 'expired' is kept and, when it was left there by an earlier run, shows it again. */
export function registerSessionNoticePersistence(store: SessionNoticePersistence): void {
  persistence = store;
  try {
    if (current === null && store.read()) setSessionNotice('expired');
  } catch (e) {
    console.warn('[sessionNotice] could not read the saved notice:', e);
  }
}

function persist(next: SessionNotice | null): void {
  if (persistence === null || next === 'offline') return;
  try {
    persistence.write(next === 'expired');
  } catch (e) {
    console.warn('[sessionNotice] could not save the notice:', e);
  }
}

export function setSessionNotice(next: SessionNotice | null): void {
  persist(next);
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      console.warn('[sessionNotice] listener failed:', e);
    }
  });
}

export function subscribeSessionNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
