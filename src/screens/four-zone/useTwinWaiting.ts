/**
 * What waits for me on the 分身 pages, read for the two places that show it (M-43, C-44): 需要你 → 待我处理, which lists
 * each thing as a card, and the number on the 需要你 tab, which counts each once and drops the notices that only told of it.
 * They read the same lists under the same keys (twinWaitingQueries.ts and the plans list), so a thing that comes to me or
 * is answered shows in both at once. The calls for people on a plan have no list: they are read for the few plans the
 * notices that ask something of me name (twinFillCandidates).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useInfiniteQuery, useQueries, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { markServerNotificationRead, serverNotificationsQuery, SERVER_NOTIFICATIONS_QUERY_KEY, type ServerNotification } from '../../services/serverNotifications';
import { TWIN_FIND_ENABLED, TwinFindError } from '../../services/twinFind';
import { TWIN_HUDDLE_ENABLED, TwinHuddleError } from '../../services/twinHuddle';
import { TWIN_HUDDLE_FILL_ENABLED } from '../../services/twinHuddleFill';
import { TWIN_HUDDLE_MONEY_ENABLED } from '../../services/twinHuddleMoney';
import { TWIN_HUDDLE_SERIES_ENABLED } from '../../services/twinHuddleSeries';
import type { TwinPage } from '../../services/twinPage';
import {
  twinFillCandidates,
  twinFillWaitingOf,
  twinMoneyCandidates,
  twinMoneyWaitingOf,
  twinNoticesDone,
  twinPagesWaiting,
  type TwinFillWaiting,
  type TwinMoneyWaiting,
  type TwinWaitingLists,
  type TwinWaitingReads,
} from '../../services/twinWaiting';
import { twinHuddleListQuery } from './twinHuddleListQuery';
import { twinFindListQuery, twinHuddleFillInvitesQuery, twinHuddleFillViewQuery, twinHuddleMoneyViewQuery, twinHuddleSeriesListQuery } from './twinWaitingQueries';

/**
 * The reads this adds to the plans list (twinHuddleListQuery.ts), in the builds that have each: what 待我处理 reads again
 * when it comes into view, and what the tab reads again when the app comes back and when a newer notice arrives. A plan's
 * call for people is read under `['twin-huddle', 'fill', <plan>]`; the invitations are `['twin-huddle', 'fill-invites']`,
 * which that prefix does not reach.
 */
export const TWIN_WAITING_QUERY_KEYS: readonly QueryKey[] = [
  ...(TWIN_HUDDLE_SERIES_ENABLED ? [twinHuddleSeriesListQuery.queryKey] : []),
  ...(TWIN_FIND_ENABLED ? [twinFindListQuery.queryKey] : []),
  ...(TWIN_HUDDLE_FILL_ENABLED ? [twinHuddleFillInvitesQuery.queryKey, ['twin-huddle', 'fill']] : []),
  ...(TWIN_HUDDLE_MONEY_ENABLED ? [['twin-huddle', 'money']] : []),
];

/** The plans list and what 待我处理 reads again with it: every list that tells what waits for me. */
export const TWIN_WAITING_ALL_QUERY_KEYS: readonly QueryKey[] = [...(TWIN_HUDDLE_ENABLED ? [twinHuddleListQuery.queryKey] : []), ...TWIN_WAITING_QUERY_KEYS];

export interface TwinWaiting {
  /** What each list held; a list that was not read yet, or that the build does not have, is left out. */
  lists: TwinWaitingLists;
  /** The pages whose turn is mine, each once: what the number on the tab counts. */
  pages: TwinPage[];
  /** How the lists were read, to tell which notices are about things that are done (twinNoticesDone). */
  reads: TwinWaitingReads;
  /** The notices as the 通知 page reads them. */
  notices: ServerNotification[] | undefined;
  /** A first read of one of the lists is under way. */
  loading: boolean;
  /** One of the weekly plans, finds or invitations could not be read. A server that has one switched off is not a failure. */
  failed: boolean;
  /** Reads them all again. */
  refetch: () => void;
}

/** An error that is a real failure: not a server that does not have the feature (404). */
function failure(error: unknown): boolean {
  if (error === null || error === undefined) return false;
  return !((error instanceof TwinHuddleError || error instanceof TwinFindError) && error.failure === 'not_found');
}

