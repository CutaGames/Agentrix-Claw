// ClawLink Auth Store (Zustand)
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage } from './mmkvStorage';
import * as SecureStore from 'expo-secure-store';
import { CURRENT_TOKEN_ENV, TOKEN_ENV_STORE_KEY, tokenEnvMatches } from '../config/stagingMode';
import { getApiConfig, setApiConfig, setSessionRevokedHandler, setUnauthorizedHandler } from '../services/api';
import { createSessionGuard, startSessionProbe } from '../services/sessionGuard';
import { createSessionRenewal, type SessionRenewOutcome } from '../services/sessionRenewal';
import { registerSessionNoticePersistence, setSessionNotice } from '../services/sessionNotice';
import { resolveAgentDisplayName } from '../utils/agentDisplayName';

export type AuthProvider = 'google' | 'apple' | 'x' | 'telegram' | 'discord' | 'wallet' | 'email' | 'openclaw';

export interface OpenClawInstance {
  id: string;
  name: string;
  instanceUrl: string;
  status: 'active' | 'disconnected' | 'error';
  version?: string;
  deployType: 'cloud' | 'local' | 'server' | 'existing';
  relayToken?: string;   // set for relay-mode connections (ClawLink Agent)
  wsRelayUrl?: string;  // wss:// relay endpoint
  lastSyncAt?: string;
  agentAccountId?: string;
  capabilities?: {
    [key: string]: any;
  };
  resolvedModel?: string;
  resolvedModelLabel?: string;
  resolvedProvider?: string;
  hasCustomProvider?: boolean;
  metadata?: {
    agentAccountId?: string;
    [key: string]: any;
  };
}

export interface AuthUser {
  id: string;
  agentrixId: string;
  email?: string;
  nickname?: string;
  avatarUrl?: string;
  walletAddress?: string;
  roles: string[];
  provider?: AuthProvider;
  openClawInstances?: OpenClawInstance[];
  activeInstanceId?: string;
}

function normalizeAuthUserInstances(user: AuthUser): AuthUser {
  if (!user.openClawInstances) return user;
  return {
    ...user,
    openClawInstances: user.openClawInstances.map((instance, index) => ({
      ...instance,
      name: resolveAgentDisplayName(instance, `Agent ${index + 1}`),
    })),
  };
}

interface AuthState {
  // State
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  hasCompletedOnboarding: boolean;
  hasValidInvitation: boolean;
  activeInstance: OpenClawInstance | null;
  /** Guest (local-trial) mode: a guest token is active but no real account yet. */
  isGuest: boolean;
  /** Whether this install has already used its free guest trial scan. */
  guestTrialUsed: boolean;

  // Actions
  setAuth: (user: AuthUser, token: string) => Promise<void>;
  clearAuth: () => Promise<void>;
  setLoading: (loading: boolean) => void;
  setInitialized: (initialized: boolean) => void;
  restoreSession: () => Promise<boolean>;
  setOnboardingComplete: () => void;
  setInvitationValid: () => void;
  /** Activate guest (local-trial) mode with a guest JWT from POST /auth/guest. */
  setGuest: (token: string) => void;
  /** Mark the one free guest trial scan as consumed (per install). */
  markGuestTrialUsed: () => void;
  addInstance: (instance: OpenClawInstance) => void;
  setActiveInstance: (instanceId: string) => void;
  updateInstance: (instanceId: string, update: Partial<OpenClawInstance>) => void;
  removeInstance: (instanceId: string) => void;
  updateUser: (updates: Partial<AuthUser>) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      isInitialized: false,
      hasCompletedOnboarding: false,
      hasValidInvitation: false,
      activeInstance: null,
      isGuest: false,
      guestTrialUsed: false,

      setAuth: async (user, token) => {
        // Sync token to api config immediately so apiFetch works in the same tick
        setApiConfig({ token });
        // A new or confirmed sign-in: nothing left to say about the previous one (M-25).
        setSessionNotice(null);
        try {
          await SecureStore.setItemAsync('clawlink_token', token);
          // Which environment issued it (I-046): a token is never used against the other one.
          await SecureStore.setItemAsync(TOKEN_ENV_STORE_KEY, CURRENT_TOKEN_ENV);
        } catch (e) {
          console.warn('Failed to save token to SecureStore:', e);
        }
        // Normalize API and persisted legacy rows before they become UI state.
        const normalizedUser = normalizeAuthUserInstances(user);
        const previousUserId = get().user?.id;
        const currentActive = get().activeInstance;
        const previousActiveId = currentActive?.id ?? normalizedUser.activeInstanceId;
        const refreshedActive = previousActiveId
          ? normalizedUser.openClawInstances?.find((instance) => instance.id === previousActiveId) ?? null
          : null;
        const firstInstance = normalizedUser.openClawInstances?.[0] ?? null;
        // C-105 #8: the Agent kept from before is only ever this same account's, never the previous account's.
        const sameAccount = !previousUserId || previousUserId === normalizedUser.id;
        const activeInstance = refreshedActive ?? firstInstance ?? (
          currentActive && sameAccount
            ? { ...currentActive, name: resolveAgentDisplayName(currentActive) }
            : null
        );
        set({
          user: normalizedUser,
          token,
          isAuthenticated: true,
          isLoading: false,
          isGuest: false,
          activeInstance,
          hasValidInvitation: previousUserId && previousUserId !== normalizedUser.id ? false : get().hasValidInvitation,
        });
      },

