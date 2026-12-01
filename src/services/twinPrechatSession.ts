/** The twins-talk-first client bound to this app's session (twinPrechat.ts), like introductionsSession.ts. */
import { getApiConfig } from './api';
import { mobileV6HttpTransport } from './mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { createMobileTwinPrechatClient, type MobileTwinPrechatClient } from './twinPrechat';
export function mobileTwinPrechatClient(): MobileTwinPrechatClient {
  return createMobileTwinPrechatClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}