export function useTwinWaiting(enabled: boolean): TwinWaiting {
  const notices = useQuery({ ...serverNotificationsQuery, enabled });
  const plans = useInfiniteQuery({ ...twinHuddleListQuery, enabled: enabled && TWIN_HUDDLE_ENABLED });
  const series = useQuery({ ...twinHuddleSeriesListQuery, enabled: enabled && TWIN_HUDDLE_SERIES_ENABLED });
  const finds = useInfiniteQuery({ ...twinFindListQuery, enabled: enabled && TWIN_FIND_ENABLED });
  const invites = useQuery({ ...twinHuddleFillInvitesQuery, enabled: enabled && TWIN_HUDDLE_FILL_ENABLED });
  const noticeRows = notices.data;
  const candidates = useMemo(() => (TWIN_HUDDLE_FILL_ENABLED && noticeRows ? twinFillCandidates(noticeRows, Date.now()) : []), [noticeRows]);
  const views = useQueries({ queries: candidates.map((huddleId) => ({ ...twinHuddleFillViewQuery(huddleId), enabled })) });

  // D-112 #3: the bookkeeping sheets that wait for my part, found the same way, by the notices that ask me to confirm it.
  const moneyCandidates = useMemo(() => (TWIN_HUDDLE_MONEY_ENABLED && noticeRows ? twinMoneyCandidates(noticeRows, Date.now()) : []), [noticeRows]);
  const moneyViews = useQueries({ queries: moneyCandidates.map((huddleId) => ({ ...twinHuddleMoneyViewQuery(huddleId), enabled })) });
  const planItems = plans.data ? plans.data.pages.flat() : null;
  const findItems = finds.data ? finds.data.pages.flat() : null;
  const fills = views.map((view) => twinFillWaitingOf(view.data, noticeRows)).filter((fill): fill is TwinFillWaiting => fill !== null);
  const moneys = moneyViews.map((view) => twinMoneyWaitingOf(view.data)).filter((money): money is TwinMoneyWaiting => money !== null);
  const lists: TwinWaitingLists = { plans: planItems, series: series.data ?? null, finds: findItems, fillInvites: invites.data ?? null, fills, moneys };
  const reads: TwinWaitingReads = {
    plans: planItems ? { items: planItems, readAt: plans.dataUpdatedAt } : null,
    series: series.data ? { items: series.data, readAt: series.dataUpdatedAt } : null,
    finds: findItems ? { items: findItems, readAt: finds.dataUpdatedAt } : null,
    fillInvites: invites.data ? { items: invites.data, readAt: invites.dataUpdatedAt } : null,
    fillViews: new Map(candidates.map((huddleId, index) => [huddleId, { view: views[index]?.data ?? null, readAt: views[index]?.dataUpdatedAt ?? 0 }])),
    moneyViews: new Map(moneyCandidates.map((huddleId, index) => [huddleId, { view: moneyViews[index]?.data ?? null, readAt: moneyViews[index]?.dataUpdatedAt ?? 0 }])),
  };

  return {
    lists,
    pages: twinPagesWaiting(lists),
    reads,
    notices: noticeRows,
    loading: plans.isLoading || series.isLoading || finds.isLoading || invites.isLoading,
    failed: failure(series.error) || failure(finds.error) || failure(invites.error),
    refetch: () => {
      void notices.refetch();
      if (TWIN_HUDDLE_SERIES_ENABLED) void series.refetch();
      if (TWIN_HUDDLE_FILL_ENABLED) void invites.refetch();
      if (TWIN_FIND_ENABLED) void finds.refetch();
      for (const view of views) void view.refetch();
      for (const view of moneyViews) void view.refetch();
    },
  };
}

/**
 * Marks read, once each, the notices that asked something of me and whose thing is done (twinNoticesDone), so the 通知 page
 * and the number on the tab do not keep an answered question unread (M-43). The phone notes when it first saw each notice,
 * so a list read before that, which cannot know of it yet, never counts. A mark that fails is not tried again until the
 * app is opened anew; the notice stays unread, as it was.
 */
export function useMarkTwinNoticesDone(enabled: boolean, rows: readonly ServerNotification[] | undefined, reads: TwinWaitingReads): void {
  const queryClient = useQueryClient();
  const firstSeen = useRef(new Map<string, number>());
  const tried = useRef(new Set<string>());
  useEffect(() => {
    const now = Date.now();
    for (const row of rows ?? []) if (!firstSeen.current.has(row.id)) firstSeen.current.set(row.id, now);
  }, [rows]);
  const done = enabled ? twinNoticesDone(rows ?? [], reads, (id) => firstSeen.current.get(id) ?? null) : [];
  const doneKey = done.join('\n');
  useEffect(() => {
    const fresh = doneKey === '' ? [] : doneKey.split('\n').filter((id) => !tried.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) tried.current.add(id);
    void Promise.allSettled(fresh.map((id) => markServerNotificationRead(id))).then(() => queryClient.invalidateQueries({ queryKey: SERVER_NOTIFICATIONS_QUERY_KEY }));
  }, [doneKey, queryClient]);
}
