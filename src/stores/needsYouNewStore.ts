/**
 * C-103 #4 (A5-19 甲): the parts of the 需要你 tab number, as useNeedsYouBadge (where the tab bar is) last worked them out,
 * for the line under 需要你's decision cards (「另有 N 件新的：…」). Kept in memory only; null until the tab has a number.
 *
 * A5-25 (C-105 #8): kept with the account they were worked out for, and read only for that account, so after signing in
 * as someone else the line never shows the last account's numbers, not even for the moment before the tab works its own.
 */
import { create } from 'zustand';
import type { NeedsYouCountPartsV1 } from '../services/serverNotifications';

interface NeedsYouNewState {
  userId: string | null;
  parts: NeedsYouCountPartsV1 | null;
  setParts: (userId: string | null, parts: NeedsYouCountPartsV1 | null) => void;
}

export const useNeedsYouNewStore = create<NeedsYouNewState>()((set) => ({
  userId: null,
  parts: null,
  setParts: (userId, parts) => set({ userId: parts ? userId : null, parts: userId ? parts : null }),
}));

/** The parts for this account, or null when they were worked out for another one (or none). */
export function needsYouNewPartsFor(state: Pick<NeedsYouNewState, 'userId' | 'parts'>, userId: string | null): NeedsYouCountPartsV1 | null {
  return userId !== null && state.userId === userId ? state.parts : null;
}
