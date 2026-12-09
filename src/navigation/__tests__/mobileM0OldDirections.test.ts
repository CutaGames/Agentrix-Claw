/**
 * M0 (EXPO_PUBLIC_MOBILE_M0=1, brief section 3): the old directions get no entry. Their screens stay in the code base
 * (D7); an M0 build does not register them, hides the buttons that led there and sends their links to the notice.
 * Other builds keep every route. Pure checks plus source guards (RN components cannot render under ts-jest).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  MOBILE_M0_MERGED_ME_SCREENS,
  MOBILE_M0_RETIRED_HIDDEN_TABS,
  MOBILE_M0_RETIRED_ME_SCREENS,
  mobileM0Registers,
  mobileM0RetiresNotification,
} from '../../services/mobileM0';
import { classifyFourZoneLegacyPath, isMobileM0RetiredCanonicalPath } from '../four-zone/fourZoneLegacyLinks';
import { FOUR_ZONE_STACK_SCREENS } from '../four-zone/fourZoneRoutes';

const SRC = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

describe('which routes an M0 build registers', () => {
  it('other builds register everything', () => {
    for (const route of [...MOBILE_M0_RETIRED_HIDDEN_TABS, ...MOBILE_M0_RETIRED_ME_SCREENS, 'MyHome']) {
      expect(mobileM0Registers(route, false)).toBe(true);
    }
  });

  it('an M0 build drops World, Plaza, AXP, pet earnings, the digest and the pet screens', () => {
    for (const route of [...MOBILE_M0_RETIRED_HIDDEN_TABS, ...MOBILE_M0_RETIRED_ME_SCREENS]) {
      expect([route, mobileM0Registers(route, true)]).toEqual([route, false]);
    }
  });

  it('keeps every 我的 screen the four-zone IA lands on and the chat tab', () => {
    for (const route of [...FOUR_ZONE_STACK_SCREENS.My, 'Summon', 'MemoryManagement', 'WearableHub', 'ApiKeys', 'LocalAiModel']) {
      expect([route, mobileM0Registers(route, true)]).toEqual([route, true]);
    }
  });

  it('O-22: an M0 build drops the old 我的 menu, the pages only it opened and the second copies; other builds keep them', () => {
    expect([...MOBILE_M0_MERGED_ME_SCREENS].sort()).toEqual(
      ['Account', 'MyOrders', 'MySkills', 'NotificationCenter', 'Profile', 'ReferralDashboard', 'Scan', 'SocialListener', 'WalletBackup', 'WalletSetup'],
    );
    for (const route of MOBILE_M0_MERGED_ME_SCREENS) {
      expect([route, mobileM0Registers(route, true)]).toEqual([route, false]);
      expect([route, mobileM0Registers(route, false)]).toEqual([route, true]);
    }
    // what replaces them is registered in every M0 build
    for (const route of ['MyHome', 'Settings', 'MyWallet', 'BuyerOrders']) expect(mobileM0Registers(route, true)).toBe(true);
  });

  it('airdrop notifications open nothing in an M0 build', () => {
    expect(mobileM0RetiresNotification('airdrop_available', true)).toBe(true);
    expect(mobileM0RetiresNotification('airdrop_claimed', true)).toBe(true);
    expect(mobileM0RetiresNotification('airdrop_claimed', false)).toBe(false);
    expect(mobileM0RetiresNotification('payment_received', true)).toBe(false);
  });
});

describe('old links in an M0 build', () => {
  it.each([
    ['pet/wardrobe', 'me/pet/wardrobe'],
    ['pet/skin-marketplace', 'me/pet/skins'],
    ['market/skill/abc', 'plaza/skills/abc'],
    ['discover/marketplace', 'plaza/skills'],
    ['world/map', 'world/map'],
    ['world/create/text', 'world/create/text'],
    ['me/axp', 'me/axp'],
  ])('%s opens the notice (old route %s is not registered)', (p) => {
    expect(classifyFourZoneLegacyPath(p, true)).toEqual({ kind: 'notice', reason: 'link_retired' });
  });

  it('the same links still open their hidden route in other builds (D7)', () => {
    expect(classifyFourZoneLegacyPath('market/skill/abc', false)).toEqual({ kind: 'legacy', path: 'plaza/skills/abc' });
    expect(classifyFourZoneLegacyPath('pet/wardrobe', false)?.kind).toBe('legacy');
  });

  it('redirects win: world opens 伙伴, the old memory link opens 我的 → 身份, settings stay', () => {
    expect(classifyFourZoneLegacyPath('world', true)).toEqual({ kind: 'zone', destination: { zone: 'companion', tab: 'chat' } });
    expect(classifyFourZoneLegacyPath('agent/memory', true)).toEqual({ kind: 'zone', destination: { zone: 'my', tab: 'identity' } });
    expect(classifyFourZoneLegacyPath('me/settings', true)).toEqual({ kind: 'zone', destination: { zone: 'my', tab: 'settings' } });
  });

  it('matches on segment boundaries only', () => {
    expect(isMobileM0RetiredCanonicalPath('plaza')).toBe(true);
    expect(isMobileM0RetiredCanonicalPath('plazas')).toBe(false);
    expect(isMobileM0RetiredCanonicalPath('me/pet/memory')).toBe(false);
    expect(isMobileM0RetiredCanonicalPath('me/devices/wearable')).toBe(false);
  });
});

describe('source guards', () => {
  const tabs = read('navigation/four-zone/FourZoneTabNavigator.tsx');
  const me = read('navigation/MeStackNavigator.tsx');

  it('World and Plaza are registered only outside M0; Summon always; no hidden Me tab (O-22: one 我的 stack)', () => {
    expect(tabs).toMatch(/mobileM0Registers\('World'\) \? <Tab\.Screen name="World"/);
    expect(tabs).toMatch(/mobileM0Registers\('Plaza'\) \? <Tab\.Screen name="Plaza"/);
    expect(tabs).toMatch(/\n\s*<Tab\.Screen name="Summon"/);
    expect(tabs).not.toContain('name="Me"');
    expect(tabs).not.toContain('component={MeStackNavigator}');
    expect(tabs.match(/<MeStackNavigator/g)).toHaveLength(1);
    expect(tabs).toContain('return <MeStackNavigator initialRouteName="MyHome" />;');
  });

  /** The `{MOBILE_M0_ENABLED ? null : (` … `)}` blocks of MeStackNavigator, as [start, end] offsets. */
  const gates = (): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (let at = me.indexOf('{MOBILE_M0_ENABLED ? null : ('); at >= 0; at = me.indexOf('{MOBILE_M0_ENABLED ? null : (', at + 1)) {
      out.push([at, me.indexOf(')}', at)]);
    }
    return out;
  };

  it('every retired and every merged Me screen sits inside an M0 gate, registered once', () => {
    expect(gates().length).toBe(2);
    for (const screen of [...MOBILE_M0_RETIRED_ME_SCREENS, ...MOBILE_M0_MERGED_ME_SCREENS]) {
      const at = me.indexOf(`name="${screen}"`);
      expect([screen, gates().some(([start, end]) => at > start && at < end)]).toEqual([screen, true]);
      expect(me.split(`name="${screen}"`).length - 1).toBe(1);
    }
  });

  it('O-22: no old call opens the hidden Me tab; the pages that fell back to the old menu fall back to 我的', () => {
    const sources = ['components/summon/LlmBudgetBar.tsx', 'screens/aeon/AeonMarketScreen.tsx', 'screens/market/MarketplaceScreen.tsx', 'screens/world/WorldCharacterCardScreen.tsx'];
    for (const file of sources) {
      expect([file, /navigate\('Me'/.test(read(file))]).toEqual([file, false]);
      expect(read(file)).toMatch(/navigate\('My', \{ screen: [^}]*initial: false \}\)/);
    }
    for (const file of ['screens/soul-core/SoulCoreViewScreen.tsx', 'screens/agent/AgentOwnWalletScreen.tsx', 'navigation/MeStackNavigator.tsx']) {
      expect([file, read(file).includes("navigation.navigate('Profile')")]).toEqual([file, false]);
      expect(read(file)).toContain("navigation.navigate('MyHome')");
    }
  });

  it('the buttons into AXP and pet earnings, and the airdrop notification, follow the same switch', () => {
    const profile = read('screens/me/ProfileScreen.tsx');
    expect(profile).toMatch(/mobileM0Registers\('AxpCenter'\) \? \(\s*<Pressable/);
    expect(profile).toMatch(/mobileM0Registers\('PetEarnings'\) \? \(\s*<MenuItem/);
    expect(profile).toMatch(/enabled: mobileM0Registers\('AxpCenter'\)/);
    expect(read('services/notifications.ts')).toMatch(/if \(mobileM0RetiresNotification\(data\.type\)\) return;/);
  });
});
