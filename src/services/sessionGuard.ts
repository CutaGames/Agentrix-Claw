/**
 * Is the saved sign-in still good? (mobile audit M-25)
 *
 * Only the server refusing the token (a 401 on "who am I") means the sign-in is over. No network, a timeout, a
 * server error or an odd body mean "don't know", and the app keeps the sign-in it has. Signing out deletes the
 * wallet shard and the recovery code kept on the phone (authStore.clearAuth), so it must not happen on a guess.
 *
 *   - On start (App.tsx): `startSessionProbe` + `startupSessionAction`.
 *   - While in use (authStore wires it to api.ts): a 401 from any request makes `createSessionGuard` ask once;
 *     the app signs out only when that answer is a 401 as well.
 */
import { apiFetch, type UnauthorizedEvent } from './api';

export type SessionProbe =
  | { kind: 'signed-in'; me: any }
  | { kind: 'signed-out' }
  | { kind: 'unknown'; reason: 'unreachable' | 'timeout' | 'malformed' };

export const SESSION_PROBE_PATH = '/auth/me';
/** How long the start screen waits for the answer before it goes on with the saved sign-in. */
export const SESSION_PROBE_STARTUP_WAIT_MS = 6000;
/** After the server confirmed the sign-in, further 401s are not re-checked for this long. */
export const SESSION_GUARD_QUIET_MS = 60_000;

export async function probeSession(fetchMe: () => Promise<any> = () => apiFetch<any>(SESSION_PROBE_PATH)): Promise<SessionProbe> {
  try {
    const me = await fetchMe();
    return me && me.id ? { kind: 'signed-in', me } : { kind: 'unknown', reason: 'malformed' };
  } catch (error) {
    return (error as { status?: unknown } | null)?.status === 401 ? { kind: 'signed-out' } : { kind: 'unknown', reason: 'unreachable' };
  }
}

/**
 * `first` is the answer if it comes within `waitMs`, otherwise "unknown / timeout"; `settled` is the real answer
 * whenever it comes, so a slow network can still update the app after the start screen has gone.
 */
export function startSessionProbe(waitMs: number, fetchMe?: () => Promise<any>): { first: Promise<SessionProbe>; settled: Promise<SessionProbe> } {
  const settled = probeSession(fetchMe);
  if (!(waitMs > 0)) return { first: settled, settled };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<SessionProbe>((resolve) => {
    timer = setTimeout(() => resolve({ kind: 'unknown', reason: 'timeout' }), waitMs);
  });
  const first = Promise.race([settled, timeout]).then((answer) => {
    if (timer) clearTimeout(timer);
    return answer;
  });
  return { first, settled };
}

/**
 * What the start does with the answer:
 *   - 'use-fresh': the server sent the profile; use it.
 *   - 'sign-out': the server refused the token.
 *   - 'keep-saved': no answer; keep showing the saved profile.
 *   - 'sign-in-page': no answer and no saved profile to show; wait on the sign-in page, keep the token for next time.
 */
export type StartupSessionAction = 'use-fresh' | 'sign-out' | 'keep-saved' | 'sign-in-page';

export function startupSessionAction(probe: SessionProbe, hasSavedUser: boolean): StartupSessionAction {
  if (probe.kind === 'signed-in') return 'use-fresh';
  if (probe.kind === 'signed-out') return 'sign-out';
  return hasSavedUser ? 'keep-saved' : 'sign-in-page';
}

export interface SessionGuardDeps {
  /** A real account is signed in (not a guest, not the sign-in page). */
  isSignedIn(): boolean;
  /** The token requests are sent with right now. */
  currentToken(): string | undefined;
  probe(): Promise<SessionProbe>;
  /** Drop the saved sign-in that used `token`, and say so. */
  expire(token: string): unknown;
  now?(): number;
  quietMs?: number;
}

export type SessionGuardResult = 'ignored' | 'still-valid' | 'expired' | 'unknown';

export function createSessionGuard(deps: SessionGuardDeps): { onUnauthorized(event: UnauthorizedEvent): Promise<SessionGuardResult> } {
  const now = deps.now ?? Date.now;
  const quietMs = deps.quietMs ?? SESSION_GUARD_QUIET_MS;
  let running: Promise<SessionGuardResult> | null = null;
  let confirmed: { token: string; at: number } | null = null;

  const settle = async (token: string, alreadyRefused: boolean): Promise<SessionGuardResult> => {
    try {
      if (!alreadyRefused) {
        const probe = await deps.probe();
        if (probe.kind === 'signed-in') {
          confirmed = { token, at: now() };
          return 'still-valid';
        }
        if (probe.kind !== 'signed-out') return 'unknown';
        // Signed in again (or out) while the question was on its way: that answer is about an old token.
        if (deps.currentToken() !== token) return 'ignored';
      }
      await deps.expire(token);
      return 'expired';
    } catch (e) {
      console.warn('[sessionGuard] check failed:', e);
      return 'unknown';
    }
  };

  return {
    onUnauthorized(event) {
      const token = event?.token;
      // A request from an earlier sign-in, a guest, or the sign-in page: nothing to end.
      if (!token || !deps.isSignedIn() || deps.currentToken() !== token) return Promise.resolve('ignored');
      // One question at a time; this also swallows the 401 of the question itself.
      if (running) return running;
      const refusedOnProbePath = String(event.path || '').split('?')[0] === SESSION_PROBE_PATH;
      if (!refusedOnProbePath && confirmed && confirmed.token === token && now() - confirmed.at < quietMs) {
        return Promise.resolve('ignored');
      }
      const run: Promise<SessionGuardResult> = settle(token, refusedOnProbePath).then((result) => {
        if (running === run) running = null;
        return result;
      });
      running = run;
      return run;
    },
  };
}
