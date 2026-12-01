/**
 * D-121 (owner 11-30, decision 1): renew the sign-in while the phone is being used (shared/types/session-renewal.ts).
 *
 * On start (after the server confirmed the sign-in) and each time the app comes to the foreground, `maybeRenew` looks at
 * the token this phone holds. With less than half of its lifetime left it asks POST /auth/renew once and swaps in the new
 * token. Any failure keeps the old token and signs nobody out: a 401 goes through the usual session check (api.ts),
 * a 403 (90 days since signing in, guest) is remembered so this token is not asked about again until the next sign-in.
 */
import { apiFetch } from './api';
import { tokenTimeClaims } from './guestSession';
import { SESSION_RENEW_PATH_V1, sessionRenewDueV1, type SessionRenewResponseV1 } from '../../shared/types/session-renewal';

export type SessionRenewOutcome = 'renewed' | 'not-due' | 'not-signed-in' | 'refused' | 'failed' | 'moved-on' | 'busy';
export interface SessionRenewalDeps {
  /** A real account is signed in (not a guest). */
  isSignedIn: () => boolean;
  currentToken: () => string | null | undefined;
  /** Swap `oldToken` for `newToken` everywhere it is kept; false when the app no longer holds `oldToken`. */
  replaceToken: (oldToken: string, newToken: string) => Promise<boolean>;
  request?: () => Promise<SessionRenewResponseV1>;
  nowMs?: () => number;
}

export function createSessionRenewal(deps: SessionRenewalDeps) {
  const request = deps.request ?? (() => apiFetch<SessionRenewResponseV1>(SESSION_RENEW_PATH_V1, { method: 'POST' }));
  const nowMs = deps.nowMs ?? (() => Date.now());
  let inFlight: Promise<SessionRenewOutcome> | null = null;
  let refusedToken: string | null = null;

  async function run(): Promise<SessionRenewOutcome> {
    const token = deps.currentToken();
    if (!deps.isSignedIn() || !token) return 'not-signed-in';
    if (token === refusedToken) return 'refused';
    const times = tokenTimeClaims(token);
    if (!sessionRenewDueV1(times?.iat, times?.exp, Math.floor(nowMs() / 1000))) return 'not-due';
    let answer: SessionRenewResponseV1;
    try {
      answer = await request();
    } catch (error) {
      const status = (error as { status?: unknown } | null)?.status;
      if (status === 403) refusedToken = token;
      console.warn('[sessionRenewal] renew did not go through; keeping the current sign-in. status:', typeof status === 'number' ? status : 'none');
      return status === 403 ? 'refused' : 'failed';
    }
    const next = answer?.access_token;
    if (typeof next !== 'string' || next.split('.').length !== 3) return 'failed';
    if (deps.currentToken() !== token) return 'moved-on';
    return (await deps.replaceToken(token, next)) ? 'renewed' : 'moved-on';
  }

  return {
    /** Never throws. Calls made while one is running get that one's outcome as 'busy'. */
    maybeRenew(): Promise<SessionRenewOutcome> {
      if (inFlight) return inFlight.then(() => 'busy' as const);
      inFlight = run()
        .catch(() => 'failed' as const)
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    },
  };
}
