/**
 * TwinBookingsScreen — 分身 → 收到的预约 (O-24, 1.5.4; catalog `twin/bookings`). Read only (twinBookings.ts): who booked, when,
 * the state, and for a request still waiting, by when to reply. Confirming, declining and the contact are on the web 预约 page
 * (`/agents/:id/twin/bookings`), one tap away. `route.params.ref` (a `vbk_…` ref from the booking push or a 需要你 card) is
 * marked in the list; one that is not in it (a booking with a deposit) says to look on the web. Read again on coming back.
 */
import React from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAgentPassport } from '../../hooks/useAgentPassport';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { getZoneOwnAgentWebUrl } from '../../services/webHandoff';
import { TWIN_BOOKINGS_WORDS as W, TWIN_BOOKING_STATUS_WORDS, isBookingRef, readTwinBookings, twinBookingReplyBy, type TwinBookingsRead } from '../../services/twinBookings';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';

export function TwinBookingsScreen({ route }: { route?: { params?: { ref?: string } } }) {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const token = useAuthStore((state) => state.token);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const passport = useAgentPassport(agentAccountId || undefined);
  const agentRef = passport.state.kind === 'ready' ? passport.state.data.agentRef : null;
  const linkedRef = isBookingRef(route?.params?.ref) ? (route?.params?.ref as string) : null;
  const key = ['four-zone', 'twin-bookings', agentRef ?? ''];
  const query = useQuery({ queryKey: key, queryFn: () => readTwinBookings(agentRef), enabled: Boolean(token && agentRef), retry: 0 });
  const { pulling, onPull } = useReadAgainOnFocus([key]);
  const passportFailed = passport.state.kind !== 'ready' && passport.state.kind !== 'unknown';
  const read: TwinBookingsRead | { kind: 'loading' } = !token
    ? { kind: 'unavailable', reason: 'authentication_required' }
    : !agentAccountId || passportFailed
      ? passport.state.kind === 'error'
        ? { kind: 'error', retryable: true }
        : { kind: 'unavailable', reason: 'agent_required' }
      : query.data ?? (query.isError ? { kind: 'error', retryable: true } : { kind: 'loading' });
  // The signed-in owner's own Agent, never an id from a push or a link.
  const webUrl = getZoneOwnAgentWebUrl('twin', 'bookings', agentAccountId);
  const when = (iso: string) =>
    Number.isFinite(Date.parse(iso))
      ? new Date(iso).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })
      : '';
  const items = read.kind === 'ready' ? read.items : [];
  const linkedMissing = read.kind === 'ready' && linkedRef !== null && !items.some((item) => item.bookingRef === linkedRef);
  const openWeb = () => {
    if (webUrl) void Linking.openURL(webUrl).catch(() => undefined);
  };
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}
      testID="twin-bookings-screen"
    >
      <Text style={styles.title} accessibilityRole="header">{t(W.title)}</Text>
      <Text style={styles.muted}>{t(W.intro)}</Text>
      {read.kind === 'loading' ? <ActivityIndicator /> : null}
      {read.kind === 'unavailable' ? (
        <Text style={styles.detail} testID={`twin-bookings-unavailable-${read.reason}`}>
          {t(read.reason === 'not_open' ? W.notOpen : read.reason === 'authentication_required' ? W.signIn : W.noAgent)}
        </Text>
      ) : null}
      {read.kind === 'error' ? (
        <View style={styles.card} testID="twin-bookings-error">
          <Text style={styles.problem}>{t(W.failed)}</Text>
          <TouchableOpacity style={styles.button} onPress={() => void query.refetch()} accessibilityRole="button" testID="twin-bookings-retry">
            <Text style={styles.buttonText}>{t({ en: 'Try again', zh: '重试' })}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {linkedMissing ? (
        <Text style={styles.detail} testID="twin-bookings-linked-missing">
          {t(W.linkedMissing)}
        </Text>
      ) : null}
      {read.kind === 'ready' && items.length === 0 ? (
        <Text style={styles.detail} testID="twin-bookings-empty">
          {t(W.empty)}
        </Text>
      ) : null}
      {items.map((item) => {
        const replyBy = twinBookingReplyBy(item, when);
        return (
          <View key={item.bookingRef} style={[styles.card, item.bookingRef === linkedRef ? styles.cardLinked : null]} testID={`twin-booking-${item.bookingRef}`}>
            <Text style={styles.cardTitle}>
              {item.guestName ? item.guestName : t(W.nameDeleted)}
              {item.contactKind ? ` · ${t(item.contactKind === 'email' ? W.leftEmail : W.leftPhone)}` : ''}
            </Text>
            <Text style={styles.detail}>{`${when(item.startIso)} – ${when(item.endIso)}`}</Text>
            <Text style={item.status === 'requested' ? styles.todo : item.status === 'confirmed' ? styles.ok : styles.muted}>{t(TWIN_BOOKING_STATUS_WORDS[item.status])}</Text>
            {replyBy ? <Text style={styles.muted}>{t(replyBy)}</Text> : null}
          </View>
        );
      })}
      {webUrl && read.kind !== 'unavailable' ? (
        <TouchableOpacity style={styles.primary} onPress={openWeb} accessibilityRole="link" testID="twin-bookings-web">
          <Text style={styles.primaryText}>{t(W.openWeb)}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 10, paddingBottom: 20 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 24, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    detail: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    problem: { color: c.danger, fontSize: 14, lineHeight: 20 },
    ok: { color: c.accent, fontSize: 14, fontWeight: '700' },
    todo: { color: c.warning, fontSize: 14, fontWeight: '700' },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
    cardLinked: { borderColor: c.accent, borderWidth: 2 },
    cardTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '800' },
    primary: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
  });
