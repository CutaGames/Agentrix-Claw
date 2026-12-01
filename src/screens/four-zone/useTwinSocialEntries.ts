import { useQueries } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { TWIN_HUDDLE_ENABLED } from '../../services/twinHuddle';
import { TWIN_ASK_ENABLED } from '../../services/twinAsk';
import { TWIN_FIND_ENABLED } from '../../services/twinFind';
import { mobileTwinHuddleClient } from '../../services/twinHuddleSession';
import { mobileTwinAskClient } from '../../services/twinAskSession';
import { mobileTwinFindClient } from '../../services/twinFindSession';
import { twinSocialShownAfter, type TwinSocialKey } from '../../services/twinSocial';

const PROBES: { key: TwinSocialKey; built: boolean; read: () => Promise<unknown> }[] = [
  { key: 'huddle', built: TWIN_HUDDLE_ENABLED, read: () => mobileTwinHuddleClient().list() },
  { key: 'ask', built: TWIN_ASK_ENABLED, read: () => mobileTwinAskClient().list() },
  { key: 'find', built: TWIN_FIND_ENABLED, read: () => mobileTwinFindClient().list() },
];

/** Which of the three friend entries the twin page shows (twinSocial.ts): none until the server has answered for it. */
export function useTwinSocialEntries(): Record<TwinSocialKey, boolean> {
  const userId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const results = useQueries({
    queries: PROBES.map((probe) => ({
      queryKey: ['four-zone', 'twin-social', probe.key, userId],
      queryFn: async () => {
        try {
          await probe.read();
          return true;
        } catch (error) {
          return twinSocialShownAfter(error);
        }
      },
      enabled: probe.built && !!userId,
      retry: 0,
      staleTime: 5 * 60_000,
    })),
  });
  const shown = (index: number) => PROBES[index].built && !!userId && results[index].data === true;
  return { huddle: shown(0), ask: shown(1), find: shown(2) };
}
