/**
 * M1-b (2026-09-27) — four-zone navigator (the only navigator since 1.5.4, O-27).
 *
 * Pure checks on the route table plus source guards that the navigator files
 * register exactly the names the table uses (RN components cannot render
 * under the root ts-jest setup).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

import { NAV_CATALOG, NAV_ZONE_IDS } from '../navCatalog';
import {
  FOUR_ZONE_HIDDEN_LEGACY_TABS,
  FOUR_ZONE_HIDDEN_TAB_OPTIONS,
  FOUR_ZONE_STACK_SCREENS,
  FOUR_ZONE_TAB_BACK_BEHAVIOR,
  FOUR_ZONE_TAB_ROUTES,
  ZONE_UNAVAILABLE_ROUTE,
  fourZoneTarget,
  resolveFourZoneNavigation,
  uncoveredCatalogTabs,
} from '../four-zone/fourZoneRoutes';
import { DEFAULT_MOBILE_V6_FEATURE_FLAGS } from '../../services/mobileV6FeatureFlags';

const NAV_DIR = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(NAV_DIR, rel), 'utf8');

describe('route table', () => {
  it('is the only IA since O-27 (1.5.4): no flag picks a navigator any more', () => {
    expect(Object.keys(DEFAULT_MOBILE_V6_FEATURE_FLAGS)).not.toContain('mobile.four_zone_ia');
    expect(Object.keys(DEFAULT_MOBILE_V6_FEATURE_FLAGS)).not.toContain('mobile.agent_first_ia');
  });

  it('covers every catalog tab with a screen or the honest notice', () => {
    expect(uncoveredCatalogTabs()).toEqual([]);
  });

  it('every screen target is registered in its zone stack', () => {
    for (const zone of NAV_ZONE_IDS) {
      for (const tab of NAV_CATALOG[zone].tabs) {
        const target = fourZoneTarget(zone, tab.id);
        if (target === 'unavailable') continue;
        expect(target.tab).toBe(FOUR_ZONE_TAB_ROUTES[zone]);
        expect(FOUR_ZONE_STACK_SCREENS[target.tab]).toContain(target.screen);
      }
    }
  });

  it('each zone default tab lands on a real screen', () => {
    for (const zone of NAV_ZONE_IDS) {
      expect(fourZoneTarget(zone, NAV_CATALOG[zone].defaultTab)).not.toBe('unavailable');
    }
  });

  it('resolves a push-style destination with ref', () => {
    expect(resolveFourZoneNavigation({ zone: 'matters', tab: 'pending', ref: 'appr_1' })).toEqual({
      name: 'Main',
      params: { screen: 'Matters', params: { screen: 'MattersHome', params: { tab: 'pending', ref: 'appr_1' } } },
    });
  });

  it('unbuilt tabs open the notice, never a guessed screen', () => {
    // O-24 (1.5.4) built twin/bookings; twin/services is still not on the phone.
    expect(resolveFourZoneNavigation({ zone: 'twin', tab: 'services' })).toEqual({
      name: ZONE_UNAVAILABLE_ROUTE,
      params: { zone: 'twin', tab: 'services' },
    });
    // T7: 收入与回执 is built now.
    expect(resolveFourZoneNavigation({ zone: 'twin', tab: 'income' })).toEqual({
      name: 'Main',
      params: { screen: 'Twin', params: { screen: 'TwinIncome', params: { tab: 'income' } } },
    });
    // M-14: 访客与线索 opens the contacts Visitors left (M-15), with the lead ref from the push.
    expect(resolveFourZoneNavigation({ zone: 'twin', tab: 'visitors', ref: 'lead-1' })).toEqual({
      name: 'Main',
      params: { screen: 'Twin', params: { screen: 'TwinLeads', params: { tab: 'visitors', ref: 'lead-1' } } },
    });
    expect(resolveFourZoneNavigation({ zone: 'twin', tab: 'no-such-tab' } as any).name).toBe(ZONE_UNAVAILABLE_ROUTE);
  });
});

describe('navigator source guards', () => {
  const navigator = read('four-zone/FourZoneTabNavigator.tsx');
  const meStack = read('MeStackNavigator.tsx');
  const root = read('RootNavigator.tsx');
  const main = read('MainTabNavigator.tsx');

  it('registers the four zone tabs and the hidden legacy tabs', () => {
    for (const name of [...Object.values(FOUR_ZONE_TAB_ROUTES), ...FOUR_ZONE_HIDDEN_LEGACY_TABS]) {
      expect(navigator).toMatch(new RegExp(`<Tab\\.Screen\\s+name="${name}"`));
    }
    // M0 (EXPO_PUBLIC_MOBILE_M0=1) opens 需要你 first for a signed-in account; a guest (C-14 F-4) and every other
    // build open 伙伴.
    expect(navigator).toContain('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(navigator).toContain("const firstTab = MOBILE_M0_ENABLED && signedIn ? 'Matters' : 'Companion';");
    expect(navigator).toContain('initialRouteName={firstTab}');
    expect(navigator).toContain('React.useState<string>(firstTab)');
    for (const legacy of FOUR_ZONE_HIDDEN_LEGACY_TABS) {
      expect(navigator).toMatch(new RegExp(`name="${legacy}" component=\\{\\w+\\} options=\\{hiddenTabOptions\\}`));
    }
  });

  it('hidden legacy tabs take no room in the tab bar (preview build 528)', () => {
    expect(FOUR_ZONE_HIDDEN_TAB_OPTIONS.tabBarButton()).toBeNull();
    expect(FOUR_ZONE_HIDDEN_TAB_OPTIONS.tabBarItemStyle).toEqual({ display: 'none' });
    expect(navigator).toMatch(/const hiddenTabOptions = FOUR_ZONE_HIDDEN_TAB_OPTIONS;/);
  });

  it('registers every zone stack screen', () => {
    for (const screen of [...FOUR_ZONE_STACK_SCREENS.Companion, ...FOUR_ZONE_STACK_SCREENS.Matters, ...FOUR_ZONE_STACK_SCREENS.Twin]) {
      expect(navigator).toMatch(new RegExp(`name="${screen}"`));
    }
    for (const screen of FOUR_ZONE_STACK_SCREENS.My) {
      expect(meStack).toMatch(new RegExp(`name="${screen}"`));
    }
  });

  it('labels come from the catalog, not hard-coded strings', () => {
    for (const zone of NAV_ZONE_IDS) {
      expect(navigator).toContain(`t(NAV_CATALOG.${zone}.label)`);
    }
  });

  it('the notice route exists at the root and Main is always the four-zone navigator (O-27)', () => {
    expect(root).toMatch(new RegExp(`name="${ZONE_UNAVAILABLE_ROUTE}"`));
    expect(main).toMatch(/export function MainTabNavigator\(\) \{\s*return <FourZoneTabNavigator \/>;\s*\}/);
    expect(main).not.toMatch(/AgentFirstTabNavigator|LegacyMainTabNavigator|WorldStackNavigator|PlazaStackNavigator/);
  });

  it('keeps retired and remote-execution screens out of the four-zone IA', () => {
    expect(navigator).not.toMatch(/LeverageSportsMarket|PredictionMarket|PredictScreen|AgentToolsScreen/);
  });

  it('M-39 ②: back on 伙伴 opened by the mic goes to the tab it was opened from, not out of the app', () => {
    // The mic switches to the first tab; with the default `firstRoute`, back there is handled by no navigator.
    expect(read('../components/GlobalPushToTalk.tsx')).toContain("navigation.navigate('Main', { screen: 'Companion' })");
    expect([...navigator.matchAll(/<Tab\.Screen\s+name="(\w+)"/g)].map((match) => match[1])[0]).toBe('Companion');
    expect(FOUR_ZONE_TAB_BACK_BEHAVIOR).toBe('history');
    expect(navigator).toMatch(/initialRouteName=\{firstTab\}\n\s+backBehavior=\{FOUR_ZONE_TAB_BACK_BEHAVIOR\}\n/);
  });
});
