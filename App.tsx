// First, before any library captures XMLHttpRequest / WebSocket (preview staging switch, I-046).
import './src/config/stagingGuardBoot';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { View, ActivityIndicator, Text, AppState, AppStateStatus, Platform, Alert, Image } from 'react-native';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { endExpiredSession, renewSessionIfDue, useAuthStore } from './src/stores/authStore';
import { useSoulBirthStore } from './src/stores/soulBirthStore';
import { getApiConfig, setApiConfig, loadTokenFromStorage, apiFetch } from './src/services/api';
import { guestTokenUsable } from './src/services/guestSession';
import { buildPushRegistrationBody } from './src/services/pushRegistration';
import {
  onPushRetry,
  pushRegisterFailureReason,
  pushTokenFailureReason,
  recordPushFailed,
  recordPushRegistered,
} from './src/services/pushRegistrationStatus';
import { getCurrentLanguage } from './src/stores/i18nStore';
import { authUserFromMe } from './src/services/auth';
import { SESSION_PROBE_STARTUP_WAIT_MS, startSessionProbe, startupSessionAction } from './src/services/sessionGuard';
import { setSessionNotice } from './src/services/sessionNotice';
import { getMyInstances } from './src/services/openclaw.service';
import { resolveAgentDisplayName } from './src/utils/agentDisplayName';
import { colors } from './src/theme/colors';
import { useThemeMode } from './src/theme/useTheme';
import { useSettingsStore } from './src/stores/settingsStore';
import { NOTIFICATIONS_DENIED_TEXT } from './src/services/notificationPrompt';
import { useNotificationStore } from './src/stores/notificationStore';
import { AppErrorBoundary } from './src/components/AppErrorBoundary';
import { migrateFromAsyncStorage } from './src/stores/mmkvStorage';
import { applyVoiceUiE2EBootstrap, isVoiceUiE2EEnabled } from './src/testing/e2e';
import { applyPetSoulE2EBootstrap, isPetSoulE2EEnabled } from './src/testing/petSoulE2E';
import { keepSeededSessionSignedIn } from './src/testing/maestroE2ESession';
import { resolveMobileWakeWordConfig } from './src/config/wakeWord';
import { hasLocalWakeWordModel, thresholdFromSensitivity } from './src/services/localWakeWord.service';
import {
  applyAndroidBackgroundWakeWord,
  isAndroidBackgroundWakeWordAvailable,
} from './src/services/androidBackgroundWakeWord.service';
import { initLlamaBridge } from './src/services/llamaRnBridge';
import { initCrashReport, setUser as setCrashUser } from './src/services/crashReport';
import { bootPetModeBus } from './src/services/petMode';
import { bootPetModeAdapters } from './src/services/petModeAdapters';
import { bootFormVariantWatcher } from './src/services/formVariant.service';
import { initIap, setUser as setIapUser } from './src/services/iap.service';
import {
  initAnalytics,
  trackEvent,
  setUser as setAnalyticsUser,
} from './src/services/analytics.service';
import { OtaModelDownloadService } from './src/services/otaModelDownload.service';
import { WatchDataLayerService } from './src/services/wearables/watchDataLayerBridge.service';
import { AxpToastHost } from './src/components/AxpToastHost';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StagingBadge } from './src/components/StagingBadge';
import { SessionNoticeBanner } from './src/components/SessionNoticeBanner';
import { onReconnect } from './src/services/connectivity';
import { conversationMirror, forgetPreviousAccount, watchAccountChanges } from './src/services/accountSwitch';
import { clearConversation, setPendingPrefill } from './src/services/conversationStore';
import { forgetServerModels } from './src/services/serverModelList';
import { useMobileAgentSelectionStore } from './src/stores/mobileAgentSelectionStore';
import { navigationRef as sharedNavigationRef } from './src/navigation/navigationRef';
import { NAV_F4_PROBE, navF4TouchLogProps } from './src/navigation/navF4Probe';
import { getStateFromPath as defaultGetStateFromPath } from '@react-navigation/native';
import { attachLinkingListener } from './src/services/intents/intentBridge';
import { installDefaultIntentHandlers } from './src/services/intents/defaultIntentHandlers';
import { flushPendingMobilePush, handleMobilePushResponse, setupMobilePushChannels } from './src/services/mobilePush';
import { describeLinkState } from './src/navigation/four-zone/fourZoneLinking';
import { resolveFourZoneLinkState } from './src/navigation/four-zone/fourZoneLegacyLinks';
import { ownWalletMobileEnabledV1, WALLET_VERIFIED_PATH_V1 } from './src/services/ownWallet';
import { MOBILE_M0_ENABLED } from './src/services/mobileM0';
import { syncAppearanceNow } from './src/services/appearanceSyncRuntime';
import { bootSystemAppearance } from './src/theme/systemAppearance';
import { installLocalizedAlertDefault } from './src/utils/localizedAlertDefault';

// Register llama.rn bridge for on-device LLM inference
initLlamaBridge();

// Sprint P-6 (2026-05-22): boot the pet form-state bus so the
// GlobalFloatingBall and any future pet surfaces can subscribe to a
// single source of truth for "what is the pet doing right now". Mirror
// of the desktop bus, mobile-tailored (no Pro Mode, no Computer Use).
bootPetModeBus();

