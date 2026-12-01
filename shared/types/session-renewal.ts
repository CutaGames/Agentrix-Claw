/**
 * D-121 (owner decision 11-30, D-115 #3 plan A): a sign-in that is in use is renewed instead of running out.
 *
 * POST /api/auth/renew with the current session token as `Authorization: Bearer` gives back a new token. The new token
 * keeps the original sign-in time (`auth_time`) and token version (`tv`), so it is never a "recent sign-in" and
 * "sign out of all devices" still ends it. Its lifetime is the server's JWT_EXPIRES_IN, but never past
 * `auth_time + SESSION_RENEW_MAX_AGE_SECONDS_V1`: after 90 days from signing in the answer is 403
 * `session_renew_limit_reached` and the person signs in again. Guest, operator and app (OAuth / MCP) tokens are refused.
 *
 * A client renews when less than half of its token's lifetime is left (`sessionRenewDueV1`). If the call fails it keeps
 * the token it has and does not sign out. Phone first (11-30); web and desktop later.
 */
export const SESSION_RENEW_PATH_V1 = '/auth/renew';
/** 90 days from `auth_time`: no renewed token lives past this. */
export const SESSION_RENEW_MAX_AGE_SECONDS_V1 = 90 * 24 * 60 * 60;
export const SESSION_RENEW_ERROR_CODES_V1 = {
  /** 403: only a signed-in person's own session token can be renewed (not a guest, operator or app token). */
  userOnly: 'session_renew_user_only',
  /** 403: the token must come as `Authorization: Bearer`, not only the cookie. */
  requiresBearer: 'session_renew_requires_bearer',
  /** 403: 90 days since signing in, or the token already runs to that limit; sign in again. */
  limitReached: 'session_renew_limit_reached',
} as const;
export interface SessionRenewResponseV1 {
  ok: true;
  access_token: string;
  /** When the new token stops working, seconds since 1970. */
  expiresAt: number;
}
/**
 * True when a token issued at `iat` and running out at `exp` (seconds) has less than half of its lifetime left at
 * `nowSeconds` and has not run out yet. Anything unreadable is false.
 */
export function sessionRenewDueV1(iat: unknown, exp: unknown, nowSeconds: number): boolean {
  if (typeof iat !== 'number' || typeof exp !== 'number' || !Number.isFinite(iat) || !Number.isFinite(exp) || !Number.isFinite(nowSeconds)) return false;
  const lifetime = exp - iat;
  const left = exp - nowSeconds;
  return lifetime > 0 && left > 0 && left < lifetime / 2;
}
