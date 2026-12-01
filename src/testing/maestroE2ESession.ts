/**
 * Maestro UI-test build only (EXPO_PUBLIC_MAESTRO_E2E=1, App.tsx `seedMaestroE2ESession`).
 *
 * That build signs in with a made-up token ('e2e-token') so the flows can drive the real tabs. The server refuses that
 * token on every request. Since 03ebfce98 (mobile audit M-25) authStore ends a sign-in the server refuses: a 401, then
 * "who am I" answers 401 too, so the app drops the sign-in and goes to the sign-in page with 「登录已过期」. In the 12-01
 * build 559 that happened 1.7 s after launch, and both four-zone Maestro flows failed on the sign-in page (DESK-22).
 *
 * `keepSeededSessionSignedIn` takes those two sign-out hooks off the API client, so the made-up sign-in stays. It does
 * nothing unless the build was made with EXPO_PUBLIC_MAESTRO_E2E=1, so a store or preview build keeps both hooks.
 */
import { setSessionRevokedHandler, setUnauthorizedHandler } from '../services/api';

export function keepSeededSessionSignedIn(): boolean {
  if (process.env.EXPO_PUBLIC_MAESTRO_E2E !== '1') return false;
  setUnauthorizedHandler(null);
  setSessionRevokedHandler(null);
  return true;
}
