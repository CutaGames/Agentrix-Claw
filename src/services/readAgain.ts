import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** Marks everything under each key stale and reads the ones on screen again; a read already under way is not started twice. */
export function readAgain(queryClient: QueryClient, queryKeys: readonly QueryKey[]): Promise<void> {
  return Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false }))).then(() => undefined);
}
