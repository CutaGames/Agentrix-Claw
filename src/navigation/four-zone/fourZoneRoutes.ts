/**
 * fourZoneRoutes — where each catalog zone + tab lands in the M1 four-zone
 * navigator (the only navigator since 1.5.4, O-27).
 *
 * Pure data and functions only (no React Native import) so it stays inside
 * the root jest range. The navigator (`FourZoneTabNavigator.tsx`) registers
 * exactly the route names used here; the tests check both sides agree.
 *
 * A tab that is not built yet opens the honest `ZoneUnavailable` notice
 * (5.6 "不可用就显示不可用") instead of a guessed screen. Lists on the phone
 * leave such a tab out (`phoneBuiltTabs`, M-08); only links reach the notice.
 */
import { NAV_CATALOG, NAV_ZONE_IDS, navMobileAvailability, type NavDestination, type NavZoneId } from '../navCatalog';
import { COMPOSIO_CONNECT_MOBILE_ENABLED } from '../../services/composioConnect';

export type FourZoneTabRoute = 'Companion' | 'Matters' | 'Twin' | 'My';

export const FOUR_ZONE_TAB_ROUTES: Readonly<Record<NavZoneId, FourZoneTabRoute>> = {
  companion: 'Companion',
  matters: 'Matters',
  twin: 'Twin',
  my: 'My',
};

/** Legacy tabs kept as hidden routes so old in-app calls and links still resolve (D7). */
export const FOUR_ZONE_HIDDEN_LEGACY_TABS = ['World', 'Summon', 'Plaza'] as const;
// O-22 (1.5.4): the old hidden `Me` tab mounted a second copy of the 我的 stack (MeStackNavigator). It is gone; old
// `navigate('Me', …)` calls go to `My`, and the App's link table puts the old `me/...` paths under `My`.

/**
 * Tab options for the hidden legacy tabs. `tabBarButton: () => null` alone is
 * not enough: bottom-tabs 7 wraps every button in a `flex: 1` item view, so
 * each hidden tab kept an empty slot and the four real tabs were squeezed
 * into the left half of the bar (1.3.0 preview, CI build 528 screenshot).
 * `display: 'none'` on the item removes the slot.
 */
export const FOUR_ZONE_HIDDEN_TAB_OPTIONS = {
  tabBarButton: () => null,
  tabBarItemStyle: { display: 'none' },
} as const;

/**
 * Back on the first page of a tab goes to the tab that was on screen before it (M-39 ②). The mic opens 伙伴 from any
 * tab and 伙伴 comes first, so under bottom-tabs 7's default (`firstRoute`) nothing handled back there and Android
 * closed the app, losing the page the person came from.
 */
export const FOUR_ZONE_TAB_BACK_BEHAVIOR = 'history' as const;

/** Screens registered inside each zone's stack. */
export const FOUR_ZONE_STACK_SCREENS: Readonly<Record<FourZoneTabRoute, readonly string[]>> = {
  Companion: ['CompanionHome'],
  Matters: ['MattersHome', 'MattersDesktop', 'MattersSchedule'],
  Twin: ['TwinHome', 'TwinPassport', 'TwinStatus', 'TwinIncome', 'TwinEveryoneEdit', 'TwinEveryoneReview', 'TwinEveryonePublish', 'TwinLeads', 'TwinBookings'],
  // `My` reuses MeStackNavigator; these are its existing route names.
  My: ['MyHome', 'Appearance', 'MyDevices', 'MemoryManagement', 'ToyBinding', 'MyWallet', 'SovereigntyControlPlane', 'Subscribe', 'Settings', 'MyImport'],
};

export const ZONE_UNAVAILABLE_ROUTE = 'ZoneUnavailable' as const;

type ScreenTarget = { tab: FourZoneTabRoute; screen: string } | 'unavailable';

