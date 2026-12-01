/**
 * The referrals client bound to this app's session (introductions.ts): same transport, API base and token as the
 * other twin clients (twinFindSession.ts); the client's consent page and the peer's invitation open on the web app.
 */
import { APP_URL } from '../config/env';
import { getApiConfig } from './api';
import { mobileV6HttpTransport } from './mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { createMobileIntroductionsClient, type MobileIntroductionsClient } from './introductions';
export function mobileIntroductionsClient(): MobileIntroductionsClient {
  return createMobileIntroductionsClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    webOrigin: APP_URL,
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}