      clearAuth: async () => {
        // C-105 #8: the API client stops sending this account's token at once (as the two server-ended paths below do),
        // so a page still on screen cannot fetch this account's data again after 退出登录.
        setApiConfig({ token: undefined });
        try {
          await SecureStore.deleteItemAsync('clawlink_token');
          await SecureStore.deleteItemAsync(TOKEN_ENV_STORE_KEY);
          await SecureStore.deleteItemAsync('mpc_shard_a');
          await SecureStore.deleteItemAsync('mpc_recovery_code');
          await SecureStore.deleteItemAsync('mpc_backup_confirmed');
        } catch (e) {
          console.warn('Failed to clear SecureStore:', e);
        }
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isLoading: false,
          isGuest: false,
          hasValidInvitation: false,
          activeInstance: null,
        });
      },

      setLoading: (loading) => set({ isLoading: loading }),
      setInitialized: (initialized) => set({ isInitialized: initialized }),
      setOnboardingComplete: () => set({ hasCompletedOnboarding: true }),
      setInvitationValid: () => set({ hasValidInvitation: true }),
      setGuest: (token) => {
        // Guest (local-trial) token: drives apiFetch but is NOT a real account.
        setApiConfig({ token });
        setSessionNotice(null);
        set({ token, isGuest: true, isAuthenticated: false });
      },
      markGuestTrialUsed: () => set({ guestTrialUsed: true }),

      restoreSession: async () => {
        try {
          let token = await SecureStore.getItemAsync('clawlink_token');
          if (!token) {
            token = get().token;
          }
          if (!token) {
            set({ isInitialized: true });
            return false;
          }
          // A token issued by the other environment (preview staging switch, I-046) is dropped, never sent.
          if (!tokenEnvMatches(await SecureStore.getItemAsync(TOKEN_ENV_STORE_KEY))) {
            await get().clearAuth();
            set({ isInitialized: true });
            return false;
          }
          setApiConfig({ token });
          set({ token, isInitialized: true });
          return true;
        } catch (e) {
          console.warn('Failed to restore session:', e);
          set({ isInitialized: true });
          return false;
        }
      },

      addInstance: (instance) => {
        const user = get().user;
        if (!user) return;
        const existing = user.openClawInstances ?? [];
        const previous = existing.find((candidate) => candidate.id === instance.id);
        const metadata = instance.metadata ?? previous?.metadata;
        const agentAccountId = instance.agentAccountId
          ?? previous?.agentAccountId
          ?? metadata?.agentAccountId;
        const nextInstance: OpenClawInstance = previous
          ? {
            ...previous,
            ...instance,
            metadata,
            agentAccountId,
          }
          : {
            ...instance,
            metadata,
            agentAccountId,
          };
        nextInstance.name = resolveAgentDisplayName(nextInstance, `Agent ${existing.length + 1}`);
        const updated = existing.filter((candidate) => candidate.id !== instance.id);
        updated.push(nextInstance);
        const updatedUser = { ...user, openClawInstances: updated };
        set({ user: updatedUser, activeInstance: nextInstance });
      },

      setActiveInstance: (instanceId) => {
        const user = get().user;
        if (!user) return;
        const instance = user.openClawInstances?.find(i => i.id === instanceId) ?? null;
        set({ activeInstance: instance });
      },

      updateInstance: (instanceId, update) => {
        const user = get().user;
        if (!user) return;
        const instances = (user.openClawInstances ?? []).map(i =>
          i.id === instanceId
            ? {
              ...i,
              ...update,
              metadata: update.metadata ?? i.metadata,
              agentAccountId: update.agentAccountId
                ?? update.metadata?.agentAccountId
                ?? i.agentAccountId
                ?? i.metadata?.agentAccountId,
            }
            : i
        );
        const updatedUser = { ...user, openClawInstances: instances };
        const activeInstance = instances.find(i => i.id === instanceId) ??
          get().activeInstance;
        set({ user: updatedUser, activeInstance });
      },

      removeInstance: (instanceId) => {
        const user = get().user;
        if (!user) return;
        const instances = (user.openClawInstances ?? []).filter(i => i.id !== instanceId);
        const updatedUser = { ...user, openClawInstances: instances };
        const currentActive = get().activeInstance;
        const newActive = currentActive?.id === instanceId
          ? (instances[0] ?? null)
          : currentActive;
        set({ user: updatedUser, activeInstance: newActive });
      },

      updateUser: (updates) => {
        const user = get().user;
        if (!user) return;
        set({ user: normalizeAuthUserInstances({ ...user, ...updates }) });
      },
    }),
    {
      name: 'clawlink-auth-storage',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        hasValidInvitation: state.hasValidInvitation,
        activeInstance: state.activeInstance,
        guestTrialUsed: state.guestTrialUsed,
        // Q-2: 「先逛逛」 survives a restart; App.tsx hands the saved guest token back to the API client.
        isGuest: state.isGuest,
      }),
    }
  )
);

