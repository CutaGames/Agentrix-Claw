/**
 * MattersHomeScreen — 事项 zone root (four-zone, the only navigator).
 *
 * 待我处理 (M3-a; product doc 5.3 / 5.4): one list, soonest expiry first
 * (`mattersPending.ts`), built only from backend reads:
 *   - desktop approvals: inline "允许一次" / "拒绝", each two taps (button +
 *     confirm). Buttons follow `mobileApprovalPolicy`, which mirrors what the
 *     backend accepts from the phone; the list shows the backend read-back
 *     after every decision, never an optimistic state.
 *   - open 分身复核 items: opened on Web (content decisions are Web-only, D16).
 *   - an owner with a one-tap twin gets its open visitor questions instead, answered on the phone
 *     (TwinEveryoneReview); the professional queue lists them again, with the owner's own private asks
 *     among them (C-16 N-1).
 *   - contacts Visitors left that are not answered yet, opened on the phone (TwinLeads, M-15).
 *   - plans of 约个时间 whose turn is mine, read as the 约个时间 list reads them and opened on the phone (M-18).
 *   - questions friends asked me that wait for my own answer, read as the 问遍身边人 list reads them and answered on the
 *     phone (M-30).
 *   - weekly plans to join, finds that wait for my answer or my nod, invitations to be brought along, and a plan's call
 *     for people where I can bring someone or say yes to one brought, read as their own pages read them and opened on
 *     the phone, on the part that asks me (M-43; useTwinWaiting).
 *   - D2 payment approval: when a push ref is `spa_…`, that one card on top (SpendApprovalCard; only in builds
 *     with `EXPO_PUBLIC_SPEND_APPROVAL_CARD=1`). There is no pending list route yet (REQ-backend-096.re-mobile 2).
 *   - L9 referral push: when a push ref is `int_…`, a fixed hint and a "View on web" button on top
 *     (`introductionLanding.ts`). No read of its own; the button uses the signed-in user's Agent id only.
 * 电脑上 appears only when a computer is paired (5.5); 目标 / 日程 / 灵感 have
 * no phone screen yet and are not listed (M-08); their links still open the notice.
 */
