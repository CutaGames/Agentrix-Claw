/**
 * The lists behind what waits for me on the 分身 pages (M-43), each as one read: the finds, the weekly plans, the
 * invitations to be brought along, and the call for people on one plan. The list pages, 需要你 → 待我处理 and the number on
 * the 需要你 tab use the same keys and caches, so a thing that comes to me shows in all of them as soon as one of them reads
 * it, and answering it (which reads these again) takes it off all of them. The plans list is twinHuddleListQuery.ts.
 */
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import type { TwinFindListItemV0 } from '../../../shared/types/twin-find';
import { mobileTwinFindClient } from '../../services/twinFindSession';
import { mobileTwinHuddleFillClient } from '../../services/twinHuddleFillSession';
import { mobileTwinHuddleMoneyClient } from '../../services/twinHuddleMoneySession';
import { mobileTwinHuddleSeriesClient } from '../../services/twinHuddleSeriesSession';
import { TWIN_HUDDLE_FILL_INVITES_QUERY_KEY } from './TwinHuddleFillInviteScreen';

export const twinFindListQuery = infiniteQueryOptions({
  queryKey: ['twin-find', 'list'],
  queryFn: ({ pageParam }) => mobileTwinFindClient().list(pageParam),
  initialPageParam: undefined as string | undefined,
  // The server sends at most one page per call and an empty page once nothing older is left.
  getNextPageParam: (page: TwinFindListItemV0[]) => (page.length > 0 ? page[page.length - 1].createdAt : undefined),
});

export const twinHuddleSeriesListQuery = queryOptions({
  queryKey: ['twin-huddle-series', 'list'],
  queryFn: () => mobileTwinHuddleSeriesClient().list(),
});

export const twinHuddleFillInvitesQuery = queryOptions({
  queryKey: TWIN_HUDDLE_FILL_INVITES_QUERY_KEY,
  queryFn: () => mobileTwinHuddleFillClient().invites(),
  retry: false,
});

/** One plan's call for people. `retry: false`: a plan this person has no part in, or a server with it off, answers 404 and that is all there is to know. */
export function twinHuddleFillViewQuery(huddleId: string) {
  return queryOptions({
    queryKey: ['twin-huddle', 'fill', huddleId],
    queryFn: () => mobileTwinHuddleFillClient().get(huddleId),
    retry: false,
  });
}

/** One plan's bookkeeping sheets; the plan page's money card reads the same key. `retry: false`: a plan with no sheet for this person answers 404. */
export function twinHuddleMoneyViewQuery(huddleId: string) {
  return queryOptions({
    queryKey: ['twin-huddle', 'money', huddleId],
    queryFn: () => mobileTwinHuddleMoneyClient().get(huddleId),
    retry: false,
  });
}
