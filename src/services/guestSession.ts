/**
 * Mobile audit Q-2: 「先逛逛」 (browse as a guest) survives a restart.
 *
 * setGuest keeps the guest token only in the saved auth store, never in SecureStore, and the server gives it 7 days.
 * A guest's 401 is left alone on purpose (sessionGuard), so a token that has run out is dropped at start instead of
 * failing every request until the person signs in.
 */

/** The token's `iat` and `exp` claims as written (not checked), or null when it can't be read. */
export function tokenTimeClaims(token: string): { iat?: unknown; exp?: unknown } | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = globalThis as any;
  if (typeof g.atob !== 'function') return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(g.atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))) as { iat?: unknown; exp?: unknown } | null;
    return claims && typeof claims === 'object' ? { iat: claims.iat, exp: claims.exp } : null;
  } catch {
    return null;
  }
}

/** When the token stops working, in seconds since 1970, or null when it can't be read. */
export function tokenExpiresAt(token: string): number | null {
  const exp = tokenTimeClaims(token)?.exp;
  return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
}

/** A saved guest token can still be sent: it can be read and has more than a minute left. */
export function guestTokenUsable(token: string | null | undefined, nowMs: number = Date.now()): token is string {
  if (!token) return false;
  const expiresAt = tokenExpiresAt(token);
  return expiresAt !== null && expiresAt * 1000 > nowMs + 60_000;
}
