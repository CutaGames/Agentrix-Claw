/**
 * M-28: requests from other Agents whose sender the owner chose to leave a stranger, on this phone. v0 requests have no
 * handled state on the server and leaving a sender a stranger writes nothing there, so without this the card would
 * stay on 需要你 for its whole week.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage } from './mmkvStorage';

// A request leaves 需要你 after 7 days anyway (needsYou.ts); the extra day covers a clock that is a little off.
const KEEP_MS = 8 * 24 * 60 * 60 * 1000;

interface AgentRequestsState {
  /** receiptId → when the owner left its sender a stranger (ms). */
  keptStranger: Record<string, number>;
  keepStranger: (receiptId: string) => void;
}

export const useAgentRequestsStore = create<AgentRequestsState>()(
  persist(
    (set) => ({
      keptStranger: {},
      keepStranger: (receiptId) =>
        set((state) => {
          const now = Date.now();
          const kept: Record<string, number> = {};
          for (const [id, at] of Object.entries(state.keptStranger)) if (now - at < KEEP_MS) kept[id] = at;
          return { keptStranger: { ...kept, [receiptId]: now } };
        }),
    }),
    { name: 'agentrix-agent-requests', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

/**
 * M-28 ①: a request notice asks 需要你 to land on the request card (`at`, 0 = no ask). Not a route param, because 需要你
 * reads only `ref` from its params (introductionLanding.test.ts); 需要你 ends the ask when the owner leaves it.
 */
export const useNeedsYouLanding = create<{ at: number; land: () => void; done: () => void }>()((set) => ({
  at: 0,
  land: () => set({ at: Date.now() }),
  done: () => set({ at: 0 }),
}));
