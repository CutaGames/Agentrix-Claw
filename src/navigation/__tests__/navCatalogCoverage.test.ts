/**
 * O-20 (1.5.4): every tab of the shared navigation catalog has an answer on the phone, written in the catalog's phone
 * column (`shared/types/nav-catalog.ts` NAV_MOBILE_AVAILABILITY): `native` (a page here), `web` (no page, the notice
 * offers the web page) or `none` (not on the phone, the notice says so). This test reads the catalog itself, so a tab
 * added there without a phone answer fails here.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  DESKTOP_ONLY_ZONE_IDS,
  NAV_CATALOG,
  NAV_MOBILE_AVAILABILITY,
  NAV_ZONE_IDS,
  NAV_ZONES_BY_SURFACE,
  navMobileAvailability,
} from '../navCatalog';
import { FOUR_ZONE_TAB_ROUTES, fourZoneTarget, phoneBuiltTabs, resolveFourZoneNavigation, uncoveredCatalogTabs } from '../four-zone/fourZoneRoutes';
import { getZoneOwnAgentWebUrl, getZoneWebUrl } from '../../services/webHandoff';
import { COMPOSIO_CONNECT_MOBILE_ENABLED } from '../../services/composioConnect';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const AGENT = 'agt_1';
const webPageFor = (zone: string, tab: string) => getZoneOwnAgentWebUrl(zone, tab, AGENT, 'https://www.agentrix.top') ?? getZoneWebUrl(zone, tab, 'https://www.agentrix.top');
/** A tab whose phone page exists only in builds with a switch on, and where it goes when the switch is off. */
const SWITCHED_NATIVE: Record<string, boolean> = { 'my/connections': COMPOSIO_CONNECT_MOBILE_ENABLED };

const allTabs = NAV_ZONE_IDS.flatMap((zone) => NAV_CATALOG[zone].tabs.map((tab) => ({ zone, tab: tab.id })));

describe('O-20: the catalog has a phone answer for every tab', () => {
  it('the phone column names every tab of the four shared zones, and nothing else', () => {
    expect(Object.keys(NAV_MOBILE_AVAILABILITY).sort()).toEqual([...NAV_ZONE_IDS].sort());
    for (const zone of NAV_ZONE_IDS) {
      expect([zone, Object.keys(NAV_MOBILE_AVAILABILITY[zone]).sort()]).toEqual([zone, NAV_CATALOG[zone].tabs.map((tab) => tab.id).sort()]);
    }
    expect(allTabs.length).toBe(29);
    for (const zone of DESKTOP_ONLY_ZONE_IDS) expect(Object.keys(NAV_MOBILE_AVAILABILITY)).not.toContain(zone);
    expect(NAV_ZONES_BY_SURFACE.mobile).toEqual(['companion', 'matters', 'twin', 'my']);
    expect(uncoveredCatalogTabs()).toEqual([]);
  });

  it.each(allTabs.map(({ zone, tab }) => [`${zone}/${tab}`, zone, tab] as const))('%s does what its phone column says', (_name, zone, tab) => {
    const answer = navMobileAvailability(zone, tab);
    expect(['native', 'web', 'none']).toContain(answer);
    const target = fourZoneTarget(zone, tab);
    const link = resolveFourZoneNavigation({ zone, tab });
    const key = `${zone}/${tab}`;
    if (answer === 'native' && SWITCHED_NATIVE[key] !== false) {
      // a page in the zone's own stack, and a link lands there
      expect(target).not.toBe('unavailable');
      expect(link.name).toBe('Main');
      if (link.name === 'Main') expect(link.params.screen).toBe(FOUR_ZONE_TAB_ROUTES[zone]);
    } else if (answer === 'native') {
      // the page is switched off in this build: the notice offers the web page instead
      expect(target).toBe('unavailable');
      expect(webPageFor(zone, tab)).not.toBeNull();
    } else if (answer === 'web') {
      expect(target).toBe('unavailable');
      expect(link).toEqual({ name: 'ZoneUnavailable', params: { zone, tab } });
      expect(webPageFor(zone, tab)).toMatch(/^https:\/\/www\.agentrix\.top\//);
    } else {
      expect(target).toBe('unavailable');
      expect(link).toEqual({ name: 'ZoneUnavailable', params: { zone, tab } });
      expect(getZoneWebUrl(zone, tab, 'https://www.agentrix.top')).toBeNull();
      expect(getZoneOwnAgentWebUrl(zone, tab, AGENT, 'https://www.agentrix.top')).toBeNull();
    }
  });

  it('the lists on the phone (事项, 我的) show exactly the tabs with a page here', () => {
    for (const zone of NAV_ZONE_IDS) {
      const shown = phoneBuiltTabs(zone, NAV_CATALOG[zone].tabs).map((tab) => tab.id);
      const native = NAV_CATALOG[zone].tabs
        .map((tab) => tab.id)
        .filter((tab) => navMobileAvailability(zone, tab) === 'native' && SWITCHED_NATIVE[`${zone}/${tab}`] !== false);
      expect([zone, shown]).toEqual([zone, native]);
    }
  });

  it('a tab the catalog does not know is not on the phone', () => {
    expect(navMobileAvailability('my', 'no-such-tab')).toBe('none');
    expect(navMobileAvailability('my', 'constructor')).toBe('none');
  });

  it('only the phone column is in the shared catalog: the web and desktop routes are not touched (brief debt3b #3)', () => {
    const shared = fs.readFileSync(path.join(ROOT, 'shared', 'types', 'nav-catalog.ts'), 'utf8');
    expect(shared).toContain('export const NAV_MOBILE_AVAILABILITY');
    expect(shared).not.toMatch(/NAV_(WEB|DESKTOP)_AVAILABILITY/);
    // the phone reads the column from the shared file through its one re-export
    expect(fs.readFileSync(path.join(ROOT, 'src', 'navigation', 'navCatalog.ts'), 'utf8')).toContain('NAV_MOBILE_AVAILABILITY,');
    expect(fs.readFileSync(path.join(ROOT, 'src', 'navigation', 'four-zone', 'fourZoneRoutes.ts'), 'utf8')).toContain("navMobileAvailability(zone, tab.id) === 'native'");
  });
});
