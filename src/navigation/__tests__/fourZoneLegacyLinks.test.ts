/**
 * M1-i (2026-09-28) — old deep links in the four-zone IA (product doc 5.7 M1
 * "旧路由映射到新 IA 或'链接无效'页", D7): a four-zone equivalent, the hidden
 * legacy route they always opened, or the "link no longer works" notice.
 */
import { describe, it, expect, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { LEGACY_ROUTE_MAP, resolveLegacyPath, resolveLegacyRoute } from '../legacyRouteTable';
import {
  FOUR_ZONE_LEGACY_FAMILY_FALLBACKS,
  FOUR_ZONE_LEGACY_REDIRECTS,
  FOUR_ZONE_MERGED_LEGACY_LINKS,
  classifyFourZoneLegacyPath,
  fourZoneLegacyFamilyFallback,
  fourZoneStateFromLegacyPath,
  isRetiredLegacyPath,
  resolveFourZoneLinkState,
} from '../four-zone/fourZoneLegacyLinks';
import { ZONE_UNAVAILABLE_ROUTE, fourZoneTarget } from '../four-zone/fourZoneRoutes';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');

/** Every path string in App.tsx's linking config, as a matcher (`:param` = one segment). */
const configBlock = app.slice(app.indexOf('config: {'), app.indexOf('export default function App'));
const registeredPatterns = [...configBlock.matchAll(/:\s*'([a-z][A-Za-z0-9/:_-]*)'/g)].map(
  (match) => new RegExp(`^${match[1].replace(/:[A-Za-z]+/g, '[^/]+')}$`),
);
const clean = (p: string) => p.replace(/[?#].*$/, '').replace(/^\/+/, '').replace(/\/+$/, '');
/** Stand-in for React Navigation's parser: a state only when some config path matches. */
const parser = (legacyPath: string) =>
  registeredPatterns.some((rx) => rx.test(clean(legacyPath))) ? { routes: [{ name: 'LEGACY', params: { path: clean(legacyPath) } }] } : undefined;

const notice = (reason: string) => ({ routes: [{ name: 'Main' }, { name: ZONE_UNAVAILABLE_ROUTE, params: { reason } }] });
/** O-05: M0 is on in this test build (it sets nothing); this is the module as a build with EXPO_PUBLIC_MOBILE_M0=0 has it. */
function legacyLinksWithM0Off(): typeof import('../four-zone/fourZoneLegacyLinks') {
  const previous = process.env.EXPO_PUBLIC_MOBILE_M0;
  process.env.EXPO_PUBLIC_MOBILE_M0 = '0';
  try {
    let mod: typeof import('../four-zone/fourZoneLegacyLinks') | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
      mod = require('../four-zone/fourZoneLegacyLinks');
    });
    return mod!;
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_MOBILE_M0;
    else process.env.EXPO_PUBLIC_MOBILE_M0 = previous;
  }
}
const legacyKeys = Object.keys(LEGACY_ROUTE_MAP).map((key) => key.replace('agentrix://', '').replace('/*', '/x1'));

describe('retired features open the notice', () => {
  it.each(['discover/predict', '/social/dm/abc', 'co-raising/landing/xyz', 'greeting', 'airdrop', 'home/nft-mint', 'social/feed?x=1'])('%s', (p) => {
    const legacy = jest.fn(parser);
    expect(fourZoneStateFromLegacyPath(p, legacy)).toEqual(notice('link_retired'));
    expect(legacy).not.toHaveBeenCalled();
  });

  it('only the listed paths are retired (social/listener still resolves)', () => {
    expect(isRetiredLegacyPath('social/listener')).toBe(false);
    expect(isRetiredLegacyPath('discover')).toBe(false);
    expect(isRetiredLegacyPath('socialx')).toBe(false);
  });

  it('no old link lands on the hidden 集市 root except the old tab names', () => {
    const toPlazaRoot = Object.entries(LEGACY_ROUTE_MAP)
      .filter(([, target]) => target === 'agentrix://plaza')
      .map(([key]) => key.replace('agentrix://', '').replace('/*', '/x1'));
    const notRetired = toPlazaRoot.filter((p) => !isRetiredLegacyPath(p));
    expect(notRetired).toEqual(['discover']);
  });
});

describe('four-zone equivalents', () => {
  it('every redirect lands on a real four-zone screen', () => {
    for (const [from, destination] of Object.entries(FOUR_ZONE_LEGACY_REDIRECTS)) {
      expect([from, fourZoneTarget(destination.zone, destination.tab)]).not.toEqual([from, 'unavailable']);
    }
  });

  it('me/settings opens 我的 → 设置 without carrying the query', () => {
    expect(fourZoneStateFromLegacyPath('me/settings?tab=danger&ref=x', parser)).toEqual({
      routes: [{ name: 'Main', state: { routes: [{ name: 'My', state: { routes: [{ name: 'MyHome' }, { name: 'Settings', params: { tab: 'settings' } }] } }] } }],
    });
  });

  it.each([
    ['home', 'Companion'],
    ['today', 'Companion'],
    ['agent/chat', 'Companion'],
    ['pet/companion', 'My'],
    ['agent/memory', 'My'],
    ['wallet', 'My'],
    ['agent/desktop-control', 'Matters'],
    ['toy/activate', 'My'],
  ])('%s → %s tab', (p, tab) => {
    const state = fourZoneStateFromLegacyPath(p, parser) as any;
    expect(state.routes[0].name).toBe('Main');
    expect(state.routes[0].state.routes[0].name).toBe(tab);
  });
});

describe('hidden legacy routes and unknown links', () => {
  it('a link with a registered legacy route still opens it in a build without M0 (D7); with M0 the old directions are retired', () => {
    const noM0 = legacyLinksWithM0Off();
    expect(noM0.fourZoneStateFromLegacyPath('market/skill/abc', parser)).toEqual({ routes: [{ name: 'LEGACY', params: { path: 'plaza/skills/abc' } }] });
    expect(noM0.fourZoneStateFromLegacyPath('buy?resourceId=sk1', parser)).toEqual({ routes: [{ name: 'LEGACY', params: { path: 'plaza/pets/skins/sk1' } }] });
    expect(noM0.fourZoneStateFromLegacyPath('world/map', parser)).toEqual({ routes: [{ name: 'LEGACY', params: { path: 'world/map' } }] });
    for (const p of ['market/skill/abc', 'world/map']) expect(fourZoneStateFromLegacyPath(p, parser)).toEqual(notice('link_retired'));
  });

  it('a link no route matches opens the notice instead of doing nothing', () => {
    expect(fourZoneStateFromLegacyPath('no/such/place', parser)).toEqual(notice('link_unknown'));
  });

  it('the desktop QR link opens the in-app scanner and drops its token (M1-o)', () => {
    for (const p of ['connect?instanceId=i1&token=SECRET-TOKEN&host=10.0.0.2&port=1', 'connect', 'agent/local-connect', 'me/devices/local-connect?token=SECRET-TOKEN']) {
      const state = fourZoneStateFromLegacyPath(p, parser);
      expect([p, state]).toEqual([p, { routes: [{ name: 'LEGACY', params: { path: 'scan' } }] }]);
      expect(JSON.stringify(state)).not.toMatch(/SECRET-TOKEN|10\.0\.0\.2/);
    }
  });

  it('an unregistered old 设备 / 高级 / 钱包 link opens that family on 我的 (M1-o)', () => {
    // The page a link opens is the top of its zone stack (its home sits under it, release-1203 gaps #3).
    const tabOf = (p: string) => (fourZoneStateFromLegacyPath(p, parser) as any).routes[0].state?.routes[0].state?.routes.slice(-1)[0];
    expect(tabOf('agent/openclaw-bind')).toEqual({ name: 'MyDevices', params: { tab: 'devices' } });
    expect(tabOf('agent/cloud-deploy')).toEqual({ name: 'MyDevices', params: { tab: 'devices' } });
    expect(tabOf('agent/wearable-monitor/w1?x=1')).toEqual({ name: 'MyDevices', params: { tab: 'devices' } });
    expect(tabOf('agent/mcp')).toEqual({ name: 'Settings', params: { tab: 'settings' } });
    expect(tabOf('wallet/history/tx1')).toEqual({ name: 'MyWallet', params: { tab: 'wallet' } });
  });

  it('a registered hidden route still wins over the family (D7)', () => {
    expect(fourZoneStateFromLegacyPath('agent/wearable', parser)).toEqual({ routes: [{ name: 'LEGACY', params: { path: 'me/devices/wearable' } }] });
  });

  it('families are real four-zone screens and match on segment boundaries only', () => {
    for (const { destination } of FOUR_ZONE_LEGACY_FAMILY_FALLBACKS) {
      expect(fourZoneTarget(destination.zone, destination.tab)).not.toBe('unavailable');
    }
    expect(fourZoneLegacyFamilyFallback('me/devicesx/1')).toBeNull();
    expect(fourZoneLegacyFamilyFallback('me/devices')).toEqual({ zone: 'my', tab: 'devices' });
  });

  it('prototype names are not redirects', () => {
    for (const p of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(classifyFourZoneLegacyPath(p)).toEqual({ kind: 'legacy', path: p });
      expect(fourZoneStateFromLegacyPath(p, parser)).toEqual(notice('link_unknown'));
    }
  });

  it('an empty path goes straight to the parser (bare scheme keeps the current screen)', () => {
    const legacy = jest.fn(() => undefined);
    expect(classifyFourZoneLegacyPath('')).toBeNull();
    expect(fourZoneStateFromLegacyPath('', legacy)).toBeUndefined();
    expect(legacy).toHaveBeenCalledWith('');
  });

  it('every entry of the legacy table ends somewhere: zone, hidden route or notice', () => {
    for (const p of legacyKeys) {
      const state = fourZoneStateFromLegacyPath(p, parser) as any;
      expect([p, state === undefined]).toEqual([p, false]);
      const last = state.routes[state.routes.length - 1];
      if (last.name === ZONE_UNAVAILABLE_ROUTE) expect(Object.keys(last.params)).toEqual(['reason']);
    }
  });
});

describe('legacy table robustness (all builds)', () => {
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf?x=1'])('%s resolves to a plain string path and never throws', (p) => {
    const resolved = resolveLegacyPath(p);
    expect(typeof resolved).toBe('string');
    expect(resolved).toBe(p);
    expect(typeof resolveLegacyRoute(p)).toBe('string');
  });

  it('real marketplace actions still resolve', () => {
    expect(resolveLegacyPath('buy?resourceId=sk1')).toBe('plaza/pets/skins/sk1');
    expect(resolveLegacyPath('install_skill')).toBe('plaza/skills/install/');
  });
});