// L8 1a A1: the server says this sign-in was ended on purpose (signed out of all devices, or the account was frozen):
// drop the saved sign-in and the token the API client still holds, so the app goes back to the sign-in screen.
// (An app build from before this release has no such handler: it keeps showing "signed in" and every request fails
// with the server's message until the user signs out and in by hand.)
setSessionRevokedHandler(() => {
  setApiConfig({ token: undefined });
  void useAuthStore.getState().clearAuth();
});

// C-81 #4: 「登录已过期，请重新登录。」 is saved on the phone (MMKV, one flag, no token or account in it) until the next sign-in,
// so a sign-in that ended while the app was in the background still explains itself when the app is opened again.
const SESSION_EXPIRED_NOTICE_KEY = 'session-expired-notice';
registerSessionNoticePersistence({
  read: () => mmkvStorage.getItem(SESSION_EXPIRED_NOTICE_KEY) === '1',
  write: (expired) => {
    if (expired) mmkvStorage.setItem(SESSION_EXPIRED_NOTICE_KEY, '1');
    else mmkvStorage.removeItem(SESSION_EXPIRED_NOTICE_KEY);
  },
});

// Mobile audit M-25: the server no longer accepts the token this device holds (it expired, or the account is gone).
// Same as above, plus one line on the sign-in page saying why the user is back there. Does nothing when the app has
// moved on to another token meanwhile.
export async function endExpiredSession(token: string): Promise<boolean> {
  if (!token || getApiConfig().token !== token) return false;
  setApiConfig({ token: undefined });
  setSessionNotice('expired');
  await useAuthStore.getState().clearAuth();
  return true;
}

// An ordinary 401 while signed in: ask the server once whether the sign-in still works, and sign out only when it
// says no (services/sessionGuard.ts). Before this, the app kept showing "signed in" while every request failed.
const SESSION_GUARD_PROBE_WAIT_MS = 15_000;
const sessionGuard = createSessionGuard({
  isSignedIn: () => useAuthStore.getState().isAuthenticated,
  currentToken: () => getApiConfig().token,
  probe: () => startSessionProbe(SESSION_GUARD_PROBE_WAIT_MS).first,
  expire: (token) => endExpiredSession(token),
});
setUnauthorizedHandler((event) => {
  void sessionGuard.onUnauthorized(event);
});

// D-121: the renewed token replaces the old one where the app keeps it (API client, saved store, SecureStore). Nothing
// else about the sign-in changes. Does nothing when the app has moved on to another token or is not signed in.
export async function replaceSessionToken(oldToken: string, newToken: string): Promise<boolean> {
  const state = useAuthStore.getState();
  if (!oldToken || !newToken || getApiConfig().token !== oldToken || !state.isAuthenticated || state.isGuest) return false;
  setApiConfig({ token: newToken });
  useAuthStore.setState({ token: newToken });
  try {
    await SecureStore.setItemAsync('clawlink_token', newToken);
    await SecureStore.setItemAsync(TOKEN_ENV_STORE_KEY, CURRENT_TOKEN_ENV);
  } catch (e) {
    // The old token stays saved and still works until it runs out; the next renewal saves again.
    console.warn('Failed to save the renewed sign-in to SecureStore:', e);
  }
  return true;
}

// D-121 (owner 11-30): on start and on coming to the foreground, renew the sign-in when less than half of its lifetime is
// left (services/sessionRenewal.ts). A failure keeps the current sign-in.
const sessionRenewal = createSessionRenewal({
  isSignedIn: () => {
    const state = useAuthStore.getState();
    return state.isAuthenticated && !state.isGuest;
  },
  currentToken: () => getApiConfig().token,
  replaceToken: replaceSessionToken,
});
export function renewSessionIfDue(): Promise<SessionRenewOutcome> {
  return sessionRenewal.maybeRenew();
}
