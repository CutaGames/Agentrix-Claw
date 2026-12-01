/**
 * The 问遍身边人 list as one read. Its page, 需要你 → 待我处理, the number on the 需要你 tab and the 问遍身边人 row on the twin
 * home use the same key and cache, so a question waiting for my answer shows in all of them as soon as one reads it (M-30).
 */
import { infiniteQueryOptions } from '@tanstack/react-query';
import type { TwinAskListItemV0 } from '../../../shared/types/twin-ask';
import { mobileTwinAskClient } from '../../services/twinAskSession';

export const twinAskListQuery = infiniteQueryOptions({
  queryKey: ['twin-ask', 'list'],
  queryFn: ({ pageParam }) => mobileTwinAskClient().list(pageParam),
  initialPageParam: undefined as string | undefined,
  // The server sends at most one page per call and an empty page once nothing older is left.
  getNextPageParam: (page: TwinAskListItemV0[]) => (page.length > 0 ? page[page.length - 1].createdAt : undefined),
});