describe('wiring (source guards)', () => {
  it('App.tsx resolves every link through resolveFourZoneLinkState; there is no v7 or plain legacy path any more (O-27)', () => {
    const block = app.slice(app.indexOf('getStateFromPath: (path: string, options: any) => {'), app.indexOf('  config: {'));
    expect(block).toContain('const state = resolveFourZoneLinkState(path, (legacyPath) => defaultGetStateFromPath(legacyPath, options));');
    expect(block).not.toContain('isMobileV7RouteCandidate');
    expect(block).not.toContain('resolveLegacyPath(path)');
    expect(block).not.toContain('isFourZoneBuild');
  });
  it('the old agent-first and onboarding links open the retired notice, never a route that is not registered (O-27)', () => {
    for (const link of ['agents', 'agents/a-1/soul-core', 'actions', 'actions/new', 'creation', 'creation/feed', 'agent/companion', 'destination-error', 'invitation-gate', 'onboarding/deploy', 'onboarding/social/i-1']) {
      expect([link, resolveFourZoneLinkState(link, parser)]).toEqual([link, notice('link_retired')]);
    }
    expect(app).not.toMatch(/InvitationGate: 'invitation-gate'|DeploySelect: 'onboarding\/deploy'|AgentHome: 'agents'/);
  });
  it('App.tsx logs links and routes only in the Maestro E2E build, without the link text', () => {
    expect(app).toMatch(/\.\.\.\(isMaestroE2E\s+\? \{ filter: \(\) => \{ console\.log\('\[maestro-e2e\] link received'\); return true; \} \}\s+: \{\}\)/);
    expect(app).toMatch(/if \(isMaestroE2E\) console\.log\('\[maestro-e2e\] link resolved to', describeLinkState\(state as any\)\);/);
    expect(app).toMatch(/onStateChange=\{isMaestroE2E \? \(state\) => console\.log\('\[maestro-e2e\] route', describeLinkState\(state as any\)\) : undefined\}/);
    expect(app).not.toMatch(/console\.log\([^)]*\bpath\b/);
  });

  it('the notice screen shows a fixed reason code only', () => {
    const screen = fs.readFileSync(path.join(ROOT, 'src', 'screens', 'four-zone', 'ZoneUnavailableScreen.tsx'), 'utf8');
    expect(screen).toMatch(/isFourZoneLinkNoticeReason\(route\.params\?\.reason\)/);
    expect(screen).toMatch(/testID="zone-link-notice-screen"/);
    expect(screen).not.toMatch(/route\.params\?\.(url|path|link)/);
  });
});

