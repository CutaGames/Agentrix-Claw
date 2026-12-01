/**
 * MattersScheduleScreen — 事项 → 日程: is the owner's Google Calendar connected for their Agent (A6, IOS-4; catalog
 * `matters/schedule`, web `/workbench?panel=schedule`). Shows connected / needs reauthorization / not connected, what the Agent
 * last read, and disconnect (asks first). Connecting and reauthorizing open the web schedule panel: its sign-in return page
 * cannot finish inside the app's browser (calendarConnect.ts). The state is read again when the app comes back to the front.
 */
import React from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAgentPassport } from '../../hooks/useAgentPassport';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { calendarWords, disconnectCalendar, readCalendarConnection, type CalendarRead } from '../../services/calendarConnect';
import { getZoneWebUrl } from '../../services/webHandoff';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';

export function MattersScheduleScreen() {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const token = useAuthStore((state) => state.token);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const passport = useAgentPassport(agentAccountId || undefined);
  const agentRef = passport.state.kind === 'ready' ? passport.state.data.agentRef : null;
  const key = ['four-zone', 'calendar', agentRef ?? '', agentAccountId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => readCalendarConnection({ agentId: agentRef ?? '', agentAccountId }),
    enabled: Boolean(token && agentRef && agentAccountId),
    retry: 0,
  });
  const { pulling, onPull } = useReadAgainOnFocus([key]);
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
  const when = (iso: string | null) =>
    iso && Number.isFinite(Date.parse(iso))
      ? new Date(iso).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
  const ready = read.kind === 'ready' ? read : null;
  const window = ready?.window ?? null;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}
      testID="matters-schedule-screen"
    >
      <Text style={styles.title} accessibilityRole="header">{t({ en: 'Calendar', zh: '日程' })}</Text>
      <Text style={styles.muted}>
        {t({
          en: 'When friends ask for a time, your twin answers from your calendar first and asks you about the rest.',
          zh: '朋友约你的时间时，分身先对照你的日历回答，答不了的再问你。',
        })}
      </Text>
      <View style={styles.card} testID="matters-schedule-state">
        {read.kind === 'loading' ? <ActivityIndicator /> : null}
        <Text style={ready?.state === 'connected' ? styles.ok : words.problem ? styles.problem : styles.detail} testID="matters-schedule-headline">
          {t(words.headline)}
        </Text>
        {window ? (
          <Text style={styles.detail} testID="matters-schedule-window">
            {t({
              en: `Read ${window.eventCount} events, ${when(window.windowStart)} to ${when(window.windowEnd)}${window.fetchedAt ? ` · read ${when(window.fetchedAt)}` : ''}`,
              zh: `读到 ${window.eventCount} 个日程，${when(window.windowStart)} 到 ${when(window.windowEnd)}${window.fetchedAt ? ` · ${when(window.fetchedAt)} 读取` : ''}`,
            })}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {words.webAction && webUrl ? (
            <TouchableOpacity style={styles.primary} onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} accessibilityRole="link" testID="matters-schedule-web">
              <Text style={styles.primaryText}>{t(words.webAction)}</Text>
            </TouchableOpacity>
          ) : null}
          {words.canRetry ? (
            <TouchableOpacity style={styles.button} onPress={() => void query.refetch()} accessibilityRole="button" testID="matters-schedule-retry">
              <Text style={styles.buttonText}>{t({ en: 'Try again', zh: '重试' })}</Text>
            </TouchableOpacity>
          ) : null}
          {words.canDisconnect && ready?.connectionId ? (
            <TouchableOpacity
              style={styles.danger}
              disabled={disconnect.isPending}
              onPress={() => confirmDisconnect(ready.connectionId as string)}
              accessibilityRole="button"
              testID="matters-schedule-disconnect"
            >
              <Text style={styles.dangerText}>{t({ en: 'Disconnect', zh: '断开' })}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      {words.webAction ? (
        <Text style={styles.muted}>
          {t({
            en: 'The sign-in with Google finishes on the web (you may need to sign in there). When you come back, this page reads the calendar again.',
            zh: '和 Google 的授权在网页上完成（那边可能要重新登录）。回到这里，这一页会重新读一次日历。',
          })}
        </Text>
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
    ok: { color: c.accent, fontSize: 15, fontWeight: '700' },
    problem: { color: c.danger, fontSize: 14, lineHeight: 20 },
    detail: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    primary: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    danger: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.danger, alignItems: 'center', justifyContent: 'center' },
    dangerText: { color: c.danger, fontSize: 14, fontWeight: '800' },
  });
