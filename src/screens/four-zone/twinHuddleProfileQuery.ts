/**
 * My planning settings as one read. 约时间设置 and the two start forms (M-19) use the same key and cache, so turning on
 * 「让分身替我商量」 in either place shows in the other as soon as it is saved.
 */
import { queryOptions } from '@tanstack/react-query';
import { mobileTwinHuddleClient } from '../../services/twinHuddleSession';

export const twinHuddleProfileQuery = queryOptions({
  queryKey: ['twin-huddle', 'profile'],
  queryFn: () => mobileTwinHuddleClient().profile(),
});
