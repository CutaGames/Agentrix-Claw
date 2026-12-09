/**
 * C-105 #8 (lane-friends FR-21): after signing out, or signing in as someone else on the same phone, no page may show the
 * previous account's data. Every server answer lives in the one query cache (App.tsx, kept 5 minutes) under keys that do
 * not name the account, so the next account opening the same page got the last one's answer (seen on iOS: 「约谁」 listed
 * A's friends to G until the app was restarted).
 *
 * This watches who is signed in (the account id; a guest counts as one) and, whenever that changes, forgets what was
 * cached for the one before: the whole query cache and the counts on the tabs (`notificationStore`). Every way out goes
 * through `authStore.clearAuth` or `setAuth` (退出登录, signed out by the server, sign-in expired, the staging switch,
 * signing in as another account), so watching the store covers them all. Signing in again as the same account, or a
 * change to the same account's nickname, forgets nothing.
 */

/** The part of the auth store this needs. */
export interface AccountSnapshot {
  user: { id: string } | null;
  isGuest: boolean;
}

export interface AccountStore<S extends AccountSnapshot = AccountSnapshot> {
  getState(): S;
  subscribe(listener: (state: S) => void): () => void;
}

/** Who is signed in: `user:<id>`, `guest`, or null (nobody). */
export function accountKeyOf(state: AccountSnapshot): string | null {
  if (state.user && typeof state.user.id === 'string' && state.user.id !== '') return `user:${state.user.id}`;
  return state.isGuest ? 'guest' : null;
}

/**
 * Calls `forget` each time the account that was signed in is left (signed out, or replaced by another account or a guest);
 * returns the unsubscribe. Going from nobody to someone forgets nothing: there is no previous account then, and while
 * nobody is signed in the API client holds no token (`clearAuth`), so nothing of anyone's was fetched meanwhile.
 */
export function watchAccountChanges<S extends AccountSnapshot>(store: AccountStore<S>, forget: () => void): () => void {
  let current = accountKeyOf(store.getState());
  return store.subscribe((state) => {
    const next = accountKeyOf(state);
    if (next === current) return;
    const left = current;
    current = next;
    if (left !== null) forget();
  });
}

/**
 * What App.tsx forgets: the query cache; the tab counts and the local notice list kept on the phone; and which of the
 * previous account's Agents was picked on screen (an id the next account does not own). The push token stays: it
 * belongs to the phone.
 *
 * F-11 (FR-30 ①): also the shared mirror of the last conversation (conversationStore.ts, kept in the module, not in the
 * query cache), which the pet ball's bubble shows straight away, and a draft the bubble handed to the chat but the chat
 * had not picked up yet (it could be sent as the next account).
 *
 * m154 fix review #1: also the copy of the server's model list the offline pickers show (serverModelList.ts), which
 * names the previous account's own AI accounts and pool entries.
 */
export function forgetPreviousAccount(deps: {
  queryClient: { clear(): void };
  notifications: { setState(partial: { notifications: never[]; unreadCount: number; approvalCount: number }): void };
  agentSelection: { getState(): { clearSelection(): void } };
  conversation: { clear(): void; dropPrefill(): void };
  modelList: { clear(): void };
}): void {
  deps.modelList.clear();
  deps.queryClient.clear();
  deps.notifications.setState({ notifications: [], unreadCount: 0, approvalCount: 0 });
  deps.agentSelection.getState().clearSelection();
  deps.conversation.clear();
  deps.conversation.dropPrefill();
}

/** The conversation mirror as `forgetPreviousAccount` takes it. */
export function conversationMirror(store: { clearConversation(): void; setPendingPrefill(prefill: null): void }): { clear(): void; dropPrefill(): void } {
  return { clear: () => store.clearConversation(), dropPrefill: () => store.setPendingPrefill(null) };
}
