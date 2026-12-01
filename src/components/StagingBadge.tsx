/**
 * StagingBadge — the always-on "STAGING" mark while a preview build is connected to staging
 * (I-046 item 2). Renders nothing in any other state or build. It reads the staging health route
 * through the normal network stack and says when the gate key is missing or refused. While staging
 * cannot be reached it reads again every few seconds, and at once when the app comes back to the
 * front or the server answers again, so 连不上 staging goes away by itself (three-end-1121 C-15 F-8).
 */
import React, { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE } from '../config/env';
import { STAGING_SELECTION } from '../config/stagingMode';
import { useI18n } from '../stores/i18nStore';
import { onReconnect, PROBE_INTERVAL_MS, PROBE_TIMEOUT_MS } from '../services/connectivity';
import { probeStagingGate, stagingBadgePlacement, stagingBadgeText, stagingBadgeTop, type StagingGateProbe } from '../services/stagingSwitch';

export function StagingBadge() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [probe, setProbe] = useState<StagingGateProbe | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!STAGING_SELECTION.active || !STAGING_SELECTION.key) return;
    let alive = true;
    // A read left hanging by a network that went away would keep the badge from ever reading again.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    void probeStagingGate((url) => fetch(url, { signal: controller.signal }), API_BASE).then((result) => {
      clearTimeout(timer);
      if (alive) setProbe(result);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  useEffect(() => {
    if (probe !== 'unreachable') return;
    const again = () => setAttempt((n) => n + 1);
    const timer = setInterval(again, PROBE_INTERVAL_MS);
    const stopReconnect = onReconnect(again);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') again();
    });
    return () => {
      clearInterval(timer);
      stopReconnect();
      appState.remove();
    };
  }, [probe]);
  if (!STAGING_SELECTION.active) return null;
  const text = t(stagingBadgeText(STAGING_SELECTION, probe));
  const place = stagingBadgeTop(Platform.OS, insets.top);
  return (
    <View pointerEvents="none" style={[styles.wrap, stagingBadgePlacement(Platform.OS) === 'end' && styles.wrapEnd, { top: place.top }]} testID="staging-badge">
      <Text style={[styles.text, place.small && styles.textSmall]} accessibilityRole="text" accessibilityLabel={text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 9999, elevation: 9999 },
  wrapEnd: { alignItems: 'flex-end', paddingRight: 12 },
  // Fixed colours on purpose: the mark must look the same in every theme.
  text: {
    backgroundColor: '#b45309',
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  // In the band at the bottom of an iPhone's status bar (stagingBadgeTop): 9 pt type, 14 pt tall.
  textSmall: { fontSize: 9, lineHeight: 12, paddingVertical: 1, paddingHorizontal: 8 },
});
