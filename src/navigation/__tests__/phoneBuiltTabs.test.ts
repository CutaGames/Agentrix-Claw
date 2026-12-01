/**
 * M-08 (mobile-audit, 2026-11-21): 事项 and 我的 list no row that only opens
 * "这部分还没有上线到手机"; links to those tabs still get the notice.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

import { NAV_CATALOG, NAV_ZONE_IDS, visibleNavTabs, type NavZoneId } from '../navCatalog';
import { fourZoneTarget, phoneBuiltTabs, resolveFourZoneNavigation, ZONE_UNAVAILABLE_ROUTE } from '../four-zone/fourZoneRoutes';
import { myHomeTabOrder } from '../four-zone/myHome';
import { COMPOSIO_CONNECT_MOBILE_ENABLED } from '../../services/composioConnect';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('phoneBuiltTabs', () => {
  it('keeps the tabs that have a phone screen, in catalog order', () => {
    for (const zone of NAV_ZONE_IDS) {
      const kept = phoneBuiltTabs(zone, NAV_CATALOG[zone].tabs).map((tab) => tab.id);
      const built = NAV_CATALOG[zone].tabs.map((tab) => tab.id).filter((id) => fourZoneTarget(zone, id) !== 'unavailable');
      expect([zone, kept]).toEqual([zone, built]);
    }
  });

  it('事项 lists no 目标 / 灵感; 日程 since A6 (IOS-4); 电脑上 only with a paired computer', () => {
    const ids = (hasPairedComputer: boolean) =>
      phoneBuiltTabs('matters', visibleNavTabs('matters', { hasPairedComputer })).map((tab) => tab.id);
    expect(ids(false)).toEqual(['pending', 'schedule']);
    expect(ids(true)).toEqual(['pending', 'schedule', 'on-computer']);
  });
});

describe('我的 home rows', () => {
  const order = myHomeTabOrder().map((tab) => tab.id);

  it('list 带入与备份 first since A6 (IOS-5), leave out 信任与信誉, and 连接 unless the build turns it on', () => {
    expect(order).toContain('import');
    expect(order).not.toContain('trust');
    expect(order.includes('connections')).toBe(COMPOSIO_CONNECT_MOBILE_ENABLED);
    expect(order.slice(0, 3)).toEqual(['import', 'devices', 'wallet']);
  });

  it('each open a screen', () => {
    expect(order.filter((id) => fourZoneTarget('my', id) === 'unavailable')).toEqual([]);
  });
});

describe('links to an unbuilt tab still get the notice', () => {
  const unbuilt: Array<[NavZoneId, string]> = [
    ['matters', 'goals'],
    ['matters', 'ideas'],
    ['my', 'trust'],
  ];
  it.each(unbuilt)('%s/%s', (zone, tab) => {
    expect(resolveFourZoneNavigation({ zone, tab })).toEqual({ name: ZONE_UNAVAILABLE_ROUTE, params: { zone, tab } });
  });
});

describe('the screens and the CI smoke flow follow it', () => {
  it('事项 filters its rows and opens each row through the route table', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain("const tabs = phoneBuiltTabs('matters', visibleNavTabs('matters', { hasPairedComputer }));");
    expect(matters).toContain('onPress={() => openTab(tab.id)}');
    expect(matters).not.toContain('openUnavailable');
  });

  it('我的 takes its rows from myHomeTabOrder', () => {
    expect(read('src/screens/four-zone/MyHomeScreen.tsx')).toContain('const tabs = myHomeTabOrder();');
  });

  it('the smoke flow checks 带入与备份 is listed in 我的', () => {
    const flow = read('.maestro/four-zone/90-four-zone-smoke.yaml');
    expect(flow).toMatch(/- assertVisible:\n\s+id: "my-tab-import"/);
    expect(flow).not.toMatch(/- assertNotVisible:\n\s+id: "my-tab-import"/);
  });
});