// Initialize Sentry crash reporting (no-op if SENTRY_DSN unset)
initCrashReport();

// Initialize mobile analytics (no-op if user has not opted in)
initAnalytics();
trackEvent('mobile_launch', { platform: Platform.OS });
installLocalizedAlertDefault(Alert, getCurrentLanguage);

// Singleton ref so the system-assistant intent handlers + the P-9 companion
// layer (ball / sheets / capsules) can navigate the React Navigation root
// without prop drilling AND without useNavigation() (which throws at the
// CompanionLayer sibling position). Defined in its own module so any file
// can import it. Assigned to <NavigationContainer ref={navigationRef}>.
const navigationRef = sharedNavigationRef;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5 * 60 * 1000, retry: 2 },
  },
});

// M-26: once the server answers again after being unreachable, refresh what is on screen.
onReconnect(() => {
  void queryClient.refetchQueries({ type: 'active' });
});

// m154 fix 8: React Native has no window focus, so coming back to the app never counted as focus and pages on screen
// (需要你 among them) kept what they read before. Back in the foreground, stale queries on screen read again; with no
// push on most phones this is how new things show up.
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (state) => handleFocus(state === 'active'));
  return () => sub.remove();
});

// C-105 #8: signing out or in as someone else forgets every cached answer, so the next account never sees the last one's.
watchAccountChanges(useAuthStore, () =>
  forgetPreviousAccount({
    queryClient,
    notifications: useNotificationStore,
    agentSelection: useMobileAgentSelectionStore,
    conversation: conversationMirror({ clearConversation, setPendingPrefill }),
    modelList: { clear: () => forgetServerModels() },
  }),
);

const isMaestroE2E = process.env.EXPO_PUBLIC_MAESTRO_E2E === '1';
// O-27 (1.5.4): the four-zone IA (伙伴 / 事项 / 分身 / 我的) is the only navigator, in every build. The global pet layer
// (floating ball, proactive bubble, voice greetings, health nudges) stays off, as it always was under four-zone (5.1 / 5.5).
// M1-e: "跟随系统" needs the OS scheme before the first screen renders.
bootSystemAppearance();

/**
 * Maestro E2E auto-login seed (native, device-side).
 *
 * The Maestro UI-test APK (built with EXPO_PUBLIC_MAESTRO_E2E=1) is a fresh
 * install with NO persisted session, so it boots to the Login screen. Every
 * `.maestro` flow that exercises an authenticated surface (tabs / drawer /
 * sheets) then fails its non-optional assertVisible because the tab bar isn't
 * present. We seed a synthetic authenticated session so the full RootNavigator
 * renders and flows can drive the real screens.
 *
 * STRICTLY gated on the compile-time EXPO_PUBLIC_MAESTRO_E2E flag — production
 * APKs are built WITHOUT it, so this is dead code there (never auto-logs-in a
 * real user). Unlike applyVoiceUiE2EBootstrap (web/Playwright, window-based),
 * this is native-safe: it seeds the zustand stores directly, no `window`.
 */
let __maestroSeeded = false;
function seedMaestroE2ESession(): void {
  if (__maestroSeeded) return;
  __maestroSeeded = true;
  try {
    const instance = {
      id: 'e2e-instance-1',
      name: 'QA Agent',
      instanceUrl: 'https://agentrix.top/e2e',
      status: 'active' as const,
      deployType: 'cloud' as const,
      agentAccountId: 'e2e-agent-account-1',
      metadata: { agentAccountId: 'e2e-agent-account-1' },
    };
    useAuthStore.setState({
      user: {
        id: 'e2e-user-1',
        agentrixId: 'maestro-e2e',
        nickname: 'Maestro E2E',
        roles: ['tester'],
        provider: 'email',
        activeInstanceId: instance.id,
        openClawInstances: [instance],
      } as any,
      token: 'e2e-token',
      isAuthenticated: true,
      isLoading: false,
      isInitialized: true,
      hasCompletedOnboarding: true,
      hasValidInvitation: true,
      activeInstance: instance as any,
    } as any);
    setApiConfig({ token: 'e2e-token' });
    // The server refuses the made-up token, and since M-25 a refused sign-in is ended (back to the sign-in page within
    // two seconds, build 559). Keep this one (src/testing/maestroE2ESession.ts; no-op without the compile-time flag).
    keepSeededSessionSignedIn();
    // The SoulBirthHost overlay is mounted UNCONDITIONALLY over the Main
    // (tabs) branch and self-gates on the SEPARATE `soulBirthStore`. A freshly
    // seeded authenticated user has terminated=false → SoulBirthHost computes
    // active=true, step='birth' and renders the BirthStep as a full-screen
    // absoluteFill overlay that COVERS the tab bar — so Maestro never finds
    // `tab-world/...` and every authenticated flow fails. Mark Soul_Birth as
    // terminated (and bind it to the seeded user id so SoulBirthHost's
    // bindUser('e2e-user-1') sees the SAME user → no-op → keeps terminated)
    // so the overlay returns null and the real tabs render.
    useSoulBirthStore.setState({
      boundUserId: 'e2e-user-1',
      terminated: true,
      replaying: false,
      suspended: false,
      completed: { birth: true, first_words: true, connect_desktop: true, settle_aeon: true },
    } as any);
  } catch (e) {
    console.warn('[maestro-e2e] seed session failed:', e);
  }
}

