/**
 * M-13: the number on the 需要你 tab in M0 builds. The notification list is read here, where the tab bar is, so the
 * number is right before 需要你 or 通知 has been opened; it and the computer's approvals are read again each time the
 * app comes back to the front. Reading a notice on 通知 or answering an approval on 需要你 reads the same lists
 * again, so the number goes down with them. M-28: requests from other Agents count while undecided, from the read
 * 需要你 and the passport share; it is read again when a newer request notice arrives. M-30: friends' questions count
 * while they wait for my own answer, from the 问遍身边人 list, read again the same ways. M-43, C-44: so do the plans whose
 * turn is mine, the weekly plans to join, the finds, the invitations to be brought along and the calls for people on a
 * plan (useTwinWaiting), each page once, read again the same ways; a notice of one of those that is answered is marked read.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { AGENT_REQUESTS_QUERY_KEY, readAgentRequests } from '../../components/AgentRequestsCard';
import { useAgentRequestsStore } from '../../stores/agentRequestsStore';
import { useAuthStore } from '../../stores/authStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { MOBILE_M0_ENABLED } from '../../services/mobileM0';
import { DESKTOP_STATE_KEY } from '../../services/mattersPending';
import { NEEDS_YOU_QUERY_KEY, needsYouAgentRequestIds } from '../../services/needsYou';
import { readAgain } from '../../services/readAgain';
import { TWIN_ASK_ENABLED } from '../../services/twinAsk';
import { twinAsksWaitingForMe } from '../../services/twinAskView';
import { twinAskListQuery } from '../../screens/four-zone/twinAskListQuery';
import { TWIN_WAITING_ALL_QUERY_KEYS, useMarkTwinNoticesDone, useTwinWaiting } from '../../screens/four-zone/useTwinWaiting';
import { REFERRALS_KEY, useReferralsEntry } from '../../screens/four-zone/referralQueries';
import { INTRODUCTIONS_ENABLED } from '../../services/introductions';
import { isListedReferralNotice, referralPagesWaiting } from '../../services/referralSteps';
import { useNeedsYouNewStore } from '../../stores/needsYouNewStore';
import {
  needsYouCount,
  needsYouCountParts,
  type NeedsYouCountPartsV1,
  opensAgentRequest,
  opensTwinAsk,
  serverNotificationsQuery,
  SERVER_NOTIFICATIONS_QUERY_KEY,
  unreadServerNotifications,
} from '../../services/serverNotifications';

export function useNeedsYouBadge(): number {
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const on = MOBILE_M0_ENABLED && signedIn;
  const queryClient = useQueryClient();
  // 需要你 keeps this up to date from the computer's approvals it lists (MattersHomeScreen).
  const approvals = useNotificationStore((state) => state.approvalCount);
  const setUnreadCount = useNotificationStore((state) => state.setUnreadCount);
  const kept = useAgentRequestsStore((state) => state.keptStranger);
  const notices = useQuery({ ...serverNotificationsQuery, enabled: on });
  const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0, enabled: on });
  const asks = useInfiniteQuery({ ...twinAskListQuery, enabled: on && TWIN_ASK_ENABLED });
  const waiting = useTwinWaiting(on);
  useMarkTwinNoticesDone(on, notices.data, waiting.reads);
  const referrals = useReferralsEntry();

  // The 通知 row on 需要你 shows this count.
  useEffect(() => {
    if (on && notices.data) setUnreadCount(unreadServerNotifications(notices.data));
  }, [on, notices.data, setUnreadCount]);

  useEffect(() => {
    if (!on) return undefined;
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void readAgain(queryClient, [SERVER_NOTIFICATIONS_QUERY_KEY, DESKTOP_STATE_KEY, AGENT_REQUESTS_QUERY_KEY, NEEDS_YOU_QUERY_KEY]);
      if (state === 'active' && TWIN_ASK_ENABLED) void readAgain(queryClient, [twinAskListQuery.queryKey]);
      if (state === 'active') void readAgain(queryClient, TWIN_WAITING_ALL_QUERY_KEYS);
      if (state === 'active' && INTRODUCTIONS_ENABLED) void readAgain(queryClient, [REFERRALS_KEY]);
    });
    return () => front.remove();
  }, [on, queryClient]);

  // A request notice newer than the newest seen is a request the list read before it does not have yet.
  const newestRequestNotice = Math.max(0, ...(notices.data ?? []).filter(opensAgentRequest).map((row) => row.createdAt));
  const seenRequestNotice = useRef(0);
  useEffect(() => {
    if (!on || newestRequestNotice === 0) return;
    if (seenRequestNotice.current !== 0 && newestRequestNotice > seenRequestNotice.current) void readAgain(queryClient, [AGENT_REQUESTS_QUERY_KEY]);
    seenRequestNotice.current = Math.max(seenRequestNotice.current, newestRequestNotice);
  }, [on, newestRequestNotice, queryClient]);

  // The same for a question notice: once the list has the question, reading its notice no longer drops the number.
  const newestAskNotice = Math.max(0, ...(notices.data ?? []).filter((row) => opensTwinAsk(row) !== null).map((row) => row.createdAt));
  const seenAskNotice = useRef(0);
  useEffect(() => {
    if (!on || !TWIN_ASK_ENABLED || newestAskNotice === 0) return;
    if (seenAskNotice.current !== 0 && newestAskNotice > seenAskNotice.current) void readAgain(queryClient, [twinAskListQuery.queryKey]);
    seenAskNotice.current = Math.max(seenAskNotice.current, newestAskNotice);
  }, [on, newestAskNotice, queryClient]);

  // M-43: and for a notice about a plan, a weekly plan, a find or an invitation to be brought along.
  const newestTwinNotice = Math.max(0, ...(notices.data ?? []).filter((row) => row.plan !== undefined && row.plan.kind !== 'twin_ask').map((row) => row.createdAt));
  const seenTwinNotice = useRef(0);
  useEffect(() => {
    if (!on || newestTwinNotice === 0) return;
    if (seenTwinNotice.current !== 0 && newestTwinNotice > seenTwinNotice.current) void readAgain(queryClient, TWIN_WAITING_ALL_QUERY_KEYS);
    seenTwinNotice.current = Math.max(seenTwinNotice.current, newestTwinNotice);
  }, [on, newestTwinNotice, queryClient]);

  // A5: and for a referral notice (one waiting for my approval, a reply, one sent my way).
  const newestReferralNotice = Math.max(0, ...(notices.data ?? []).filter((row) => typeof row.alertKind === 'string' && row.alertKind.startsWith('introduction_')).map((row) => row.createdAt));
  const seenReferralNotice = useRef(0);
  useEffect(() => {
    if (!on || !INTRODUCTIONS_ENABLED || newestReferralNotice === 0) return;
    if (seenReferralNotice.current !== 0 && newestReferralNotice > seenReferralNotice.current) void readAgain(queryClient, [REFERRALS_KEY]);
    seenReferralNotice.current = Math.max(seenReferralNotice.current, newestReferralNotice);
  }, [on, newestReferralNotice, queryClient]);

  // fix7 F-2: the receipt ids of the request cards, so only their notices give way to them (needsYouCountParts).
  const requestsWaiting = requests.data ? needsYouAgentRequestIds(requests.data.requests, requests.data.relationships, kept, Date.now()) : null;
  const asksWaiting = asks.data ? twinAsksWaitingForMe(asks.data.pages.flat(), Date.now()).map((ask) => ask.id) : null;
  // A5: each referral waiting for my approval counts once, from the list; its notice no longer counts as well once it is read.
  // fix7 F-2: only the notice of a referral that is listed; one already handled, still unread, counts as a notice.
  const referralPages = referralPagesWaiting(referrals.list);
  const rows = referralPages === null ? notices.data ?? [] : (notices.data ?? []).filter((row) => !isListedReferralNotice(row, referralPages));
  // C-103 #4 (A5-19 甲): the same count, kind by kind, for the line under 需要你's cards; their sum is the number on the tab.
  const parts = on ? needsYouCountParts(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : null;
  const partsKey = parts ? JSON.stringify(parts) : '';
  const setNewParts = useNeedsYouNewStore((state) => state.setParts);
  // A5-25 (C-105 #8): kept with the account they are for; cleared when the tab bar goes (signing out unmounts it).
  const userId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  useEffect(() => {
    setNewParts(userId, partsKey ? (JSON.parse(partsKey) as NeedsYouCountPartsV1) : null);
  }, [userId, partsKey, setNewParts]);
  useEffect(() => () => setNewParts(null, null), [setNewParts]);
  return on ? needsYouCount(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : 0;
}
