/**
 * M-21 (C-31): a 分身 page opened from another tab — 需要你, or 通知 — carries `back`. Back on that page (the arrow, the
 * Android back key, the iOS swipe) goes to that tab, and opens 通知 again when the page came from there; the page leaves
 * the 分身 stack, which is left as it was. TwinPageBack.tsx applies it to every page of the 分身 stack.
 *
 * Pure data and functions only (no React Native import), like fourZoneRoutes.
 */
import { FOUR_ZONE_HIDDEN_LEGACY_TABS, FOUR_ZONE_TAB_ROUTES } from './fourZoneRoutes';

export type TwinBackTo = { tab: string; inbox?: true };

const TABS: readonly string[] = [...Object.values(FOUR_ZONE_TAB_ROUTES), ...FOUR_ZONE_HIDDEN_LEGACY_TABS];

/** 需要你 is the home of the Matters tab. */
export const TWIN_BACK_TO_NEEDS_YOU: TwinBackTo = { tab: 'Matters' };

/** `back` from a 分身 page's params; null for a page opened inside the 分身 tab. */
export function twinBackTo(params: unknown): TwinBackTo | null {
  const back = params && typeof params === 'object' ? (params as { back?: unknown }).back : undefined;
  if (!back || typeof back !== 'object') return null;
  const { tab, inbox } = back as { tab?: unknown; inbox?: unknown };
  if (typeof tab !== 'string' || !TABS.includes(tab)) return null;
  return inbox === true ? { tab, inbox: true } : { tab };
}

/** The routes back opens, in order: the tab, then 通知 over it. */
export function twinBackRoutes(back: TwinBackTo): string[] {
  return back.inbox ? [back.tab, 'Inbox'] : [back.tab];
}

/** Leaving by back, as against the page being replaced or the stack reset, which go ahead unchanged. */
export function isBackAction(action: { type: string }): boolean {
  return action.type === 'GO_BACK' || action.type === 'POP';
}

type NavigationLike = { getParent: () => NavigationLike | undefined; getState: () => unknown };
type ContainerLike = { isReady: () => boolean; getRootState: () => unknown };

/**
 * The whole navigation state, from the navigation of any screen. A navigator writes its state into its parent's route
 * only on its first navigation, so right after launch the root navigator's own state has nothing under Main and the tab
 * on screen cannot be told (C-35 ②). The container's root state has every navigator's state, so it is read first.
 */
export function rootNavigationState(navigation: NavigationLike, container?: ContainerLike): unknown {
  if (container?.isReady()) return container.getRootState();
  let top = navigation;
  for (let parent = top.getParent(); parent; parent = top.getParent()) top = parent;
  return top.getState();
}

/**
 * `back` for a page opened from 通知: the tab on screen, and 通知 again when it is the sheet over the tabs (the root
 * route Inbox) rather than the page in the 我的 stack, which is still there when that tab shows.
 */
export function twinBackFromNotices(rootState: unknown, noticesRoute: string): TwinBackTo | undefined {
  const tab = shownFourZoneTab(rootState);
  if (!tab) return undefined;
  return noticesRoute === 'Inbox' ? { tab, inbox: true } : { tab };
}

/** The tab on screen (under 通知 when it is open), from the root navigator's state; null when it can't be told. */
export function shownFourZoneTab(rootState: unknown): string | null {
  const routes = rootState && typeof rootState === 'object' ? (rootState as { routes?: unknown }).routes : undefined;
  if (!Array.isArray(routes)) return null;
  const main = routes.find((route) => route && typeof route === 'object' && (route as { name?: unknown }).name === 'Main') as
    | { state?: { index?: unknown; routes?: unknown } }
    | undefined;
  const tabs = main?.state;
  if (!tabs || !Array.isArray(tabs.routes)) return null;
  const index = typeof tabs.index === 'number' ? tabs.index : 0;
  const name = (tabs.routes[index] as { name?: unknown } | undefined)?.name;
  return typeof name === 'string' && TABS.includes(name) ? name : null;
}