function SplashScreen() {
  // P-9 wave 12 (T23.1): brand the splash with the active pet sprite
  // instead of the placeholder "AX" tile. Pure require — no network.
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  const { PetSpriteImage, PET_SPRITES_BUNDLED } = require('./src/components/PetSpriteImage') as typeof import('./src/components/PetSpriteImage');
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgPrimary, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 96, height: 96, borderRadius: 24, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center', marginBottom: 16, borderColor: colors.accent, borderWidth: 2 }}>
        {/* O-30: builds without the pet sheets (M0 four-zone) show the logo the login screen uses. */}
        {PET_SPRITES_BUNDLED ? (
          <PetSpriteImage sprite="idle" size={72} testID="splash-pet-sprite" />
        ) : (
          <Image source={require('./Agentrix Logo/agentrix_logo_square_transparent.png')} style={{ width: 72, height: 72 }} resizeMode="contain" testID="splash-logo" />
        )}
      </View>
      <ActivityIndicator size="large" color={colors.accent} />
      <Text style={{ color: colors.textMuted, marginTop: 16, fontSize: 14 }}>Agentrix</Text>
    </View>
  );
}

/**
 * Sprint P-8 v0.4.6 (2026-05-22) — kept here as a no-op shim. The
 * earlier root-level mount of `<GlobalFloatingBall />` as a
 * NavigationContainer sibling crashed cold launch with "Couldn't get
 * the navigation state" because `useNavigation()` requires an
 * enclosing navigator screen. The ball is now mounted directly inside
 * `HomeScreen` (and any other screen that wants it) where the
 * navigation context resolves correctly.
 */
function AuthenticatedFloatingBall() {
  return null;
}

/**
 * F-9 (three-end-1121 C-15): the system said no. The app switch goes back off, so the next start does not ask again,
 * and the 需要你 card stays away; once the system allows notifications, the settings row turns them on.
 */
function afterPushPermissionDenied(): void {
  const settings = useSettingsStore.getState();
  settings.toggleNotifications(false);
  settings.dismissNotificationPrompt();
  const say = (text: { en: string; zh: string }) => (getCurrentLanguage() === 'en' ? text.en : text.zh);
  Alert.alert(say(NOTIFICATIONS_DENIED_TEXT.title), say(NOTIFICATIONS_DENIED_TEXT.body), [
    { text: say(NOTIFICATIONS_DENIED_TEXT.ok), style: 'cancel' },
    { text: say(NOTIFICATIONS_DENIED_TEXT.openSettings), onPress: () => void Linking.openSettings().catch(() => undefined) },
  ]);
}

async function registerForPushNotifications(): Promise<string | null> {
  try {
    // M0 push types: Android channels must exist before the permission prompt
    // (Android 13+) so pushes land in the per-type channel, not the default.
    if (Platform.OS === 'android') {
      await setupMobilePushChannels(Notifications as any);
    }
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus === 'denied') afterPushPermissionDenied();
    if (finalStatus !== 'granted') {
      recordPushFailed('permission_denied');
      return null;
    }
    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: '96a641e0-ce03-45ff-9de7-2cd89c488236',
    });
    return tokenData.data;
  } catch (e) {
    // m154 fix 8: keep only a reason code (an Android build without Firebase config lands here), never the error text.
    recordPushFailed(pushTokenFailureReason(e));
    console.warn('Push token registration failed');
    return null;
  }
}