import React from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useNeedsYouLanding } from '../../stores/agentRequestsStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { fetchDesktopState, respondToDesktopApproval, type MobileDesktopApproval } from '../../services/desktopSync';
import { isMobileApprovalBlockedError, type MobileApprovalDecision } from '../../services/mobileApprovalPolicy';
import {
  buildMattersPending,
  computerApprovalsWaiting,
  DESKTOP_STATE_KEY,
  mattersDueLabel,
  type MattersPendingItem,
} from '../../services/mattersPending';
import { fetchTwinReviewQueue } from '../../services/twinReviewQueue';
import { fetchTwinEveryoneHome } from '../../services/twinEveryone';
import { twinEveryoneTwin } from '../../services/twinEveryoneEdit';
import { TWIN_EVERYONE_QUERY_KEY, TWIN_EVERYONE_ROUTES } from '../../services/twinEveryonePages';
import { twinLeadShortLine } from '../../services/twinLeads';
import { useTwinLeads } from './useTwinLeads';
import { twinHuddleListQuery } from './twinHuddleListQuery';
import { twinAskListQuery } from './twinAskListQuery';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';
import { TWIN_WAITING_QUERY_KEYS, useTwinWaiting } from './useTwinWaiting';
import { TWIN_HUDDLE_ENABLED, TwinHuddleError } from '../../services/twinHuddle';
import { twinHuddleRowWords } from '../../services/twinHuddleView';
import { TWIN_ASK_ENABLED, TwinAskError } from '../../services/twinAsk';
import { twinAskCardTitleWords } from '../../services/twinAskView';
import { isSafeTwinAgentId } from '../../services/twinStatus';
import { getBuyerOrderWebUrl, getSellerOrderWebUrl, getTwinWebUrl, isOrderRef } from '../../services/webHandoff';
import { INTRODUCTION_LANDING_COPY, resolveIntroductionLanding } from '../../services/introductionLanding';
import { INTRODUCTIONS_ENABLED } from '../../services/introductions';
import { REFERRALS_KEY, useReferralsEntry } from './referralQueries';
import { NAV_CATALOG, visibleNavTabs } from '../../navigation/navCatalog';
import { fourZoneTarget, phoneBuiltTabs, resolveFourZoneNavigation, ZONE_UNAVAILABLE_ROUTE } from '../../navigation/four-zone/fourZoneRoutes';
import { TWIN_BACK_TO_NEEDS_YOU } from '../../navigation/four-zone/twinBackTo';
import { listedComputers } from '../../services/desktopDevicesView';
import { SPEND_APPROVAL_CARD_ENABLED, isSpendApprovalRef } from '../../services/spendApproval';
import { SpendApprovalCard } from '../../components/SpendApprovalCard';
import { NeedsYouSection } from '../../components/NeedsYouSection';
import { AGENT_REQUESTS_QUERY_KEY } from '../../components/AgentRequestsCard';
import { NEEDS_YOU_QUERY_KEY, needsYouNoticesRowCount } from '../../services/needsYou';
import { needsYouNewPartsFor, useNeedsYouNewStore } from '../../stores/needsYouNewStore';
import { SignInCard } from '../../components/SignInRequired';
import { NotificationPrompt } from '../../components/NotificationPrompt';
import { MOBILE_M0_ENABLED, MOBILE_M0_NEEDS_YOU_LABEL } from '../../services/mobileM0';
import { GLOBAL_PTT_HOME_SCROLL_INSET as GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { getConnectivity, subscribeConnectivity, withRequestDeadline } from '../../services/connectivity';
import {
  NEEDS_YOU_OFFLINE_LINE,
  NEEDS_YOU_STARTER_COPY,
  needsYouLoadProblems,
  needsYouStarterSteps,
  type NeedsYouStarterStep,
} from '../../services/needsYouStarter';
import { RELATIONSHIP_BOOK_ENABLED } from '../../services/relationshipBook';
import { mobileRelationshipBookClient } from '../../services/relationshipBookSession';
import { CARD_EXCHANGE_ENABLED } from '../../services/cardExchange';
import { relationshipBookQueryKey } from './TwinRelationshipsScreen';
import { SERVER_NOTIFICATIONS_QUERY_KEY } from '../../services/serverNotifications';
import type { TwinPage } from '../../services/twinPage';

type Lang = 'zh' | 'en';

function blockedHint(item: MattersPendingItem, lang: Lang): string | null {
  const caps = item.capabilities;
  if (!caps || item.kind !== 'computer_approval') return null;
  if (item.expired || caps.approveBlockedReason === 'expired') {
    return lang === 'zh' ? '已过期，不能再批准；这里仍可以拒绝。如仍需要，请在电脑上重新发起。' : 'Expired: it can no longer be approved, but you can reject it. Ask again from the computer if still needed.';
  }
  if (caps.approveBlockedReason === 'requires_local_confirmation') {
    return lang === 'zh' ? '较高风险：请在发起它的电脑上批准；这里可以拒绝。' : 'Higher risk: approve it on the computer that asked. You can reject it here.';
  }
  if (caps.approveBlockedReason === 'missing_request_digest') {
    return lang === 'zh' ? '这条审批缺少校验信息，请在电脑上处理。' : 'This approval is missing its check value; handle it on the computer.';
  }
  return null;
}

function priorityLabel(item: MattersPendingItem, lang: Lang): string {
  if (item.kind === 'computer_approval') {
    const risk = item.risk === 'unknown' || !item.risk ? (lang === 'zh' ? '风险未知' : 'unknown risk') : item.risk;
    return lang === 'zh' ? `电脑审批 · ${risk}` : `Computer approval · ${risk}`;
  }
  if (item.kind === 'twin_question') {
    return lang === 'zh' ? '分身答不上来的问题' : 'A question your twin could not answer';
  }
  if (item.kind === 'twin_lead') {
    return lang === 'zh' ? '访客留了联系方式' : 'A visitor left a contact';
  }
  if (item.kind === 'twin_huddle') {
    return lang === 'zh' ? '约个时间' : 'Plan a time';
  }
  if (item.kind === 'twin_ask') {
    return lang === 'zh' ? '朋友的问题等你回答' : "A friend's question for you";
  }
  if (item.kind === 'twin_series') {
    return lang === 'zh' ? '每周固定' : 'Weekly plan';
  }
  if (item.kind === 'twin_find') {
    return lang === 'zh' ? '帮我找人' : 'Find someone';
  }
  if (item.kind === 'twin_fill_invite') {
    return lang === 'zh' ? '有人带你去' : 'A friend would like to bring you';
  }
  if (item.kind === 'twin_fill') {
    return lang === 'zh' ? '约个时间 · 还缺人' : 'Plan a time · short of people';
  }
  if (item.kind === 'twin_money') {
    return lang === 'zh' ? '约个时间 · 记账单' : 'Plan a time · bookkeeping sheet';
  }
  if (item.kind === 'twin_referral') {
    // A5-12: one waiting for my approval, or one sent my way waiting for my answer; the card's title says which.
    return lang === 'zh' ? '转介' : 'Referral';
  }
  const byPriority = {
    critical: { zh: '分身复核 · 紧急', en: 'Twin review · urgent' },
    action: { zh: '分身复核 · 待处理', en: 'Twin review · action' },
    review: { zh: '分身复核', en: 'Twin review' },
    insight: { zh: '分身复核 · 建议', en: 'Twin review · insight' },
  } as const;
  return byPriority[item.priority][lang];
}

export function MattersHomeScreen() {
  const { t, language } = useI18n();
  const lang: Lang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  // A guest (「先逛逛」) holds a token too, but none of these reads work without an account (Q-10, D-6).
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const route = useRoute<any>();
  const orderRef: string | null = isOrderRef(route.params?.ref) ? route.params.ref : null;
  // D2: an `approval_required` push whose ref is a payment approval (`spa_…`) opens that card here.
  const spendRef: string | null = SPEND_APPROVAL_CARD_ENABLED && isSpendApprovalRef(route.params?.ref) ? route.params.ref : null;
  const sellerOrderUrl = orderRef ? getSellerOrderWebUrl(agentAccountId, orderRef) : null;
  const buyerOrderUrl = orderRef ? getBuyerOrderWebUrl(orderRef) : null;
  // L9 referral push (`int_…`): the address uses the signed-in user's own Agent id, never one from the push.
  const introLanding = resolveIntroductionLanding({ routeRef: route.params?.ref, sessionAgentAccountId: agentAccountId });
  const unreadAll = useNotificationStore((state) => state.unreadCount);
  // T-29 (release-1203 gaps #5): the 通知 row counts what the line on top calls 「条通知没读」 / 「条别的通知没读」, so the two agree.
  const noticeUserId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const noticeParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, noticeUserId));
  const unreadNotifications = needsYouNoticesRowCount(MOBILE_M0_ENABLED ? noticeParts : null, unreadAll);
  const setApprovalCount = useNotificationStore((state) => state.setApprovalCount);
  const desktop = useQuery({
    queryKey: DESKTOP_STATE_KEY,
    queryFn: () => withRequestDeadline(fetchDesktopState),
    enabled: signedIn,
    retry: 0,
    staleTime: 15_000,
  });
  // The same read as the twin home: an owner with a one-tap twin is not sent to the professional queue (C-16 N-1).
  const everyone = useQuery({
    queryKey: TWIN_EVERYONE_QUERY_KEY,
    queryFn: () => withRequestDeadline(() => fetchTwinEveryoneHome()),
    enabled: signedIn,
    retry: 0,
    staleTime: 30_000,
  });
  const everyoneTwin = twinEveryoneTwin(everyone.data?.kind === 'ready' ? everyone.data.home : null);
  const reviewKey = ['four-zone', 'twin-review', agentAccountId];
  const review = useQuery({
    queryKey: reviewKey,
    queryFn: () => withRequestDeadline(() => fetchTwinReviewQueue(agentAccountId)),
    enabled: signedIn && isSafeTwinAgentId(agentAccountId) && !everyoneTwin,
    retry: 0,
    staleTime: 30_000,
  });
  const twinLeads = useTwinLeads();
  // M-18: plans whose turn is mine. One cache with the 约个时间 list, read again each time this page shows.
  const huddles = useInfiniteQuery({ ...twinHuddleListQuery, enabled: signedIn && TWIN_HUDDLE_ENABLED });
  // M-30: friends' questions waiting for my answer, the same way, one cache with the 问遍身边人 list.
  const asks = useInfiniteQuery({ ...twinAskListQuery, enabled: signedIn && TWIN_ASK_ENABLED });
  // M-43: weekly plans, finds, invitations to be brought along and calls for people, one cache with their own pages and the tab.
  const twinWaiting = useTwinWaiting(signedIn);
  // A5: customer-first referrals the client agreed to, waiting for my approval; one cache with 转介 and the twin home.
  const referrals = useReferralsEntry();
  const offline = React.useSyncExternalStore(subscribeConnectivity, getConnectivity, getConnectivity) === 'offline';
  // C-83 #5 ④: only to know whether 「加一个朋友」 is still a first step; one cache with the relationship book page.
  const book = useQuery({
    queryKey: relationshipBookQueryKey,
    queryFn: () => mobileRelationshipBookClient().list(),
    enabled: signedIn && RELATIONSHIP_BOOK_ENABLED && CARD_EXCHANGE_ENABLED,
    retry: false,
    staleTime: 15_000,
  });
  // M-13: in M0 builds the 通知 row and the number on this tab come from the notification list and the computer's approvals.
  useReadAgainOnFocus([
    ...(TWIN_HUDDLE_ENABLED ? [twinHuddleListQuery.queryKey] : []),
    ...(TWIN_ASK_ENABLED ? [twinAskListQuery.queryKey] : []),
    ...TWIN_WAITING_QUERY_KEYS,
    ...(MOBILE_M0_ENABLED ? [SERVER_NOTIFICATIONS_QUERY_KEY, DESKTOP_STATE_KEY, AGENT_REQUESTS_QUERY_KEY, NEEDS_YOU_QUERY_KEY] : []),
    // C-79 #2 ①: the questions visitors asked that the twin could not answer change on the server by themselves (an answer given
    // elsewhere, a question the server stopped listing); they were read only on mount and on a pull, so a page left open kept them.
    TWIN_EVERYONE_QUERY_KEY,
    reviewKey,
    ...(INTRODUCTIONS_ENABLED ? [REFERRALS_KEY] : []),
  ]);
  // M-28 ①: a request notice opens this page on its card (each tap a new `at`). The cards above it load one by one and
  // push it down, so follow it until the owner scrolls; leaving the page ends the ask.
  const landing = useNeedsYouLanding((state) => state.at);
  React.useEffect(() => navigation.addListener('blur', () => useNeedsYouLanding.getState().done()), [navigation]);
  const scroll = React.useRef<ScrollView>(null);
  const ownerScrolled = React.useRef(false);
  const needsYouAt = React.useRef(0);
  const requestsAt = React.useRef<number | null>(null);
  const landOnRequests = React.useCallback(() => {
    if (landing === 0 || ownerScrolled.current) return;
    scroll.current?.scrollTo({ y: requestsAt.current === null ? 0 : Math.max(0, needsYouAt.current + requestsAt.current - 12), animated: false });
  }, [landing]);
  React.useEffect(() => {
    ownerScrolled.current = false;
    landOnRequests();
  }, [landOnRequests]);
  const plans = huddles.data ? huddles.data.pages.flat() : [];
  const askList = asks.data ? asks.data.pages.flat() : [];
  const now = Date.now();
  const reviewState = everyoneTwin ? undefined : review.data;
  const approvals = desktop.data?.approvals ?? [];
  const approvalsWaiting = computerApprovalsWaiting(approvals, now);
  // Only this page reads the computer's approvals; the tab bar counts them from the store (useNeedsYouBadge).
  React.useEffect(() => {
    if (MOBILE_M0_ENABLED && desktop.data) setApprovalCount(approvalsWaiting);
  }, [approvalsWaiting, desktop.data, setApprovalCount]);
  const items = buildMattersPending({
    approvals,
    twinReview: reviewState?.kind === 'ready' ? reviewState.data.open : [],
    twinQuestions: everyoneTwin?.pendingQuestions ?? [],
    twinLeads: twinLeads.leads,
    twinHuddles: plans,
    twinAsks: askList,
    twinSeries: twinWaiting.lists.series,
    twinFinds: twinWaiting.lists.finds,
    twinFillInvites: twinWaiting.lists.fillInvites,
    twinFills: twinWaiting.lists.fills,
    twinMoneys: twinWaiting.lists.moneys,
    twinReferrals: referrals.list,
    now,
  });
  const leadById = new Map(twinLeads.leads.map((lead) => [lead.id, lead]));
  const planById = new Map(plans.map((plan) => [plan.id, plan]));
  const askById = new Map(askList.map((ask) => [ask.id, ask]));
  // A server with plans switched off answers 404; that is not a failure to show here.
  const plansFailed = huddles.isError && !(huddles.error instanceof TwinHuddleError && huddles.error.failure === 'not_found');
  const asksFailed = asks.isError && !(asks.error instanceof TwinAskError && asks.error.failure === 'not_found');
  const leadsRead = twinLeads.read.data;
  const leadsFailed =
    twinLeads.agentId !== '' && (twinLeads.read.isError || leadsRead?.kind === 'error' || leadsRead?.kind === 'unsupported_schema');
  const approvalById = new Map<string, MobileDesktopApproval>();
  for (const approval of approvals) {
    const id = String(approval?.approvalId ?? '').trim();
    if (id) approvalById.set(id, approval);
  }
  // A twin that is not set up (or switched off) is not an error; any other failure is said out loud.
  const reviewFailed =
    !everyoneTwin &&
    (review.isError || (reviewState !== undefined && (reviewState.kind === 'error' || reviewState.kind === 'unsupported_schema')));
  // A pre-binding `desktop-<uuid>` row that went offline does not count (desktopDevicesView.ts).
  const hasPairedComputer = listedComputers(desktop.data?.devices).length > 0;
  const tabs = phoneBuiltTabs('matters', visibleNavTabs('matters', { hasPairedComputer }));
  const openTab = (tab: string) => {
    const target = fourZoneTarget('matters', tab);
    if (target === 'unavailable') navigation.navigate(ZONE_UNAVAILABLE_ROUTE, { zone: 'matters', tab });
    else navigation.navigate(target.screen, { tab });
  };

  const decide = useMutation({
    mutationFn: ({ approval, decision }: { approval: MobileDesktopApproval; decision: MobileApprovalDecision }) =>
      respondToDesktopApproval(approval, decision),
    onError: (error: any) => {
      const reason = isMobileApprovalBlockedError(error) ? error.reason : error?.message;
      Alert.alert(t({ en: 'Not recorded', zh: '没有生效' }), reason || t({ en: 'Try again.', zh: '请重试。' }));
    },
    // The list shows the backend read-back, not what we sent.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: DESKTOP_STATE_KEY }),
  });

  const confirmDecision = (item: MattersPendingItem, decision: MobileApprovalDecision) => {
    const approval = approvalById.get(item.id);
    if (!approval) return;
    const approve = decision === 'approved';
    Alert.alert(
      approve ? t({ en: 'Allow once?', zh: '允许一次？' }) : t({ en: 'Reject?', zh: '拒绝？' }),
      item.title,
      [
        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
        {
          text: approve ? t({ en: 'Allow once', zh: '允许一次' }) : t({ en: 'Reject', zh: '拒绝' }),
          style: approve ? 'default' : 'destructive',
          onPress: () => decide.mutate({ approval, decision }),
        },
      ],
    );
  };

  const openReviewOnWeb = () => void Linking.openURL(getTwinWebUrl(agentAccountId || null)).catch(() => undefined);
  // `initial: false`: when the 分身 tab was never opened, its home still ends up under the page. `back` (M-21): back on
  // the page comes here, not to that home or to the 分身 page open last.
  const openTwinQuestion = (reviewRef: string) =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: TWIN_EVERYONE_ROUTES.review, params: { back: TWIN_BACK_TO_NEEDS_YOU, answer: reviewRef }, initial: false } });
  const openTwinLeads = () =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinLeads', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
  const openPlan = (id: string) =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinHuddleDetail', params: { id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
  const openAsk = (id: string) =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinAskDetail', params: { id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
  // M-43: a weekly plan, find, invitation or call for people opens its own page, on the part that asks me when it has one.
  const openPage = (page: TwinPage) =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: page.screen, params: { ...page.params, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
  const loadProblems = needsYouLoadProblems(
    { desktop: desktop.isError, review: reviewFailed, leads: leadsFailed, plans: plansFailed, asks: asksFailed, twin: twinWaiting.failed },
    offline,
  );
  const starterSteps = needsYouStarterSteps({
    twinStatus: everyone.data?.kind === 'ready' ? everyone.data.home.status : null,
    hasComputer: desktop.data ? hasPairedComputer : null,
    bookPeople: book.data ? book.data.length : null,
  });
  // C-85 #3 ④: like the cards under 「待我处理」 (M-21), the pages these steps open go back to 需要你, not to the 分身 or 我的
  // home. 「做一个你的分身」 opens the 分身 tab itself, which has no back, so it carries nothing.
  const openStarterStep = (step: NeedsYouStarterStep) => {
    if (step === 'twin') navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinHome' } });
    else if (step === 'computer')
      navigation.navigate('Main', { screen: 'My', params: { screen: 'MyDevices', params: { tab: 'devices', back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
    else navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinCardExchange', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });
  };
  const loading =
    desktop.isLoading ||
    (everyone.isLoading && everyone.fetchStatus !== 'idle') ||
    (review.isLoading && review.fetchStatus !== 'idle') ||
    (twinLeads.read.isLoading && twinLeads.read.fetchStatus !== 'idle') ||
    (huddles.isLoading && huddles.fetchStatus !== 'idle') ||
    (asks.isLoading && asks.fetchStatus !== 'idle') ||
    twinWaiting.loading;
  // C-85 #3 ④ (iOS): the title sat about 60 pt lower after coming back from another tab. The spinner followed the reads
  // (`isRefetching`), and coming back reads the page again (useReadAgainOnFocus), so the refresh control opened above
  // the title as the page came back. It now shows for a pull only, like 分身 (TwinHomeScreen).
  const [refreshing, setRefreshing] = React.useState(false);
  const refresh = () => {
    if (!signedIn) return;
    setRefreshing(true);
    const reads: Promise<unknown>[] = [desktop.refetch(), everyone.refetch()];
    if (isSafeTwinAgentId(agentAccountId) && !everyoneTwin) reads.push(review.refetch());
    if (isSafeTwinAgentId(twinLeads.agentId)) reads.push(twinLeads.read.refetch());
    if (TWIN_HUDDLE_ENABLED) reads.push(huddles.refetch());
    if (TWIN_ASK_ENABLED) reads.push(asks.refetch());
    twinWaiting.refetch();
    void Promise.allSettled(reads).finally(() => setRefreshing(false));
  };

  return (
    <ScrollView
      ref={scroll}
      onScrollBeginDrag={() => {
        ownerScrolled.current = true;
      }}
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: 20 + GLOBAL_PTT_SCROLL_INSET }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      testID="matters-home-screen"
    >
      <Text style={styles.title} accessibilityRole="header">
        {MOBILE_M0_ENABLED ? t(MOBILE_M0_NEEDS_YOU_LABEL) : t(NAV_CATALOG.matters.label)}
      </Text>
      <NotificationPrompt />
      {MOBILE_M0_ENABLED && signedIn ? (
        <View
          onLayout={(event) => {
            needsYouAt.current = event.nativeEvent.layout.y;
            landOnRequests();
          }}
        >
          <NeedsYouSection
            onRequestsLayout={(y) => {
              requestsAt.current = y;
              landOnRequests();
            }}
          />
        </View>
      ) : null}
      <Text style={styles.section}>{t({ en: 'Needs you', zh: '需要你' })}</Text>
      {spendRef ? <SpendApprovalCard approvalRef={spendRef} testID="matters-spend-approval" /> : null}
      {orderRef ? (
        // T7 `order_update` push. An order the twin took opens 分身 → 收入与回执 on the phone;
        // an order I placed opens 我下的单 in M0 builds (read only) and the web otherwise.
        <View style={styles.orderNotice} testID="matters-order-notice">
          <Text style={styles.orderTitle}>{t({ en: 'An order has an update', zh: '有一笔订单有新进展' })}</Text>
          <Text style={styles.muted}>
            {t({ en: 'Which one is it?', zh: '是哪一种？' })}
          </Text>
          <View style={styles.orderLinks}>
            {sellerOrderUrl ? (
              <TouchableOpacity
                onPress={() => {
                  const target = resolveFourZoneNavigation({ zone: 'twin', tab: 'income', ref: orderRef });
                  navigation.navigate(target.name, target.params);
                }}
                accessibilityRole="button"
                testID="matters-order-open-seller"
              >
                <Text style={styles.link}>{t({ en: 'An order for my twin', zh: '我的分身接的单' })}</Text>
              </TouchableOpacity>
            ) : null}
            {buyerOrderUrl && MOBILE_M0_ENABLED ? (
              <TouchableOpacity
                onPress={() => navigation.navigate('Main', { screen: 'Twin', params: { screen: 'BuyerOrders', params: { ref: orderRef } } })}
                accessibilityRole="button"
                testID="matters-order-open-buyer"
              >
                <Text style={styles.link}>{t({ en: 'An order I placed', zh: '我下的单' })}</Text>
              </TouchableOpacity>
            ) : buyerOrderUrl ? (
              <TouchableOpacity onPress={() => void Linking.openURL(buyerOrderUrl).catch(() => undefined)} accessibilityRole="link" testID="matters-order-open-buyer">
                <Text style={styles.link}>{t({ en: 'An order I placed (web)', zh: '我下的单（网页）' })}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}
      {introLanding ? (
        // L9 referral push. Fixed text only; the phone has no referral page, so it offers the web.
        <View style={styles.orderNotice} testID="matters-intro-notice">
          <Text style={styles.orderTitle}>{t(INTRODUCTION_LANDING_COPY.title)}</Text>
          <Text style={styles.muted}>{t(referrals.shown ? INTRODUCTION_LANDING_COPY.bodyInApp : INTRODUCTION_LANDING_COPY.body)}</Text>
          {referrals.shown ? (
            // A5: the phone has the referral pages now.
            <TouchableOpacity
              onPress={() => navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinReferrals', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } })}
              accessibilityRole="button"
              accessibilityLabel={t(INTRODUCTION_LANDING_COPY.openInApp)}
              testID="matters-intro-open-app"
            >
              <Text style={styles.link}>{t(INTRODUCTION_LANDING_COPY.openInApp)}</Text>
            </TouchableOpacity>
          ) : introLanding.webUrl ? (
            <TouchableOpacity
              onPress={() => void Linking.openURL(introLanding.webUrl as string).catch(() => undefined)}
              accessibilityRole="link"
              accessibilityLabel={t(INTRODUCTION_LANDING_COPY.openWeb)}
              testID="matters-intro-open-web"
            >
              <Text style={styles.link}>{t(INTRODUCTION_LANDING_COPY.openWeb)}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.muted} testID="matters-intro-no-twin">
              {t(INTRODUCTION_LANDING_COPY.noTwin)}
            </Text>
          )}
        </View>
      ) : null}
      <View style={styles.list} testID="matters-pending-list">
        {!signedIn ? (
          <SignInCard
            text={{
              en: 'Sign in, and what your computer and your twin need you to decide shows up here.',
              zh: '登录后，电脑和分身要你确认的事会出现在这里。',
            }}
            testID="matters-guest"
          />
        ) : null}
        {loading ? <ActivityIndicator /> : null}
        {/* C-83 #5 ⑦: offline the failed reads are one line, under the no-network line at the top. */}
        {loadProblems.includes('offline') ? (
          <Text style={styles.muted} testID="matters-pending-offline">
            {t(NEEDS_YOU_OFFLINE_LINE)}
          </Text>
        ) : null}
        {loadProblems.includes('desktop') ? (
          <Text style={styles.muted} testID="matters-pending-desktop-error">
            {t({ en: 'Could not load computer approvals. Pull to retry.', zh: '电脑审批加载失败，下拉重试。' })}
          </Text>
        ) : null}
        {loadProblems.includes('review') ? (
          <Text style={styles.muted} testID="matters-pending-review-error">
            {t({ en: 'Could not load twin review items. Pull to retry.', zh: '分身复核加载失败，下拉重试。' })}
          </Text>
        ) : null}
        {loadProblems.includes('leads') ? (
          <Text style={styles.muted} testID="matters-pending-leads-error">
            {t({ en: 'Could not load the contacts visitors left. Pull to retry.', zh: '访客留的联系方式加载失败，下拉重试。' })}
          </Text>
        ) : null}
        {loadProblems.includes('plans') ? (
          <Text style={styles.muted} testID="matters-pending-plans-error">
            {t({ en: 'Could not load your plans. Pull to retry.', zh: '约个时间加载失败，下拉重试。' })}
          </Text>
        ) : null}
        {loadProblems.includes('asks') ? (
          <Text style={styles.muted} testID="matters-pending-asks-error">
            {t({ en: 'Could not load the questions friends asked you. Pull to retry.', zh: '朋友问你的问题加载失败，下拉重试。' })}
          </Text>
        ) : null}
        {loadProblems.includes('twin') ? (
          <Text style={styles.muted} testID="matters-pending-twin-error">
            {t({
              en: 'Could not load your weekly plans, finds or invitations. Pull to retry.',
              zh: '每周固定、帮我找人或有人带你去的事加载失败，下拉重试。',
            })}
          </Text>
        ) : null}
        {signedIn && !loading && !desktop.isError && items.length === 0 && !spendRef && !introLanding ? (
          <Text style={styles.muted} testID="matters-pending-empty">
            {t({ en: 'Nothing is waiting for you.', zh: '没有要你处理的事。' })}
          </Text>
        ) : null}
        {signedIn && !loading && !offline && items.length === 0 && !spendRef && !introLanding && starterSteps.length > 0 ? (
          // C-83 #5 ④: a new account sees its first steps here; each goes once it is done.
          <View style={styles.card} testID="matters-starter">
            <Text style={styles.orderTitle}>{t(NEEDS_YOU_STARTER_COPY.title)}</Text>
            {starterSteps.map((step) => (
              <TouchableOpacity
                key={step}
                style={styles.starterRow}
                onPress={() => openStarterStep(step)}
                accessibilityRole="button"
                accessibilityLabel={t(NEEDS_YOU_STARTER_COPY[step])}
                testID={`matters-starter-${step}`}
              >
                {/* C-85 #3 ④: the row centres its line; iOS ignores textAlignVertical, so a minHeight on the text left the room below it. */}
                <Text style={[styles.link, styles.starterText]}>{t(NEEDS_YOU_STARTER_COPY[step])}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {items.map((item) => {
          const due = mattersDueLabel(item, now, lang);
          const hint = blockedHint(item, lang);
          const caps = item.capabilities;
          const busy = decide.isPending && decide.variables?.approval?.approvalId === item.id;
          const lead = item.kind === 'twin_lead' ? leadById.get(item.id) : undefined;
          const plan = item.kind === 'twin_huddle' ? planById.get(item.id) : undefined;
          const ask = item.kind === 'twin_ask' ? askById.get(item.id) : undefined;
          // M-43: a weekly plan, find, invitation or call for people says what it is in its own card.
          const card = item.card;
          return (
            <View key={item.key} style={styles.card} testID={`matters-pending-${item.key}`}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardKind}>{priorityLabel(item, lang)}</Text>
                {due ? <Text style={item.expired ? styles.dueExpired : styles.due}>{due}</Text> : null}
              </View>
              <Text style={styles.cardTitle} numberOfLines={3}>
                {card
                  ? t(card.title)
                  : plan
                  ? t(twinHuddleRowWords(plan))
                  : ask
                  ? t(twinAskCardTitleWords(ask))
                  : item.title || (item.kind === 'twin_lead' ? t({ en: '(no message)', zh: '（没写留言）' }) : t({ en: '(no text)', zh: '（无内容）' }))}
              </Text>
              {card
                ? card.lines.map((line, index) => (
                    <Text key={index} style={styles.cardDetail} numberOfLines={3}>
                      {typeof line === 'string' ? line : t(line)}
                    </Text>
                  ))
                : null}
              {item.detail ? (
                <Text style={styles.cardDetail} numberOfLines={3}>
                  {item.detail}
                </Text>
              ) : null}
              {hint ? <Text style={styles.hint}>{hint}</Text> : null}
              {item.kind === 'computer_approval' && caps && (caps.canApprove || caps.canReject) ? (
                <View style={styles.actions}>
                  {caps.canReject ? (
                    <TouchableOpacity
                      style={styles.rejectButton}
                      onPress={() => confirmDecision(item, 'rejected')}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={`${t({ en: 'Reject', zh: '拒绝' })} ${item.title}`}
                      testID={`matters-reject-${item.id}`}
                    >
                      <Text style={styles.rejectText}>{t({ en: 'Reject', zh: '拒绝' })}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {caps.canApprove ? (
                    <TouchableOpacity
                      style={styles.approveButton}
                      onPress={() => confirmDecision(item, 'approved')}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={`${t({ en: 'Allow once', zh: '允许一次' })} ${item.title}`}
                      testID={`matters-approve-${item.id}`}
                    >
                      <Text style={styles.approveText}>{t({ en: 'Allow once', zh: '允许一次' })}</Text>
                    </TouchableOpacity>
                  ) : null}
                  {busy ? <ActivityIndicator /> : null}
                </View>
              ) : null}
              {item.kind === 'twin_review' ? (
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={openReviewOnWeb}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'Review on the web', zh: '到网页上复核' })}
                  testID={`matters-review-web-${item.id}`}
                >
                  <Text style={styles.linkText}>{t({ en: 'Review on the web', zh: '到网页上复核' })}</Text>
                </TouchableOpacity>
              ) : null}
              {item.kind === 'twin_question' ? (
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => openTwinQuestion(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'Answer it', zh: '去补一句' })}
                  testID={`matters-twin-question-${item.id}`}
                >
                  <Text style={styles.linkText}>{t({ en: 'Answer it', zh: '去补一句' })}</Text>
                </TouchableOpacity>
              ) : null}
              {item.kind === 'twin_lead' ? (
                <>
                  {lead ? <Text style={styles.cardDetail}>{t(twinLeadShortLine(lead))}</Text> : null}
                  <TouchableOpacity
                    style={styles.linkButton}
                    onPress={openTwinLeads}
                    accessibilityRole="button"
                    accessibilityLabel={t({ en: 'See it', zh: '去看' })}
                    testID={`matters-twin-lead-${item.id}`}
                  >
                    <Text style={styles.linkText}>{t({ en: 'See it', zh: '去看' })}</Text>
                  </TouchableOpacity>
                </>
              ) : null}
              {item.kind === 'twin_huddle' ? (
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => openPlan(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'See it', zh: '去看' })}
                  testID={`matters-twin-huddle-${item.id}`}
                >
                  <Text style={styles.linkText}>{t({ en: 'See it', zh: '去看' })}</Text>
                </TouchableOpacity>
              ) : null}
              {item.kind === 'twin_ask' ? (
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => openAsk(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'Answer it', zh: '去回答' })}
                  testID={`matters-twin-ask-${item.id}`}
                >
                  <Text style={styles.linkText}>{t({ en: 'Answer it', zh: '去回答' })}</Text>
                </TouchableOpacity>
              ) : null}
              {card ? (
                <TouchableOpacity
                  style={styles.linkButton}
                  onPress={() => openPage(card.page)}
                  accessibilityRole="button"
                  accessibilityLabel={t({ en: 'See it', zh: '去看' })}
                  testID={`matters-${item.kind.replace(/_/g, '-')}-${item.id}`}
                >
                  <Text style={styles.linkText}>{t({ en: 'See it', zh: '去看' })}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
      </View>
      <Row
        styles={styles}
        // Named after the page it opens: every notification, not only approvals (C-14).
        label={t({ en: 'Notifications', zh: '通知' })}
        // A count only when there is something to count; "0" on an empty row read as a result (T7 r1).
        value={unreadNotifications > 0 ? String(unreadNotifications) : undefined}
        onPress={() => navigation.navigate('Inbox')}
        testID="matters-inbox-approvals"
      />
      {tabs
        .filter((tab) => tab.id !== 'pending')
        .map((tab) => (
          <Row
            key={tab.id}
            styles={styles}
            label={t(tab.label)}
            onPress={() => openTab(tab.id)}
            testID={`matters-tab-${tab.id}`}
          />
        ))}
    </ScrollView>
  );
}

function Row({
  styles,
  label,
  value,
  onPress,
  testID,
}: {
  styles: ReturnType<typeof makeStyles>;
  label: string;
  value?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value !== undefined ? `${label} ${value}` : label}
      testID={testID}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowRight}>
        {value !== undefined ? <Text style={styles.rowValue}>{value}</Text> : null}
        <Text style={styles.chevron}>›</Text>
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 10 },
    title: { color: c.textPrimary, fontSize: 26, fontWeight: '800', marginBottom: 6 },
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 8 },
    muted: { color: c.textMuted, fontSize: 13 },
    orderNotice: { backgroundColor: c.bgCard, borderColor: c.accent, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
    orderTitle: { color: c.textPrimary, fontSize: 15, fontWeight: '800' },
    orderLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
    link: { color: c.accent, fontSize: 14, fontWeight: '800', minHeight: 32, textAlignVertical: 'center' },
    list: { gap: 10 },
    starterRow: { minHeight: 40, justifyContent: 'center' },
    starterText: { minHeight: 0 },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    cardKind: { color: c.textSecondary, fontSize: 12, fontWeight: '700', flexShrink: 1 },
    due: { color: c.warning, fontSize: 12, fontWeight: '800' },
    dueExpired: { color: c.textMuted, fontSize: 12, fontWeight: '800' },
    cardTitle: { color: c.textPrimary, fontSize: 15, fontWeight: '700', lineHeight: 21 },
    cardDetail: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    hint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 4 },
    rejectButton: {
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rejectText: { color: c.danger, fontSize: 14, fontWeight: '800' },
    // Token pair: text on the primary fill is onAccent (11.4).
    approveButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    approveText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    linkButton: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '800' },
    row: {
      minHeight: 52,
      backgroundColor: c.bgCard,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rowLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '600', flexShrink: 1 },
    rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowValue: { color: c.textPrimary, fontSize: 15, fontWeight: '800' },
    chevron: { color: c.textMuted, fontSize: 20 },
  });
