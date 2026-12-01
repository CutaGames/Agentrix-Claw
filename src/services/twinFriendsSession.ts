/**
 * The invite-link client bound to this app's session (twinFriends.ts): same transport, API base and token as the twin
 * huddle client (twinHuddleSession.ts); the link opens on the web app.
 */
import { APP_URL } from '../config/env';
import { getApiConfig } from './api';
import { mobileV6HttpTransport } from './mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { createMobileTwinFriendsClient, type MobileTwinFriendsClient } from './twinFriends';
export function mobileTwinFriendsClient(): MobileTwinFriendsClient {
  return createMobileTwinFriendsClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    webOrigin: APP_URL,
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}
