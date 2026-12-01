/**
 * The 约个时间 list as one read. Its page and 需要你 → 待我处理 (M-18) use the same key and cache, so a plan whose turn
 * comes to me shows in both as soon as either of them reads it.
 */
import { infiniteQueryOptions } from '@tanstack/react-query';
import type { TwinHuddleListItemV0 } from '../../../shared/types/twin-huddle';
import { mobileTwinHuddleClient } from '../../services/twinHuddleSession';

export const twinHuddleListQuery = infiniteQueryOptions({
  queryKey: ['twin-huddle', 'list'],
  queryFn: ({ pageParam }) => mobileTwinHuddleClient().list(pageParam),
  initialPageParam: undefined as string | undefined,
  // The server sends at most one page per call and an empty page once nothing older is left.
  getNextPageParam: (page: TwinHuddleListItemV0[]) => (page.length > 0 ? page[page.length - 1].createdAt : undefined),
});