describe('O-22 (1.5.4): merged pages, every old link still opens the right page (M0 build)', () => {
  const page = (p: string) => {
    const state = resolveFourZoneLinkState(p, parser) as any;
    if (state.routes[state.routes.length - 1].name === ZONE_UNAVAILABLE_ROUTE) return state.routes[state.routes.length - 1].params?.reason;
    if (state.routes[0].name === 'LEGACY') return `legacy:${state.routes[0].params.path}`;
    const tab = state.routes[0].state.routes[0];
    return `${tab.name}>${tab.state.routes.map((r: { name: string }) => r.name).join('>')}`;
  };

  it.each([
    // two order pages → 分身 → 我下的单, with 分身 underneath
    ['me/orders', 'Twin>TwinHome>BuyerOrders'],
    ['/me/orders?x=1', 'Twin>TwinHome>BuyerOrders'],
    // the old account page → 设置与隐私; the old MPC wallet pages → 钱包与预算
    ['me/account', 'My>MyHome>Settings'],
    ['me/wallet/setup', 'My>MyHome>MyWallet'],
    ['me/wallet-setup', 'My>MyHome>MyWallet'],
    ['me/wallet/backup', 'My>MyHome>MyWallet'],
    ['me/wallet-backup', 'My>MyHome>MyWallet'],
    // the old menu itself → 我的
    ['me', 'My>MyHome'],
    // the one notice list and the one scanner (the legacy table rewrites the old paths)
    ['me/notifications', 'legacy:inbox'],
    ['me/scan', 'legacy:scan'],
    ['agent/scan', 'legacy:scan'],
    // retired with nothing in their place
    ['me/promote', 'link_retired'],
    ['me/referral', 'link_retired'],
    ['me/skills', 'link_retired'],
    ['agent/tools', 'link_retired'],
    ['agent/workflow/42', 'link_retired'],
    ['home/pet/skills', 'link_retired'],
    ['me/advanced/social-listener', 'link_retired'],
    ['social/listener', 'link_retired'],
    ['me/social-listener', 'link_retired'],
    ['me/share-card', 'link_retired'],
    // kept: still one page each
    ['me/settings', 'My>MyHome>Settings'],
    ['me/devices/wearable', 'legacy:me/devices/wearable'],
    ['me/advanced/api-keys', 'legacy:me/advanced/api-keys'],
  ])('%s → %s', (link, expected) => {
    expect(page(link)).toBe(expected);
  });

  it('the merged table only names pages that exist: zone tabs with a screen, and 我下的单 in the 分身 stack', () => {
    const merged = FOUR_ZONE_MERGED_LEGACY_LINKS.map(({ to }) => to);
    for (const to of merged) {
      if (to.kind === 'zone') expect(fourZoneTarget(to.destination.zone, to.destination.tab)).not.toBe('unavailable');
    }
    const tabs = fs.readFileSync(path.join(ROOT, 'src', 'navigation', 'four-zone', 'FourZoneTabNavigator.tsx'), 'utf8');
    expect(tabs).toContain('<TwinStack.Screen name="BuyerOrders" component={BuyerOrdersScreen}');
  });

  it('a build without M0 keeps the old pages and their links (D7)', () => {
    const noM0 = legacyLinksWithM0Off();
    for (const link of ['me/orders', 'me/promote', 'me/skills', 'me/wallet/backup', 'me/account']) {
      expect(noM0.classifyFourZoneLegacyPath(link, false)).toEqual({ kind: 'legacy', path: link });
    }
  });

  it('App.tsx: no hidden Me tab in the link table; the old me/... paths open 我的 with its home underneath; the merged ones only outside M0', () => {
    const lf = configBlock.replace(/\r\n/g, '\n');
    expect(lf).not.toMatch(/\n\s{10}Me: \{/);
    expect(lf).toContain("My: {\n            initialRouteName: 'MyHome',");
    const gated = configBlock.slice(configBlock.indexOf('...(MOBILE_M0_ENABLED'), configBlock.indexOf('}),', configBlock.indexOf('...(MOBILE_M0_ENABLED')));
    for (const name of ['Profile', 'Account', 'ReferralDashboard', 'WalletSetup', 'WalletBackup', 'NotificationCenter', 'MySkills', 'MyOrders', 'SocialListener', 'Scan']) {
      expect([name, gated.includes(`${name}: '`)]).toEqual([name, true]);
      expect([name, (configBlock.match(new RegExp(`\\b${name}: 'me`, 'g')) ?? []).length]).toEqual([name, 1]);
    }
  });
});

describe('resolveFourZoneLinkState (App.tsx getStateFromPath, four-zone build)', () => {
  it('a zone link wins and the legacy parser is not asked', () => {
    const legacy = jest.fn(parser);
    const state = resolveFourZoneLinkState('my/appearance', legacy) as any;
    expect(state.routes[0].state.routes[0]).toEqual({ name: 'My', state: { routes: [{ name: 'MyHome' }, { name: 'Appearance', params: { tab: 'appearance' } }] } });
    expect(legacy).not.toHaveBeenCalled();
  });
  it('anything else goes through the legacy mapping', () => {
    expect(resolveFourZoneLinkState('discover/predict', parser)).toEqual(notice('link_retired'));
    expect(legacyLinksWithM0Off().resolveFourZoneLinkState('world/map', parser)).toEqual({ routes: [{ name: 'LEGACY', params: { path: 'world/map' } }] });
    expect(resolveFourZoneLinkState('world/map', parser)).toEqual(notice('link_retired'));
    expect(resolveFourZoneLinkState('no/such/place', parser)).toEqual(notice('link_unknown'));
  });
  it('never throws: a parser error (URIError on a bad escape) opens the notice', () => {
    const throwing = () => {
      throw new URIError('URI malformed');
    };
    expect(() => resolveFourZoneLinkState('me/orders/%E0', throwing)).not.toThrow();
    expect(resolveFourZoneLinkState('me/orders/%E0', throwing)).toEqual(notice('link_unknown'));
  });
  it.each(['%', 'my/%E0%A4%A', '/%zz/%', 'matters/pending?ref=%E0'])('malformed zone-looking link %s does not throw', (p) => {
    expect(() => resolveFourZoneLinkState(p, parser)).not.toThrow();
  });
});