function AppNavigator() {
  const isInitialized = useAuthStore((s) => s.isInitialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const signedInUserId = useAuthStore((s) => (s.isAuthenticated ? s.user?.id ?? null : null));
  const token = useAuthStore((s) => s.token);
  const activeInstance = useAuthStore((s) => s.activeInstance);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const wakeWordSettings = useSettingsStore((s) => s.wakeWordConfig);
  const { setAuth, setInitialized, clearAuth } = useAuthStore.getState();
  const notifSubRef = useRef<Notifications.Subscription | null>(null);
  // m154 fix 8: 设置 → 通知 「重试」 runs the push registration again.
  const [pushAttempt, setPushAttempt] = useState(0);
  useEffect(() => onPushRetry(() => setPushAttempt((n) => n + 1)), []);
  const isVoiceUiE2E = isVoiceUiE2EEnabled();
  const isPetSoulE2E = isPetSoulE2EEnabled();
  const skipStartupIntegrations = isVoiceUiE2E || isPetSoulE2E || isMaestroE2E;
  const wakeWordConfig = useMemo(() => resolveMobileWakeWordConfig(wakeWordSettings), [wakeWordSettings]);
  const hasLocalModel = hasLocalWakeWordModel(wakeWordConfig.localModel);
  const backgroundWakeWordEnabled = Platform.OS === 'android'
    && isAndroidBackgroundWakeWordAvailable()
    && isAuthenticated
    && wakeWordConfig.enabled;
  const backgroundWakeWordConfigRef = useRef({
    enabled: false,
    displayName: '',
    threshold: 0.81,
    activeInstanceId: null as string | null,
    activeInstanceName: null as string | null,
    model: null as typeof wakeWordConfig.localModel,
  });

  const reconcileStartupLocalPackages = () => {
    const migrationResult = OtaModelDownloadService.runStartupPackageMigration();
    if (
      migrationResult.invalidatedModelIds.length === 0
      && migrationResult.removedArtifacts.length === 0
    ) {
      return;
    }

    const settingsState = useSettingsStore.getState();
    const activeLocalModelWasInvalidated = migrationResult.invalidatedModelIds.includes(settingsState.localAiModelId)
      || migrationResult.invalidatedModelIds.includes(settingsState.selectedModelId);

    if (activeLocalModelWasInvalidated) {
      useSettingsStore.setState({
        localAiEnabled: false,
        localAiStatus: 'not_downloaded',
        localAiProgress: 0,
      });
    } else {
      const currentLocalModelDownloaded = OtaModelDownloadService.isModelDownloaded(settingsState.localAiModelId);
      const artifactStatuses = OtaModelDownloadService.getArtifactStatuses(settingsState.localAiModelId);
      const downloadedBytes = artifactStatuses.reduce((sum, item) => sum + (item.downloaded ? item.sizeBytes : 0), 0);
      const totalBytes = artifactStatuses.reduce((sum, item) => sum + item.sizeBytes, 0);
      const packagePercent = totalBytes > 0 ? Math.round((downloadedBytes / totalBytes) * 100) : 0;

      useSettingsStore.setState({
        localAiEnabled: currentLocalModelDownloaded,
        localAiProgress: currentLocalModelDownloaded ? packagePercent : 0,
      });
    }

    console.warn(
      'Invalidated stale on-device model artifacts during startup migration:',
      JSON.stringify(migrationResult),
    );
  };

  useEffect(() => {
    backgroundWakeWordConfigRef.current = {
      enabled: backgroundWakeWordEnabled,
      displayName: wakeWordConfig.displayName,
      threshold: thresholdFromSensitivity(wakeWordConfig.sensitivity),
      activeInstanceId: activeInstance?.id ?? null,
      activeInstanceName: activeInstance?.name ?? null,
      model: wakeWordConfig.localModel,
    };
  }, [activeInstance?.id, activeInstance?.name, backgroundWakeWordEnabled, wakeWordConfig.displayName, wakeWordConfig.localModel, wakeWordConfig.sensitivity]);

  // Background wake-word (Android): the service is started while the app is in front and only listens once
  // the app is in the back; a microphone foreground service cannot be created from the background
  // (backgroundWakeWordPlan.ts, Claw build 536).
  useEffect(() => {
    if (!isAndroidBackgroundWakeWordAvailable()) {
      return;
    }

    void applyAndroidBackgroundWakeWord(backgroundWakeWordConfigRef.current, AppState.currentState === 'active').catch((error) => {
      console.warn('Failed to apply Android background wake-word state:', error);
    });
  }, [backgroundWakeWordEnabled, activeInstance?.id, activeInstance?.name, wakeWordConfig.displayName, wakeWordConfig.localModel, wakeWordConfig.sensitivity]);

  useEffect(() => {
    if (!isAndroidBackgroundWakeWordAvailable()) {
      return;
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && state !== 'background' && state !== 'inactive') {
        return;
      }
      void applyAndroidBackgroundWakeWord(backgroundWakeWordConfigRef.current, state === 'active').catch((error) => {
        console.warn('Failed to apply Android background wake-word state:', error);
      });
    });

    return () => sub.remove();
  }, []);

  // ── System assistant intents (Siri / Google Assistant / 小爱 / 小艺 / 鸿蒙) ──
  // Boots the cross-vendor intent dispatcher exactly once. It listens for
  // `agentrix://intent/<name>?...` deep links and routes them through the
  // handler set wired in `defaultIntentHandlers.ts`. Without this, V4 PRD
  // §8 intents (create-pet / switch-skin / market-search / pet-mood) reach
  // the JS bundle but no handler answers, so Siri/Assistant get a silent
  // "I couldn't do that".
  useEffect(() => {
    const detachHandlers = installDefaultIntentHandlers(() => navigationRef.current as any);
    const detachLinking = attachLinkingListener();
    return () => {
      try { detachLinking(); } catch { /* ignore */ }
      try { detachHandlers(); } catch { /* ignore */ }
    };
  }, []);

  useEffect(() => {
    if (isPetSoulE2E && applyPetSoulE2EBootstrap()) {
      setInitialized(true);
      return;
    }

    if (isVoiceUiE2E && applyVoiceUiE2EBootstrap()) {
      setInitialized(true);
      return;
    }

    if (isMaestroE2E) {
      // Seed a synthetic authenticated session so the Maestro UI-test build
      // boots into the full authenticated app (tabs/drawer present) instead of
      // the Login screen. Gated on the compile-time flag — no-op in prod.
      seedMaestroE2ESession();
      setInitialized(true);
      return;
    }

    const restoreSession = async () => {
      try {
        // Migrate AsyncStorage data to MMKV (one-time, on first launch after update)
        await migrateFromAsyncStorage();
        reconcileStartupLocalPackages();

        // Load token from SecureStore (key: 'clawlink_token')
        const token = await loadTokenFromStorage();
        if (!token) {
          // No stored token �?check if Zustand persist says user is authenticated
          // (edge case: SecureStore was cleared but AsyncStorage persist wasn't)
          const cachedStore = useAuthStore.getState();
          // Q-2: a guest's token is kept only in the saved store, never in SecureStore (setGuest).
          if (cachedStore.isGuest) {
            if (guestTokenUsable(cachedStore.token)) {
              setApiConfig({ token: cachedStore.token });
            } else {
              useAuthStore.setState({ isGuest: false, token: null });
            }
            setInitialized(true);
            return;
          }
          if (!cachedStore.isAuthenticated) {
            setInitialized(true);
            return;
          }
          // isAuthenticated persisted but token gone �?force re-login
          // C-81 #4: say why the sign-in page is showing instead of opening on it with no word.
          setSessionNotice('expired');
          await clearAuth();
          setInitialized(true);
          return;
        }
        setApiConfig({ token });
        const cachedState = useAuthStore.getState();
        const hasSavedUser = !!cachedState.user;
        if (cachedState.user && !cachedState.isAuthenticated) {
          cachedState.setAuth(cachedState.user, token);
        } else if (!cachedState.user) {
          useAuthStore.setState({ token, isAuthenticated: true });
        }
        // M-25: only the server refusing the token signs this device out. No network, a timeout or a server error keep
        // the saved sign-in. Signing out also deletes the wallet shard and the recovery code kept on the phone, and the
        // old code did that whenever this one request failed.
        const useFreshUser = async (me: any) => {
          try {
            await setAuth(authUserFromMe(me), token);

            // Restore OpenClaw instances (session restore path – mirrors handleLoginResult)
            try {
              const instances = await getMyInstances();
              if (instances && instances.length > 0) {
                const storeInstances = instances.map((inst: any, index: number) => ({
                  ...inst,
                  id: inst.id,
                  name: resolveAgentDisplayName(inst, `Agent ${index + 1}`),
                  instanceUrl: inst.instanceUrl || '',
                  status: (inst.status || 'active') as 'active' | 'disconnected' | 'error',
                  deployType: (inst.deployType || 'cloud') as 'cloud' | 'local' | 'server' | 'existing',
                  version: inst.version,
                  lastSyncAt: inst.lastSyncAt,
                  metadata: inst.metadata,
                  agentAccountId: inst.agentAccountId ?? inst.metadata?.agentAccountId,
                }));
                const currentState = useAuthStore.getState();
                currentState.updateUser({ openClawInstances: storeInstances });
                if (!currentState.activeInstance && storeInstances.length > 0) {
                  useAuthStore.setState({ activeInstance: storeInstances[0] ?? null });
                }
              }
            } catch (instanceErr) {
              console.warn('Failed to restore instances during session restore:', instanceErr);
            }

          } catch (e) {
            console.warn('Session restore: could not apply the profile:', e);
          }
        };
        const probe = startSessionProbe(SESSION_PROBE_STARTUP_WAIT_MS);
        const answer = await probe.first;
        const action = startupSessionAction(answer, hasSavedUser);
        if (answer.kind === 'signed-in') {
          await useFreshUser(answer.me);
          // D-121: the server just accepted the sign-in; renew it if less than half of its lifetime is left.
          void renewSessionIfDue();
        } else if (action === 'sign-out') {
          await endExpiredSession(token);
          useNotificationStore.getState().setPushToken(null);
        } else {
          setSessionNotice('offline');
          if (action === 'sign-in-page') {
            // A token but no saved profile to show: wait on the sign-in page. The token stays for the next start.
            useAuthStore.setState({ isAuthenticated: false });
          }
          console.warn('Session check got no answer; keeping the saved sign-in:', answer.kind === 'unknown' ? answer.reason : answer.kind);
          if (answer.kind === 'unknown' && answer.reason === 'timeout') {
            // The answer may still come: use it then, unless the app has moved on to another sign-in.
            void probe.settled.then(async (late) => {
              if (getApiConfig().token !== token) return;
              if (late.kind === 'signed-in') await useFreshUser(late.me);
              else if (late.kind === 'signed-out') await endExpiredSession(token);
            });
          }
        }
      } catch (e) {
        console.warn('Session restore failed:', e);
      } finally {
        setInitialized(true);
      }
    };
    restoreSession();

    // O-05 (1.5.3): no OTA check on launch or on coming back to the foreground. app.json says checkAutomatically NEVER
    // and appUpdate.service.ts refuses until a CI OTA job compares the release-film switches first.
    const handleAppStateChange = (state: AppStateStatus) => {
      // D-121: back in the foreground; renew the sign-in if less than half of its lifetime is left (never signs out).
      if (state === 'active') void renewSessionIfDue();
    };
    const appStateSub = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      appStateSub.remove();
    };
  }, [clearAuth, isVoiceUiE2E, setAuth, setInitialized, skipStartupIntegrations]);

  useEffect(() => {
    if (skipStartupIntegrations || Platform.OS !== 'android') {
      return;
    }

    const syncCurrentAuth = () => {
      const currentState = useAuthStore.getState();
      if (!currentState.token) {
        return;
      }
      void WatchDataLayerService.syncAuthState({
        accessToken: currentState.token,
        userId: currentState.user?.id ?? null,
        expiresAt: null,
      }).catch((error) => {
        console.warn('Failed to sync watch auth state:', error);
      });
    };

    void WatchDataLayerService.startListening()
      .then(syncCurrentAuth)
      .catch((error) => {
        console.warn('Failed to start Wear Data Layer listener:', error);
      });

    const unsubscribeAuthRequest = WatchDataLayerService.onMessage('/agentrix/auth/request', syncCurrentAuth);
    return () => {
      unsubscribeAuthRequest();
      void WatchDataLayerService.stopListening().catch(() => {});
    };
  }, [isAuthenticated, skipStartupIntegrations, token]);

  // Sprint P-6 Phase 6.4 (2026-05-22): once authenticated, wire the
  // backend pet-presence socket and wearable wrist-trigger emitter
  // into the unified petMode bus. The adapters return a disposer the
  // effect uses to clean up on logout / unmount.
  useEffect(() => {
    if (skipStartupIntegrations || !isAuthenticated || !token) return;

    let dispose: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      // Reuse the same per-install device id used by MobilePetProactiveBanner
      // so the backend keeps a single device row instead of two.
      let deviceId = 'mobile-anon';
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        const cached = await AsyncStorage.getItem('agentrix.deviceId');
        if (cached) deviceId = cached;
      } catch {
        /* ignore — defaults to mobile-anon */
      }
      if (cancelled) return;
      dispose = bootPetModeAdapters({ token, deviceId });
      // P-9 wave 9 — Form_Variant watcher (15min poll + AppState foreground).
      // O-27: the voice greetings and health nudges were off under the four-zone IA (5.1 / 5.5) and are gone.
      const disposeVariant = bootFormVariantWatcher();
      const composed = dispose;
      dispose = () => {
        try { composed?.(); } catch { /* noop */ }
        try { disposeVariant(); } catch { /* noop */ }
      };
    })();

    return () => {
      cancelled = true;
      if (dispose) {
        try { dispose(); } catch { /* noop */ }
        dispose = null;
      }
    };
  }, [isAuthenticated, skipStartupIntegrations, token]);

  // Bind the current user to Sentry so subsequent crash reports are
  // scoped to them. We only send the opaque user id, never email or
  // wallet — see crashReport.ts beforeSend sanitization.
  // F-11 (FR-30 ②): follows who is signed in, not only whether someone is, so signing in as another account without
  // signing out first rebinds crash reports, analytics and purchases to the new one.
  useEffect(() => {
    if (skipStartupIntegrations) return;
    const userId = signedInUserId;
    setCrashUser(userId);
    setAnalyticsUser(userId);
    if (userId) {
      trackEvent('mobile_login');
    }
    // Also rebind RevenueCat so subsequent purchases attach to this account.
    void initIap(userId).then(() => setIapUser(userId));
  }, [signedInUserId, skipStartupIntegrations]);

  useEffect(() => {
    if (skipStartupIntegrations) {
      return;
    }

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: notificationsEnabled,
        shouldShowBanner: notificationsEnabled,
        shouldShowList: notificationsEnabled,
        shouldPlaySound: notificationsEnabled,
        shouldSetBadge: notificationsEnabled,
      }),
    });
  }, [skipStartupIntegrations, notificationsEnabled]);

  useEffect(() => {
    if (skipStartupIntegrations) {
      return;
    }

    notifSubRef.current?.remove();
    notifSubRef.current = null;

    if (!notificationsEnabled) {
      return;
    }

    notifSubRef.current = Notifications.addNotificationReceivedListener((notification) => {
      const { addNotification } = useNotificationStore.getState();
      const data = (notification.request.content.data as Record<string, any>) ?? {};
      addNotification({
        type: (notification.request.content.data?.type ?? 'system') as any,
        title: notification.request.content.title ?? 'Notification',
        body: notification.request.content.body ?? '',
        data,
      });
      // Multi-Agent v2.1 P2 #15 — fan out wearable haptic + watch
      // complication when a sub-task completion push arrives. Lazy import
      // to keep startup cost zero when feature unused. Best-effort.
      void (async () => {
        try {
          const { handleSubTaskAck } = await import(
            './src/services/wearables/multiAgentWearableAck.service'
          );
          await handleSubTaskAck({
            title: notification.request.content.title ?? undefined,
            body: notification.request.content.body ?? undefined,
            data,
          });
        } catch {
          /* ignore — wearable ack is non-critical */
        }
      })();
    });

    return () => {
      notifSubRef.current?.remove();
      notifSubRef.current = null;
    };
  }, [skipStartupIntegrations, notificationsEnabled]);

  // M0 push types: a tapped notification opens its destination from the
  // payload's type + ref only (never a URL from the push). Taps that arrive
  // before sign-in / navigation is ready are queued and flushed below.
  useEffect(() => {
    if (skipStartupIntegrations) {
      return;
    }
    const navigator = navigationRef as any;
    const onResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      handleMobilePushResponse({
        notificationId: response.notification.request.identifier,
        data: response.notification.request.content.data,
        navigator,
        canNavigate: useAuthStore.getState().isAuthenticated,
        // F-11 (FR-30 ③): a tap while signed out is not kept for whoever signs in next.
        nobodySignedIn: useAuthStore.getState().isInitialized && !useAuthStore.getState().isAuthenticated,
        fourZone: true,
      });
    };
    const sub = Notifications.addNotificationResponseReceivedListener(onResponse);
    void Notifications.getLastNotificationResponseAsync().then(onResponse).catch(() => undefined);
    return () => {
      sub.remove();
    };
  }, [skipStartupIntegrations]);

  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      flushPendingMobilePush(navigationRef as any, true);
    }
  }, [isInitialized, isAuthenticated]);

  // 外观偏好 (REQ-backend-014): after sign-in, pull the choice made on another
  // surface or upload a local one made while signed out.
  useEffect(() => {
    if (isInitialized && isAuthenticated && token) void syncAppearanceNow();
  }, [isInitialized, isAuthenticated, token]);

  useEffect(() => {
    if (skipStartupIntegrations || !isInitialized || !isAuthenticated || !token || !notificationsEnabled) {
      useNotificationStore.getState().setPushToken(null);
      return;
    }

    let cancelled = false;
    void registerForPushNotifications().then(async (pushToken) => {
      if (!cancelled) {
        useNotificationStore.getState().setPushToken(pushToken);
        // Register push token with backend so server can send push notifications
        if (pushToken) {
          try {
            // `locale` is the interface language (zh | en): the server writes each push to this phone in it.
            // It is sent at sign-in / app start, so a language changed later reaches the server at the next start.
            await apiFetch('/notifications/register', {
              method: 'POST',
              body: JSON.stringify(
                buildPushRegistrationBody({
                  token: pushToken,
                  platform: Platform.OS,
                  language: getCurrentLanguage(),
                }),
              ),
            });
            recordPushRegistered();
          } catch (e) {
            recordPushFailed(pushRegisterFailureReason(e));
            console.warn('Failed to register push token with backend');
          }
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isInitialized, skipStartupIntegrations, notificationsEnabled, token, pushAttempt]);

  if (!isInitialized) return <SplashScreen />;

  if (isPetSoulE2E) {
    const { PetSoulE2EApp } = require('./src/testing/PetSoulE2EApp');
    return <PetSoulE2EApp />;
  }

  if (isVoiceUiE2E) {
    const { VoiceUiE2EApp } = require('./src/testing/VoiceUiE2EApp');
    return <VoiceUiE2EApp />;
  }

  const { RootNavigator } = require('./src/navigation/RootNavigator');
  return <RootNavigator />;
}

// Deep link config
//
// O-27 (1.5.4): only the four-zone IA. A zone link opens its zone; an old link goes through
// `resolveFourZoneLinkState` (fourZoneLegacyLinks.ts): its four-zone page, a hidden legacy route still registered
// under Main (the config below), or the "link no longer works" notice.
const linking = {
  // Production: Linking.createURL('/') resolves to "agentrix://" (scheme from app.json).
  // Development (Expo Go): resolves to "exp://...". Both are included so QR pairing
  // works on both dev and production builds.
  prefixes: [Linking.createURL('/'), 'agentrix://', 'clawlink://', 'https://clawlink.app', 'https://agentrix.top'],
  // Maestro E2E build only: log that a link reached the app (not the link itself).
  ...(isMaestroE2E
    ? { filter: () => { console.log('[maestro-e2e] link received'); return true; } }
    : {}),
  getStateFromPath: (path: string, options: any) => {
    // M1-c: a zone link first. M1-i: an old link opens its four-zone
    // equivalent, a hidden legacy route (D7), or the "link no longer
    // works" notice; never nothing, and never an exception.
    const state = resolveFourZoneLinkState(path, (legacyPath) => defaultGetStateFromPath(legacyPath, options));
    if (isMaestroE2E) console.log('[maestro-e2e] link resolved to', describeLinkState(state as any));
    return state as any;
  },
  config: {
    screens: {
      Auth: {
        screens: {
          Login: 'login',
          AuthCallback: 'auth/callback',
        },
      },
      // O-27: the old root routes InvitationGate and Onboarding (and the agent-first Agent / Actions / Creation tabs)
      // are not registered; their links open the "link no longer works" notice (FOUR_ZONE_RETIRED_LEGACY_PATHS).
      Main: {
        screens: {
          // AI World Creation Platform (v6) — World tab deep links. The World
          // stack previously had NO linking entries, so its v6 surfaces
          // (map / land / market / creator / experience / task) were only
          // reachable by in-app navigation — unreachable to deep links, Siri/
          // Assistant intents, share links, and Maestro E2E. Add canonical
          // `agentrix://world/*` paths. Screens all handle missing/synthetic
          // ids gracefully (empty state / 10s enter-timeout fallback / "not
          // found"), so a bad id never crashes.
          World: {
            screens: {
              WorldMap: 'world/map',
              LandPlots: 'world/plots',
              WorldCreationMarketplace: 'world/market',
              PlotCreator: 'world/create/:substrateTier/:plotId',
              PlotExperience: 'world/plot/:plotId',
              CreationTaskStatus: 'world/task/:taskId',
              // World Creation & Feed — new unified surfaces. Deep-linkable for
              // Siri/Assistant intents, share links, and Maestro E2E. All screens
              // degrade gracefully on synthetic/missing ids (empty state / 10s
              // enter-timeout fallback / not-found), so a bad id never crashes.
              CreationFeed: 'world/feed',
              UnifiedWorldMap: 'world/explore',
              MyWorld: 'world/mine',
              CreationCreator: 'world/new',
              CreationExperience: 'world/experience/:creationId',
              CreationDetail: 'world/creation/:creationId',
              WorldRoot: 'world',
            },
          },
          Summon: {
            screens: {
              SummonRoot: 'summon',
              VoiceChat: 'summon/voice',
            },
          },
          Plaza: {
            screens: {
              PlazaRoot: 'plaza',
              Skills: 'plaza/skills',
              SkillDetail: 'plaza/skills/:skillId',
              Checkout: 'plaza/checkout/:skillId',
              SkillInstall: 'plaza/skills/install/:skillId',
              Tasks: 'plaza/tasks',
              TaskDetail: 'plaza/tasks/:taskId',
              PostTask: 'plaza/tasks/post',
              Pets: 'plaza/pets',
              PetsSkins: 'plaza/pets/skins',
              SkinAuctionDetail: 'plaza/pets/skins/:auctionId',
              PetAuctionDetail: 'plaza/pets/auction/:auctionId',
              ShareCard: 'plaza/share-card',
              CreateLink: 'plaza/share-card/create',
              ToyCustom: 'plaza/toy/custom',
            },
          },
          // O-22: the old `me/...` paths open the one 我的 stack (`My`, home MyHome underneath); the hidden `Me` tab that
          // mounted a second copy is gone. In M0 builds the old 我的 menu and the pages only it opened are not
          // registered (mobileM0.ts MOBILE_M0_MERGED_ME_SCREENS): their links go where FOUR_ZONE_MERGED_LEGACY_LINKS says.
          My: {
            initialRouteName: 'MyHome',
            screens: {
              ...(MOBILE_M0_ENABLED
                ? {}
                : {
                    Profile: 'me',
                    Account: 'me/account',
                    ReferralDashboard: 'me/promote',
                    WalletSetup: 'me/wallet/setup',
                    WalletBackup: 'me/wallet/backup',
                    NotificationCenter: 'me/notifications',
                    MySkills: 'me/skills',
                    MyOrders: 'me/orders',
                    SocialListener: 'me/advanced/social-listener',
                    Scan: 'me/scan',
                  }),
              Settings: 'me/settings',
              ApiKeys: 'me/advanced/api-keys',
              LocalAiModel: 'me/advanced/local-ai',
              WalletConnect: 'me/wallet/connect',
              WearableHub: 'me/devices/wearable',
              Subscribe: 'me/subscribe',
              AxpCenter: 'me/axp',
              AxpRewardShop: 'me/axp/shop',
              ShareCard: 'me/share-card',
              // P-9 Q1 — re-homed pet screens (former PetStack drawer).
              PetWardrobe: 'me/pet/wardrobe',
              SoulPicker: 'me/pet/soul',
              PetBreed: 'me/pet/breed',
              PetPlayground: 'me/pet/playground',
              PetSkinMarketplace: 'me/pet/skins',
              MemoryManagement: 'me/pet/memory',
              // L8-6 S11b: the wallet origin's address check comes back as agentrix://wallet-verified?state=…&account=…&chainId=…
              // (same Me / My stack as the other deep-link screens); only with the phone switch on, so a build without it
              // keeps today's link table.
              ...(ownWalletMobileEnabledV1() ? { AgentOwnWallet: WALLET_VERIFIED_PATH_V1 } : {}),
            },
          },
          // ── Legacy tabs (hidden, but keep deep link compat) ──
          // These are intentionally minimal: the resolver rewrites old
          // paths to new paths, so legacy `config.screens.Agent.*` style
          // links are no longer needed. They remain accessible via
          // legacy `navigate('Agent', { screen: ... })` call sites.
        },
      },
      Inbox: 'inbox',
      Scan: 'scan',
    },
  },
};

export default function App() {
  // Subscribe the root to theme mode so toggling Light/Dark re-renders the whole tree,
  // letting every (themedStyles-wrapped) screen repaint live — no reload.
  const themeMode = useThemeMode();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <BottomSheetModalProvider>
              <NavigationContainer
                ref={navigationRef as any}
                linking={linking as any}
                onReady={() => flushPendingMobilePush(navigationRef as any, useAuthStore.getState().isAuthenticated)}
                // Maestro E2E build only: where each tap or link landed (route names, no params).
                onStateChange={isMaestroE2E ? (state) => console.log('[maestro-e2e] route', describeLinkState(state as any)) : undefined}
              >
                <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
                {/* fix8 F-4: a Metro run with EXPO_PUBLIC_NAV_F4_TOUCH_LOG=1 logs every touch that reaches JS; otherwise unchanged. */}
                {NAV_F4_PROBE.touchLog ? (
                  <View style={{ flex: 1 }} {...navF4TouchLogProps()}>
                    <AppNavigator />
                  </View>
                ) : (
                  <AppNavigator />
                )}
                {/* Global AXP toast — surfaces +N AXP when earns happen anywhere. */}
                <AxpToastHost />

                {/* O-27: no pet proactive bubble and no global companion ball (CompanionLayer); both were off under
                    the four-zone IA (5.1 / 5.5), which is now the only IA. */}
              </NavigationContainer>
            </BottomSheetModalProvider>
          </QueryClientProvider>
          {/* Preview build connected to staging only (I-046): renders nothing otherwise. */}
          <StagingBadge />
          {/* One line when the app opened offline and runs on the last sign-in (M-25), or while the server cannot be
              reached (M-26): renders nothing otherwise. */}
          <SessionNoticeBanner />
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
