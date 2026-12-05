/**
 * 通知 (M-09): this account's notifications as the server keeps them, newest first. When the server cannot be
 * read, the notifications this phone received are listed instead, under a line that says so. The Inbox and the
 * 我的 stack both put 通知 above it already, so it has no title of its own.
 */
import React, { useCallback, useEffect } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '../../theme/colors';
import { useI18n, type TranslationDescriptor } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import {
  isPushOnlyBody,
  markAllServerNotificationsRead,
  markServerNotificationRead,
  opensAgentRequest,
  opensTwinLeads,
  serverNotificationsQuery,
  SERVER_NOTIFICATIONS_QUERY_KEY,
  unreadServerNotifications,
  type ServerNotificationPage,
} from '../../services/serverNotifications';
import { isMobileV6FeatureEnabled } from '../../services/mobileV6FeatureFlags';
import { TWIN_HUDDLE_ENABLED } from '../../services/twinHuddle';
import { TWIN_HUDDLE_SERIES_ENABLED } from '../../services/twinHuddleSeries';
import { TWIN_HUDDLE_FILL_ENABLED } from '../../services/twinHuddleFill';
import { TWIN_ASK_ENABLED } from '../../services/twinAsk';
import { TWIN_FIND_ENABLED } from '../../services/twinFind';
import { MOBILE_M0_ENABLED } from '../../services/mobileM0';
import { INTRODUCTIONS_ENABLED } from '../../services/introductions';
import { opensReferrals } from '../../services/referralSteps';
import { AGENT_COLLABORATION_ENABLED } from '../../services/agentCollaboration';
import { useNeedsYouLanding } from '../../stores/agentRequestsStore';
import { needsYouNewPartsFor, useNeedsYouNewStore } from '../../stores/needsYouNewStore';
import { notificationsListedOnNeedsYou, notificationsUnreadLine } from '../../services/needsYou';
import { themedStyles } from '../../theme/useTheme';
import { rootNavigationState, twinBackFromNotices } from '../../navigation/four-zone/twinBackTo';
import { navigationRef } from '../../navigation/navigationRef';

// The 分身 stack has each of these pages only in builds with its switch on (FourZoneTabNavigator).
const TWIN_PAGE_BUILT: Readonly<Record<ServerNotificationPage['screen'], boolean>> = {
  TwinHuddleDetail: TWIN_HUDDLE_ENABLED,
  TwinHuddleSeriesDetail: TWIN_HUDDLE_SERIES_ENABLED,
  TwinHuddleFillInvite: TWIN_HUDDLE_FILL_ENABLED,
  TwinAskDetail: TWIN_ASK_ENABLED,
  TwinFindDetail: TWIN_FIND_ENABLED,
  TwinFindIntro: TWIN_FIND_ENABLED,
  TwinReferrals: INTRODUCTIONS_ENABLED,
};

type Translate = (desc: TranslationDescriptor) => string;

// M-28 ⑤: in the app the push's 「打开 Agentrix 查看。」 gives way to what a tap on the row does.
const TAP_HINT = {
  request: { zh: '点一下去看这条请求，给对方定个档。', en: 'Tap to see the request and give the sender a tier.' },
  leads: { zh: '点一下看访客留下的联系方式。', en: 'Tap to see the contact the visitor left.' },
  referrals: { zh: '点一下去看转介。', en: 'Tap to see your referrals.' },
} as const;

/** Where another Agent's request can be decided on this phone: 需要你 (M0) or the passport's requests. */
function requestsOpen(): boolean {
  return isMobileV6FeatureEnabled('mobile.four_zone_ia') && (MOBILE_M0_ENABLED || AGENT_COLLABORATION_ENABLED);
}

interface Row {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: number;
  alertKind?: string;
  topic?: { zh: string; en: string };
  sentence?: { zh: string; en: string };
  opens?: ServerNotificationPage;
}

function typeIconAndColor(type: string): { icon: string; color: string } {
  switch (type) {
    case 'agent_chat': return { icon: '🤖', color: '#00d4ff' };
    case 'skill_install': return { icon: '⚡', color: '#a855f7' };
    case 'payment':
    case 'transaction': return { icon: '💳', color: '#22c55e' };
    case 'referral': return { icon: '🎁', color: '#f59e0b' };
    case 'approval': return { icon: '✅', color: '#38bdf8' };
    case 'security': return { icon: '🔒', color: '#ef4444' };
    default: return { icon: '🔔', color: colors.textMuted };
  }
}