/** Catalog tab → screen. Anything not listed is unavailable for now. */
const TAB_TARGETS: Readonly<Record<NavZoneId, Readonly<Record<string, ScreenTarget>>>> = {
  companion: {
    chat: { tab: 'Companion', screen: 'CompanionHome' },
    activity: 'unavailable',
    todo: 'unavailable',
    artifacts: 'unavailable',
    call: 'unavailable',
  },
  matters: {
    pending: { tab: 'Matters', screen: 'MattersHome' },
    goals: 'unavailable',
    // A6 (IOS-4): is the calendar connected for the twin; connecting itself opens the web schedule panel.
    schedule: { tab: 'Matters', screen: 'MattersSchedule' },
    'on-computer': { tab: 'Matters', screen: 'MattersDesktop' },
    ideas: 'unavailable',
  },
  twin: {
    card: { tab: 'Twin', screen: 'TwinHome' },
    passport: { tab: 'Twin', screen: 'TwinPassport' },
    status: { tab: 'Twin', screen: 'TwinStatus' },
    // M-14: the contacts Visitors left (M-15); the twin_lead, twin_digest and share_reply pushes open it.
    visitors: { tab: 'Twin', screen: 'TwinLeads' },
    // O-24: the bookings received, read only; confirming and declining open the web 预约 page. The booking_new push lands here.
    bookings: { tab: 'Twin', screen: 'TwinBookings' },
    services: 'unavailable',
    review: 'unavailable',
    // T7: orders the twin took, read-only plus delivering a saved draft (I-036).
    income: { tab: 'Twin', screen: 'TwinIncome' },
  },
  my: {
    home: { tab: 'My', screen: 'MyHome' },
    identity: { tab: 'My', screen: 'MemoryManagement' },
    // A6 (IOS-5): what bringing memory over is, and the way into the web page that does it.
    import: { tab: 'My', screen: 'MyImport' },
    // A9 / M1: native connected apps in builds with EXPO_PUBLIC_COMPOSIO_CONNECT=1; otherwise "not on the phone yet".
    connections: COMPOSIO_CONNECT_MOBILE_ENABLED ? { tab: 'My', screen: 'MyConnections' } : 'unavailable',
    // M1-k: computers + hardware in one list; pairing stays on ToyBinding.
    devices: { tab: 'My', screen: 'MyDevices' },
    // R13 (inventory 3.1 #2): never WalletConnect, whose signature signs in as the wallet's account.
    wallet: { tab: 'My', screen: 'MyWallet' },
    permissions: { tab: 'My', screen: 'SovereigntyControlPlane' },
    plan: { tab: 'My', screen: 'Subscribe' },
    trust: 'unavailable',
    // 11.3 外观 (D11): its own screen under 我的.
    appearance: { tab: 'My', screen: 'Appearance' },
    settings: { tab: 'My', screen: 'Settings' },
  },
};

export type FourZoneNavigation =
  | {
      name: 'Main';
      params: { screen: FourZoneTabRoute; params: { screen: string; params: { tab: string; ref?: string }; initial?: false } };
    }
  | { name: typeof ZONE_UNAVAILABLE_ROUTE; params: { zone: NavZoneId; tab: string } };

/** The first page of a zone's stack (需要你, 分身, 我的, 伙伴). */
export function fourZoneStackHome(tab: FourZoneTabRoute): string {
  return FOUR_ZONE_STACK_SCREENS[tab][0];
}

/**
 * release-1203 gaps #3: a page opened from outside the app (a tapped notification) with its zone's stack not open yet
 * was the only page in that stack, so on Android the header had no back arrow and back left the tab, and on iOS the JS
 * back had nothing to pop. `initial: false` makes the stack put its home underneath first, so the header back and the
 * system back both go to the zone's first page. In-app navigation is not changed (it goes back where it came from).
 */
export function fourZoneNavigationFromOutside(nav: FourZoneNavigation): FourZoneNavigation {
  if (nav.name !== 'Main') return nav;
  if (nav.params.params.screen === fourZoneStackHome(nav.params.screen)) return nav;
  return { ...nav, params: { ...nav.params, params: { ...nav.params.params, initial: false } } };
}

export function fourZoneTarget(zone: NavZoneId, tab: string): ScreenTarget {
  return TAB_TARGETS[zone]?.[tab] ?? 'unavailable';
}

/**
 * M-08: lists on the phone (事项, 我的) show only tabs that have a screen here, so no row
 * opens the notice. Links to the other tabs still land on it.
 */
export function phoneBuiltTabs<T extends { id: string }>(zone: NavZoneId, tabs: readonly T[]): T[] {
  // O-20: the shared catalog's phone column says which tabs have a page here; a build without the page (连接 with
  // EXPO_PUBLIC_COMPOSIO_CONNECT off) leaves it out as well.
  return tabs.filter((tab) => navMobileAvailability(zone, tab.id) === 'native' && fourZoneTarget(zone, tab.id) !== 'unavailable');
}

/** Navigation action for a catalog destination (deep link, push, share). */
export function resolveFourZoneNavigation(destination: NavDestination): FourZoneNavigation {
  const target = fourZoneTarget(destination.zone, destination.tab);
  if (target === 'unavailable') {
    return { name: ZONE_UNAVAILABLE_ROUTE, params: { zone: destination.zone, tab: destination.tab } };
  }
  return {
    name: 'Main',
    params: {
      screen: target.tab,
      params: {
        screen: target.screen,
        params: { tab: destination.tab, ...(destination.ref !== undefined ? { ref: destination.ref } : {}) },
      },
    },
  };
}

/** Every catalog tab has a decision (screen or unavailable); used by tests. */
export function uncoveredCatalogTabs(): string[] {
  const missing: string[] = [];
  for (const zone of NAV_ZONE_IDS) {
    for (const tab of NAV_CATALOG[zone].tabs) {
      if (!(tab.id in TAB_TARGETS[zone])) missing.push(`${zone}/${tab.id}`);
    }
  }
  return missing;
}
