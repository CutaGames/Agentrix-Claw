/**
 * M1-c (2026-09-27) — deep links and push taps into the four-zone IA.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

import { describeLinkState, fourZoneStateFromPath } from '../four-zone/fourZoneLinking';
import { fourZoneNavigationFromOutside, resolveFourZoneNavigation } from '../four-zone/fourZoneRoutes';
import {
  __resetMobilePushStateForTests,
  handleMobilePushResponse,
  resolveMobilePushNavigation,
  parseMobilePushData,
} from '../../services/mobilePush';

beforeEach(() => __resetMobilePushStateForTests());

describe('fourZoneStateFromPath', () => {
  it('builds Main > zone tab > screen with tab and ref', () => {
    expect(fourZoneStateFromPath('agentrix://matters/pending?ref=appr_1')).toEqual({
      routes: [
        {
          name: 'Main',
          state: {
            routes: [{ name: 'Matters', state: { routes: [{ name: 'MattersHome', params: { tab: 'pending', ref: 'appr_1' } }] } }],
          },
        },
      ],
    });
  });

  it('a zone root opens its default tab', () => {
    const state = fourZoneStateFromPath('/twin');
    expect(state?.routes[0].state?.routes[0]).toEqual({ name: 'Twin', state: { routes: [{ name: 'TwinHome', params: { tab: 'card' } }] } });
  });

  it('my/devices lands on the device list (M1-k)', () => {
    const state = fourZoneStateFromPath('https://agentrix.top/go/my/devices');
    // release-1203 gaps #3: the zone's first page sits underneath, so back goes there.
    expect(state?.routes[0].state?.routes[0]).toEqual({ name: 'My', state: { routes: [{ name: 'MyHome' }, { name: 'MyDevices', params: { tab: 'devices' } }] } });
  });

  it('release-1203 gaps #3: every page a link opens has its zone home under it; a home itself stays alone', () => {
    for (const [link, tab, home] of [
      ['agentrix://my/import', 'My', 'MyHome'],
      ['agentrix://my/settings', 'My', 'MyHome'],
      ['agentrix://twin/passport', 'Twin', 'TwinHome'],
      ['agentrix://matters/schedule', 'Matters', 'MattersHome'],
    ] as const) {
      const zone = fourZoneStateFromPath(link)?.routes[0].state?.routes[0];
      expect(zone?.name).toBe(tab);
      expect(zone?.state?.routes.map((route) => route.name)[0]).toBe(home);
      expect(zone?.state?.routes).toHaveLength(2);
    }
    expect(fourZoneStateFromPath('agentrix://my/home')?.routes[0].state?.routes[0].state?.routes).toEqual([{ name: 'MyHome', params: { tab: 'home' } }]);
    expect(fourZoneStateFromPath('agentrix://matters/pending')?.routes[0].state?.routes[0].state?.routes).toHaveLength(1);
  });

  it('an unbuilt tab opens the notice over Main', () => {
    // O-24 (1.5.4) built twin/bookings; twin/services is still not on the phone.
    expect(fourZoneStateFromPath('/twin/services')).toEqual({
      routes: [{ name: 'Main' }, { name: 'ZoneUnavailable', params: { zone: 'twin', tab: 'services' } }],
    });
  });

  it('twin/visitors lands on the contacts Visitors left (M-14)', () => {
    const state = fourZoneStateFromPath('agentrix://twin/visitors');
    expect(state?.routes[0].state?.routes[0]).toEqual({
      name: 'Twin',
      state: { routes: [{ name: 'TwinHome' }, { name: 'TwinLeads', params: { tab: 'visitors' } }] },
    });
  });
  it('matters/on-computer opens 电脑上 even without a paired computer (the tab is hidden, the page is not; Maestro 91)', () => {
    const state = fourZoneStateFromPath('agentrix://matters/on-computer');
    expect(state?.routes[0].state?.routes[0]).toEqual({
      name: 'Matters',
      state: { routes: [{ name: 'MattersHome' }, { name: 'MattersDesktop', params: { tab: 'on-computer' } }] },
    });
  });

  it('twin/income lands on the orders screen, with an order ref from the order_update push (T7)', () => {
    const state = fourZoneStateFromPath('agentrix://twin/income?ref=ord_0123456789abcdef0123456789abcdef');
    expect(state?.routes[0].state?.routes[0]).toEqual({
      name: 'Twin',
      state: { routes: [{ name: 'TwinHome' }, { name: 'TwinIncome', params: { tab: 'income', ref: 'ord_0123456789abcdef0123456789abcdef' } }] },
    });
  });

  it.each(['/matters/nope', '/matters/pending?url=https://evil.example', '/twin/card/x', '/matters/pending?ref=../x'])(
    'an invalid zone link %s fails closed with no params',
    (input) => {
      expect(fourZoneStateFromPath(input)).toEqual({ routes: [{ name: 'Main' }, { name: 'ZoneUnavailable' }] });
    },
  );

  it.each(['/agents/agent-1', 'agentrix://me/settings', '/plaza/skills', 'https://evil.example/matters', 'https://agentrix.top/twin'])(
    'non-zone link %s falls through',
    (input) => {
      expect(fourZoneStateFromPath(input)).toBeNull();
    },
  );
});

describe('push taps in four-zone mode', () => {
  it('opens the zone + tab with the ref', () => {
    expect(resolveMobilePushNavigation(parseMobilePushData({ v: 'agentrix.push.v1', type: 'approval_required', ref: 'appr_9' }), { fourZone: true })).toEqual({
      name: 'Main',
      params: { screen: 'Matters', params: { screen: 'MattersHome', params: { tab: 'pending', ref: 'appr_9' } } },
    });
  });

  it('O-24: 新预约 (booking_new) opens 收到的预约 on the phone', () => {
    expect(resolveMobilePushNavigation(parseMobilePushData({ v: 'agentrix.push.v1', type: 'booking_new', ref: 'b-1' }), { fourZone: true })).toMatchObject({
      name: 'Main',
      params: { screen: 'Twin', params: { screen: 'TwinBookings', params: { tab: 'bookings' } } },
    });
  });

  it('新留言, the twin digest and a share-page reply open the contacts Visitors left (M-14)', () => {
    expect(resolveMobilePushNavigation(parseMobilePushData({ v: 'agentrix.push.v1', type: 'twin_lead', ref: 'lead-1' }), { fourZone: true })).toEqual({
      name: 'Main',
      // release-1203 gaps #3: `initial: false` puts 分身's first page under it, so back goes there.
      params: { screen: 'Twin', params: { screen: 'TwinLeads', params: { tab: 'visitors', ref: 'lead-1' }, initial: false } },
    });
    for (const type of ['twin_digest', 'share_reply'] as const) {
      expect(resolveMobilePushNavigation(parseMobilePushData({ v: 'agentrix.push.v1', type, ref: 'r-1' }), { fourZone: true })).toEqual({
        name: 'Main',
        params: { screen: 'Twin', params: { screen: 'TwinLeads', params: { tab: 'visitors', ref: 'r-1' }, initial: false } },
      });
    }
  });

  it('release-1203 gaps #3: a push to a zone home is not marked; in-app navigation to a page is not marked either', () => {
    // approval_required lands on 需要你 itself (the first test): no `initial`.
    const home = resolveMobilePushNavigation(parseMobilePushData({ v: 'agentrix.push.v1', type: 'approval_required', ref: 'appr_9' }), { fourZone: true });
    expect(JSON.stringify(home)).not.toContain('initial');
    // The in-app resolver (需要你's order row) keeps going back where it came from.
    expect(JSON.stringify(resolveFourZoneNavigation({ zone: 'twin', tab: 'income', ref: 'ord_1' }))).not.toContain('initial');
    expect(fourZoneNavigationFromOutside(resolveFourZoneNavigation({ zone: 'my', tab: 'import' }))).toMatchObject({ params: { screen: 'My', params: { screen: 'MyImport', initial: false } } });
    expect(fourZoneNavigationFromOutside({ name: 'ZoneUnavailable', params: { zone: 'twin', tab: 'bookings' } })).toEqual({ name: 'ZoneUnavailable', params: { zone: 'twin', tab: 'bookings' } });
  });

  it('legacy and malformed payloads still open the inbox', () => {
    expect(resolveMobilePushNavigation(parseMobilePushData({ notificationId: 'n-1', type: 'approval' }), { fourZone: true }).name).toBe('Inbox');
    expect(resolveMobilePushNavigation(parseMobilePushData({ url: 'https://evil.example' }), { fourZone: true })).toEqual({
      name: 'Inbox',
      params: { source: 'push' },
    });
  });

  it('handleMobilePushResponse passes the four-zone target to the navigator', () => {
    const calls: Array<[string, object | undefined]> = [];
    handleMobilePushResponse({
      notificationId: 'n-1',
      data: { v: 'agentrix.push.v1', type: 'goal_update', ref: 'g-1' },
      navigator: { isReady: () => true, navigate: (name, params) => calls.push([name, params]) },
      canNavigate: true,
      fourZone: true,
    });
    expect(calls).toEqual([['ZoneUnavailable', { zone: 'matters', tab: 'goals' }]]);
  });
});

describe('App.tsx wiring (source guard)', () => {
  const app = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'App.tsx'), 'utf8');

  it('every link goes through the four-zone resolver; no build switch picks another IA (O-27)', () => {
    // resolveFourZoneLinkState runs fourZoneStateFromPath first (fourZoneLegacyLinks.test.ts).
    expect(app).toContain('const state = resolveFourZoneLinkState(path, ');
    expect(app).not.toContain('EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA');
    expect(app).not.toContain('EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA');
    expect(app).not.toContain('isMobileV7RouteCandidate');
    expect(app).not.toContain('isFourZoneBuild');
    expect(app).toMatch(/fourZone: true,/);
  });
});

describe('describeLinkState (Maestro E2E log line)', () => {
  it('names the focused route at each level, never params', () => {
    const state = fourZoneStateFromPath('agentrix://matters/pending?ref=appr_1');
    expect(describeLinkState(state)).toBe('Main > Matters > MattersHome');
    expect(describeLinkState(state)).not.toContain('appr_1');
  });
  it('follows index in a full navigation state', () => {
    const full = {
      index: 0,
      routes: [
        { name: 'Main', state: { index: 3, routes: [{ name: 'Companion' }, { name: 'Matters' }, { name: 'Twin' }, { name: 'My', state: { index: 1, routes: [{ name: 'MyHome' }, { name: 'Appearance' }] } }] } },
        { name: 'Inbox' },
      ],
    };
    expect(describeLinkState(full)).toBe('Main > My > Appearance');
  });
  it('handles nothing', () => {
    expect(describeLinkState(undefined)).toBe('(none)');
    expect(describeLinkState({ routes: [] })).toBe('(none)');
  });
});