function timeAgo(ts: number, t: Translate): string {
  if (!ts) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return t({ en: 'Just now', zh: '刚刚' });
  if (seconds < 3600) {
    const n = Math.floor(seconds / 60);
    return t({ en: `${n}m ago`, zh: `${n} 分钟前` });
  }
  if (seconds < 86400) {
    const n = Math.floor(seconds / 3600);
    return t({ en: `${n}h ago`, zh: `${n} 小时前` });
  }
  const n = Math.floor(seconds / 86400);
  return t({ en: `${n}d ago`, zh: `${n} 天前` });
}

function NotificationItem({ item, hint, onPress, t }: { item: Row; hint: TranslationDescriptor | null; onPress: (row: Row) => void; t: Translate }) {
  const { icon, color } = typeIconAndColor(item.type);
  // M-18: a plan, ask or find notice reads 「约个时间」 over its one sentence, both in the app's language.
  const title = item.topic ? t(item.topic) : item.title || t({ en: 'Notification', zh: '通知' });
  const body = item.sentence ? t(item.sentence) : isPushOnlyBody(item.body) ? (hint ? t(hint) : '') : item.body;
  const spoken = item.topic && body ? `${title} ${body}` : title;
  return (
    <TouchableOpacity
      style={[styles.item, !item.read && styles.itemUnread]}
      onPress={() => onPress(item)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={item.read ? spoken : t({ en: `Unread: ${spoken}`, zh: `未读：${spoken}` })}
      testID={`notification-row-${item.id}`}
    >
      <View style={[styles.iconContainer, { backgroundColor: color + '22' }]}>
        <Text style={styles.iconEmoji}>{icon}</Text>
      </View>
      <View style={styles.textBlock}>
        <View style={styles.titleRow}>
          <Text style={styles.itemTitle} numberOfLines={1}>{title}</Text>
          {!item.read && <View style={styles.unreadDot} />}
        </View>
        {body ? <Text style={styles.itemBody} numberOfLines={3}>{body}</Text> : null}
        <Text style={styles.itemTime}>{timeAgo(item.createdAt, t)}</Text>
      </View>
    </TouchableOpacity>
  );
}

const Separator = () => <View style={styles.separator} />;

export function NotificationCenterScreen() {
  const { t } = useI18n();
  const navigation = useNavigation<any>();
  const route = useRoute();
  const queryClient = useQueryClient();
  // A guest token is not an account: the server has no list for it.
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const localRows = useNotificationStore((state) => state.notifications);
  const markLocalRead = useNotificationStore((state) => state.markRead);
  const markAllLocalRead = useNotificationStore((state) => state.markAllRead);
  const setUnreadCount = useNotificationStore((state) => state.setUnreadCount);

  const server = useQuery({ ...serverNotificationsQuery, enabled: signedIn });
  const serverRows = signedIn ? server.data : undefined;

  // The tab badge follows the server once its list has been read.
  useEffect(() => {
    if (serverRows) setUnreadCount(unreadServerNotifications(serverRows));
  }, [serverRows, setUnreadCount]);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: SERVER_NOTIFICATIONS_QUERY_KEY }),
    [queryClient],
  );
  const markRead = useMutation({ mutationFn: markServerNotificationRead, onSettled: refresh });
  const markAll = useMutation({
    mutationFn: markAllServerNotificationsRead,
    onSuccess: () => markAllLocalRead(),
    onSettled: refresh,
  });

  const fromServer = serverRows !== undefined;
  const rows: Row[] = serverRows ?? localRows;
  const unread = unreadServerNotifications(rows);
  // fix7 F-2: this page counts every unread notice; 需要你's 通知 row leaves out those of things listed there. Say how many.
  const noticeUserId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const noticeParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, noticeUserId));
  const listedOnNeedsYou = notificationsListedOnNeedsYou(MOBILE_M0_ENABLED && fromServer ? noticeParts : null, unread);
  const loading = signedIn && server.isLoading;
  const serverFailed = signedIn && !fromServer && server.isError;

  const onPressRow = (row: Row) => {
    if (!row.read) {
      if (fromServer) markRead.mutate(row.id);
      else markLocalRead(row.id);
    }
    // M-14: only the four-zone 分身 tab has the page; `initial: false` keeps the 分身 home under it. M-21: `back` brings
    // back on the page to 通知; `pop` closes the 通知 sheet instead of opening a second set of tabs over it.
    const back = twinBackFromNotices(rootNavigationState(navigation, navigationRef), route.name);
    if (opensTwinLeads(row) && isMobileV6FeatureEnabled('mobile.four_zone_ia')) {
      navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinLeads', params: { back }, initial: false } }, { pop: true });
    } else if (row.opens && TWIN_PAGE_BUILT[row.opens.screen] && isMobileV6FeatureEnabled('mobile.four_zone_ia')) {
      // M-18: a plan, ask or find notice opens the page it is about, the same way.
      navigation.navigate(
        'Main',
        { screen: 'Twin', params: { screen: row.opens.screen, params: { ...row.opens.params, back }, initial: false } },
        { pop: true },
      );
    } else if (INTRODUCTIONS_ENABLED && opensReferrals(row) && isMobileV6FeatureEnabled('mobile.four_zone_ia')) {
      // A5: a referral notice (one waiting for my approval, a reply, one sent my way) opens 转介.
      navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinReferrals', params: { back }, initial: false } }, { pop: true });
    } else if (opensAgentRequest(row) && requestsOpen()) {
      // M-28 ①: another Agent's request opens its card, on 需要你 in M0 builds and on the passport's requests otherwise.
      if (MOBILE_M0_ENABLED) {
        useNeedsYouLanding.getState().land();
        navigation.navigate('Main', { screen: 'Matters', params: { screen: 'MattersHome' } }, { pop: true });
      } else {
        navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinPassport', params: { focus: 'requests', back }, initial: false } }, { pop: true });
      }
    }
  };
  const hintFor = (row: Row): TranslationDescriptor | null => {
    if (opensTwinLeads(row) && isMobileV6FeatureEnabled('mobile.four_zone_ia')) return TAP_HINT.leads;
    if (opensAgentRequest(row) && requestsOpen()) return TAP_HINT.request;
    if (INTRODUCTIONS_ENABLED && opensReferrals(row) && isMobileV6FeatureEnabled('mobile.four_zone_ia')) return TAP_HINT.referrals;
    return null;
  };
  const onMarkAll = () => {
    if (fromServer) markAll.mutate();
    else markAllLocalRead();
  };

  const empty = (
    <View style={styles.empty} testID="notification-center-empty">
      <Text style={styles.emptyIcon}>🔕</Text>
      <Text style={styles.emptyTitle}>{t({ en: 'No notifications yet', zh: '还没有通知' })}</Text>
      <Text style={styles.emptyBody}>
        {signedIn
          ? t({ en: 'New ones will show up here.', zh: '有新的会出现在这里。' })
          : t({ en: 'Sign in to see the notifications on your account.', zh: '登录后能看到账号里的通知。' })}
      </Text>
    </View>
  );

  return (
    <View style={styles.container} testID="notification-center">
      {serverFailed ? (
        <View style={styles.notice} testID="notification-center-server-failed">
          <Text style={styles.noticeText}>
            {t({
              en: 'Could not reach the server. Below are the notifications this phone received.',
              zh: '连不上服务器。下面是这台手机收到过的通知。',
            })}
          </Text>
          <TouchableOpacity
            onPress={() => void server.refetch()}
            style={styles.actionBtn}
            accessibilityRole="button"
            testID="notification-center-retry"
          >
            <Text style={styles.actionText}>{t({ en: 'Try again', zh: '重试' })}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {unread > 0 ? (
        <View style={styles.actions}>
          <Text style={styles.unreadText} testID="notification-center-unread">{t(notificationsUnreadLine(unread, listedOnNeedsYou))}</Text>
          <TouchableOpacity
            onPress={onMarkAll}
            disabled={markAll.isPending}
            style={styles.actionBtn}
            accessibilityRole="button"
            testID="notification-center-mark-all"
          >
            <Text style={styles.actionText}>{t({ en: 'Mark all read', zh: '全部标为已读' })}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {loading ? (
        <View style={styles.empty}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <NotificationItem item={item} hint={hintFor(item)} onPress={onPressRow} t={t} />}
          ListEmptyComponent={empty}
          contentContainerStyle={rows.length === 0 ? { flexGrow: 1 } : { paddingBottom: 32 }}
          ItemSeparatorComponent={Separator}
          refreshControl={
            signedIn ? (
              <RefreshControl
                refreshing={server.isRefetching}
                onRefresh={() => void server.refetch()}
                tintColor={colors.accent}
              />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border ?? '#2a3a52',
  },
  noticeText: { flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 4,
  },
  unreadText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  actionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  actionText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  item: {
    flexDirection: 'row',
    padding: 16,
    gap: 14,
    backgroundColor: colors.bgPrimary,
  },
  itemUnread: { backgroundColor: colors.bgCard },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: { fontSize: 20 },
  textBlock: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  itemTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  itemBody: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: 4 },
  itemTime: { color: colors.textMuted + 'aa', fontSize: 11 },
  separator: {
    height: 1,
    backgroundColor: colors.border ?? '#2a3a52',
    marginLeft: 74,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '700' },
  emptyBody: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
}));
