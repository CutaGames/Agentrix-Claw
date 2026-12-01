/**
 * Plans, asks and finds change when someone else acts: a friend answers through the link, a friend's twin replies. Their
 * lists and detail pages read again each time they come into view and each time the app comes back to the front while
 * they show, and can be pulled to read again (M-17, C-30). Without it the app-wide five-minute `staleTime` kept showing
 * what the last visit read: 「在收大家的时间」 for minutes after 「时间收齐了，来选吧」 had arrived.
 */
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { readAgain } from '../../services/readAgain';

export function useReadAgainOnFocus(queryKeys: readonly QueryKey[]): { pulling: boolean; onPull: () => void } {
  const queryClient = useQueryClient();
  const [pulling, setPulling] = useState(false);
  // Callers pass a new array on every render; only the keys in it matter.
  const keys = JSON.stringify(queryKeys);
  const again = useCallback(() => readAgain(queryClient, JSON.parse(keys) as QueryKey[]), [keys, queryClient]);
  useFocusEffect(
    useCallback(() => {
      void again();
      const front = AppState.addEventListener('change', (state) => {
        if (state === 'active') void again();
      });
      return () => front.remove();
    }, [again]),
  );
  const onPull = useCallback(() => {
    setPulling(true);
    void again().finally(() => setPulling(false));
  }, [again]);
  return { pulling, onPull };
}
