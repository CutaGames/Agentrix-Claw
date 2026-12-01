/**
 * SessionNoticeBanner — one line under the status bar when the app opened without reaching the server and is
 * running on the last sign-in (mobile audit M-25). It goes away by itself after a few seconds and never takes
 * touches. "Sign-in expired" is shown on the sign-in page instead (LoginScreen), where it stays until the user
 * signs in. The same place says "no connection" while the server cannot be reached (M-26, services/connectivity.ts);
 * that line stays until a request or the probe gets an answer.
 */
import React, { useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../stores/i18nStore';
import { SESSION_NOTICE_TEXT, getSessionNotice, setSessionNotice, subscribeSessionNotice, type SessionNotice } from '../services/sessionNotice';
import { OFFLINE_TEXT, getConnectivity, subscribeConnectivity } from '../services/connectivity';
import { STAGING_SELECTION } from '../config/stagingMode';

const OFFLINE_NOTICE_SHOW_MS = 8000;
/** Where the line starts under the status bar: below the STAGING mark when it shows (StagingBadge, about 18 px from +2). */
const LINE_TOP = STAGING_SELECTION.active ? 24 : 6;

export function useSessionNotice(): SessionNotice | null {
  return useSyncExternalStore(subscribeSessionNotice, getSessionNotice, getSessionNotice);
}

export function SessionNoticeBanner() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const notice = useSessionNotice();
  const connectivity = useSyncExternalStore(subscribeConnectivity, getConnectivity, getConnectivity);
  useEffect(() => {
    if (notice !== 'offline') return undefined;
    const timer = setTimeout(() => {
      if (getSessionNotice() === 'offline') setSessionNotice(null);
    }, OFFLINE_NOTICE_SHOW_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const text =
    notice === 'offline' ? t(SESSION_NOTICE_TEXT.offline) : connectivity === 'offline' ? t(OFFLINE_TEXT) : null;
  if (!text) return null;
  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { top: insets.top + LINE_TOP }]}
      testID={notice === 'offline' ? 'session-notice-banner' : 'offline-banner'}
    >
      <Text style={styles.text} accessibilityRole="alert" accessibilityLiveRegion="polite">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // The corners stay clear: a page keeps its back button and its top-right action there (the first run's 跳过, f08).
  wrap: { position: 'absolute', left: 64, right: 64, alignItems: 'center', zIndex: 9998, elevation: 9998 },
  // Fixed colours on purpose: the line must be readable over any page, in either theme.
  text: {
    backgroundColor: '#1f2937',
    color: '#ffffff',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    overflow: 'hidden',
  },
});
