/**
 * MyCalendarConnectCard — the calendar row in 我的 → 连接 (O-16 / O-18, 1.5.4): Google Calendar through Connector Beta, the
 * one calendar path (read only, already on in production). Same routes, words and query key as 事项 → 日程
 * (`calendarConnect.ts`, MattersScheduleScreen), so the two pages always agree:
 * - the state (connected / sign-in expired / not connected; a failed read says so and is never "not connected");
 * - 断开 asks first and counts only the server's revoke receipt;
 * - 连接 and 重新授权 open the web schedule page in the browser. The Google sign-in returns to the web page that started it
 *   (`calendarConnect.ts`), so the app cannot finish it itself. The page is read again when the app comes back.
 * Google's sign-in page cannot be reached from mainland China without a way to reach Google; the card says so before the
 * owner leaves, instead of sending them to a page that does not open.
 */
import React from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAgentPassport } from '../../hooks/useAgentPassport';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { calendarWords, disconnectCalendar, readCalendarConnection, type CalendarRead } from '../../services/calendarConnect';
import { getZoneWebUrl } from '../../services/webHandoff';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';

/** Said next to 连接 / 重新授权: the sign-in page is Google's. */
export const CALENDAR_GOOGLE_REACH_WORDS = {
  zh: '授权页在 Google 上：手机要能打开 Google 才能连上（在中国大陆的网络下一般打不开）。授权在浏览器里完成，回到这里会重新读一次。',
  en: 'The sign-in page is Google’s: your phone has to reach Google to connect (usually not possible on mainland China networks). You finish it in the browser; coming back here reads it again.',
} as const;

export function MyCalendarConnectCard() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.token);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const passport = useAgentPassport(agentAccountId || undefined);
  const agentRef = passport.state.kind === 'ready' ? passport.state.data.agentRef : null;
  // The same key as 事项 → 日程, so a change on one page shows on the other.
  const key = ['four-zone', 'calendar', agentRef ?? '', agentAccountId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => readCalendarConnection({ agentId: agentRef ?? '', agentAccountId }),
    enabled: Boolean(token && agentRef && agentAccountId),
    retry: 0,
  });
  useReadAgainOnFocus([key]);
  const passportFailed = passport.state.kind !== 'ready' && passport.state.kind !== 'unknown';
  const read: CalendarRead | { kind: 'loading' } = !token
    ? { kind: 'unavailable', reason: 'authentication_required' }
    : !agentAccountId || passportFailed
      ? passport.state.kind === 'error'
        ? { kind: 'error', retryable: true }
        : { kind: 'unavailable', reason: 'agent_required' }
      : query.data ?? (query.isError ? { kind: 'error', retryable: true } : { kind: 'loading' });
  const words = calendarWords(read);
  const webUrl = getZoneWebUrl('matters', 'schedule');
  const ready = read.kind === 'ready' ? read : null;
  const disconnect = useMutation({
    mutationFn: (connectionId: string) => disconnectCalendar({ agentId: agentRef ?? '', agentAccountId }, connectionId),
    onSuccess: (outcome) => {
      if (outcome.kind !== 'done') Alert.alert(t({ en: 'Not done', zh: '没有完成' }), t({ en: 'The calendar was not disconnected. Try again.', zh: '日历没有断开，请重试。' }));
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  const confirmDisconnect = (connectionId: string) =>
    Alert.alert(
      t({ en: 'Disconnect the calendar?', zh: '断开日历？' }),
      t({ en: 'Your twin will answer friends without looking at your calendar until you connect it again.', zh: '断开后，分身回答朋友约时间时不再对照你的日历，直到你再连上。' }),
      [
        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
        { text: t({ en: 'Disconnect', zh: '断开' }), style: 'destructive', onPress: () => disconnect.mutate(connectionId) },
      ],
    );
  return (
    <View style={styles.card} testID="my-calendar-connect">
      <Text style={styles.cardTitle}>{t({ en: 'Google Calendar', zh: 'Google 日历' })}</Text>
      <Text style={styles.muted}>{t({ en: 'Read only: your twin checks it before it answers friends about a time.', zh: '只读：朋友约时间时，分身先对照你的日历。' })}</Text>
      {read.kind === 'loading' ? <ActivityIndicator /> : null}
      <Text style={ready?.state === 'connected' ? styles.ok : words.problem ? styles.problem : styles.detail} testID="my-calendar-connect-state">
        {t(words.headline)}
      </Text>
      <View style={styles.actions}>
        {words.webAction && webUrl ? (
          <TouchableOpacity style={styles.primary} onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} accessibilityRole="link" testID="my-calendar-connect-web">
            <Text style={styles.primaryText}>{t(words.webAction)}</Text>
          </TouchableOpacity>
        ) : null}
        {words.canRetry ? (
          <TouchableOpacity style={styles.button} onPress={() => void query.refetch()} accessibilityRole="button" testID="my-calendar-connect-retry">
            <Text style={styles.buttonText}>{t({ en: 'Try again', zh: '重试' })}</Text>
          </TouchableOpacity>
        ) : null}
        {words.canDisconnect && ready?.connectionId ? (
          <TouchableOpacity
            style={styles.danger}
            disabled={disconnect.isPending}
            onPress={() => confirmDisconnect(ready.connectionId as string)}
            accessibilityRole="button"
            testID="my-calendar-connect-disconnect"
          >
            <Text style={styles.dangerText}>{t({ en: 'Disconnect', zh: '断开' })}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {words.webAction ? (
        <Text style={styles.muted} testID="my-calendar-connect-google">
          {t(CALENDAR_GOOGLE_REACH_WORDS)}
        </Text>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    cardTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    ok: { color: c.accent, fontSize: 15, fontWeight: '700' },
    problem: { color: c.danger, fontSize: 14, lineHeight: 20 },
    detail: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    primary: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    danger: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.danger, alignItems: 'center', justifyContent: 'center' },
    dangerText: { color: c.danger, fontSize: 14, fontWeight: '800' },
  });
