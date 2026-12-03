/**
 * release-1203 polish-m2: entries an M0 build still shows that would call an old-direction route the backend closes
 * under LEGACY_DIRECTIONS_API_DISABLED_V1. With M0 on they are not shown and not called; with M0 off every one behaves
 * as before. Revoking an on-chain mandate stays in every build. Runtime checks where the code is plain TypeScript,
 * source guards for the screens (RN components cannot render under ts-jest).
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const apiFetch = jest.fn() as jest.MockedFunction<(p: string, options?: RequestInit) => Promise<any>>;
const listSkins = jest.fn() as jest.MockedFunction<() => Promise<any[]>>;
const activateSkin = jest.fn() as jest.MockedFunction<(id: string) => Promise<any>>;
const getPetState = jest.fn() as jest.MockedFunction<() => Promise<any>>;
const fetchAxpBalance = jest.fn() as jest.MockedFunction<() => Promise<any>>;
const getMyInstances = jest.fn() as jest.MockedFunction<() => Promise<any[]>>;
const getRelayStatus = jest.fn() as jest.MockedFunction<(id: string) => Promise<any>>;
const listMyPlots = jest.fn() as jest.MockedFunction<() => Promise<any[]>>;

jest.mock('../api', () => ({ apiFetch: (p: string, options?: RequestInit) => apiFetch(p, options) }));
jest.mock('../mobilePetSdk', () => ({
  listSkins: () => listSkins(),
  activateSkin: (id: string) => activateSkin(id),
  getPetState: () => getPetState(),
}));
jest.mock('../axp.api', () => ({ fetchAxpBalance: () => fetchAxpBalance() }));
jest.mock('../openclaw.service', () => ({
  getMyInstances: () => getMyInstances(),
  getRelayStatus: (id: string) => getRelayStatus(id),
}));
jest.mock('../aeon/aeonApi', () => ({ listMyPlots: () => listMyPlots() }));
jest.mock('../referralAttribution', () => ({ captureRefFromUrl: async () => undefined }));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Linking: { addEventListener: () => ({ remove: () => undefined }), getInitialURL: async () => null },
}));

import {
  MOBILE_M0_RETIRED_ENTRIES,
  MOBILE_M0_RETIRED_FEATURE_TEXT,
  mobileM0KeepsEntry,
} from '../mobileM0';
import { installDefaultIntentHandlers } from '../intents/defaultIntentHandlers';
import { dispatchIntent } from '../intents/intentBridge';
import { fetchPetDetailData } from '../petDetail.api';
import { fetchExternalFacts } from '../../components/onboarding/externalFacts';

const SRC = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8').replace(/\r\n/g, '\n');

beforeEach(() => {
  for (const fn of [apiFetch, listSkins, activateSkin, getPetState, fetchAxpBalance, getMyInstances, getRelayStatus, listMyPlots]) fn.mockReset();
  apiFetch.mockResolvedValue({});
  listSkins.mockResolvedValue([{ id: 'skin-1', display_name: 'Cat Girl', format: 'png' }]);
  activateSkin.mockResolvedValue({ intimacy_level: 2 });
  fetchAxpBalance.mockResolvedValue({ balance: 0 });
  getMyInstances.mockResolvedValue([]);
  listMyPlots.mockResolvedValue([{ id: 'plot-1' }]);
});

describe('which entries an M0 build keeps', () => {
  it('other builds keep every entry', () => {
    for (const entry of MOBILE_M0_RETIRED_ENTRIES) expect([entry, mobileM0KeepsEntry(entry, false)]).toEqual([entry, true]);
  });

  it('an M0 build keeps none of them', () => {
    for (const entry of MOBILE_M0_RETIRED_ENTRIES) expect([entry, mobileM0KeepsEntry(entry, true)]).toEqual([entry, false]);
  });

  it('revoking an on-chain mandate is not on the list', () => {
    expect((MOBILE_M0_RETIRED_ENTRIES as readonly string[]).some((entry) => /revoke/.test(entry))).toBe(false);
  });
});

describe('语音换皮肤', () => {
  it('M0: says the feature is gone and calls nothing', async () => {
    const dispose = installDefaultIntentHandlers(() => null, true);
    try {
      await expect(dispatchIntent('switch-skin', { skinName: 'Cat' })).resolves.toEqual({ ok: false, message: MOBILE_M0_RETIRED_FEATURE_TEXT });
      await expect(dispatchIntent('switch-skin', { skinId: 'skin-1' })).resolves.toEqual({ ok: false, message: '这个功能已下线' });
      expect(listSkins).not.toHaveBeenCalled();
      expect(activateSkin).not.toHaveBeenCalled();
      expect(apiFetch).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it('other builds: looks the skin up and switches it as before', async () => {
    const dispose = installDefaultIntentHandlers(() => null, false);
    try {
      const result = await dispatchIntent('switch-skin', { skinName: 'cat' });
      expect(result).toMatchObject({ ok: true, message: '已切换皮肤', navigatedTo: 'Wardrobe' });
      expect(listSkins).toHaveBeenCalledTimes(1);
      expect(activateSkin).toHaveBeenCalledWith('skin-1');
    } finally {
      dispose();
    }
  });

  // Review LOW-2: these four led to screens an M0 build does not register, yet said 「已打开…」.
  const AWAY_INTENTS: Array<[Parameters<typeof dispatchIntent>[0], Record<string, unknown>, string]> = [
    ['create-pet', { prompt: 'a cat' }, 'PetCreator'],
    ['market-search', { query: 'cat', category: 'skin' }, 'SkinMarketplace'],
    ['start-world-scan', { mode: 'room' }, 'WorldEngineScanner'],
    ['enter-dungeon', { shareCode: 'ABC' }, 'WorldDungeonExplorer'],
  ];

  it('M0: create-pet, market-search, start-world-scan and enter-dungeon say the feature is gone and go nowhere', async () => {
    const navigate = jest.fn();
    const dispose = installDefaultIntentHandlers(() => ({ navigate }) as any, true);
    try {
      for (const [intent, payload] of AWAY_INTENTS) {
        await expect(dispatchIntent(intent, payload)).resolves.toEqual({ ok: false, message: MOBILE_M0_RETIRED_FEATURE_TEXT });
      }
      expect(navigate).not.toHaveBeenCalled();
      expect(apiFetch).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it('other builds: the same four open their screens as before', async () => {
    const navigate = jest.fn();
    const dispose = installDefaultIntentHandlers(() => ({ navigate }) as any, false);
    try {
      for (const [intent, payload, screen] of AWAY_INTENTS) {
        await expect(dispatchIntent(intent, payload)).resolves.toMatchObject({ ok: true, navigatedTo: screen });
      }
      expect(navigate.mock.calls.map((c) => c[0])).toEqual(AWAY_INTENTS.map(([, , screen]) => screen));
    } finally {
      dispose();
    }
  });

  it('M0 leaves the other intents alone', async () => {
    getPetState.mockResolvedValue({ emotion: 'happy', intimacy_level: 3 });
    const dispose = installDefaultIntentHandlers(() => null, true);
    try {
      await expect(dispatchIntent('pet-mood')).resolves.toMatchObject({ ok: true });
    } finally {
      dispose();
    }
  });
});

describe('伙伴宠物详情的皮肤栏', () => {
  it('M0: does not ask for skins', async () => {
    const data = await fetchPetDetailData(true);
    expect(listSkins).not.toHaveBeenCalled();
    expect(data.skins).toEqual([]);
    expect(fetchAxpBalance).toHaveBeenCalledTimes(1);
  });

  it('other builds: asks as before', async () => {
    const data = await fetchPetDetailData(false);
    expect(listSkins).toHaveBeenCalledTimes(1);
    expect(data.skins.map((s) => s.id)).toEqual(['skin-1']);
  });

  it('the sheet draws no skin row in M0', () => {
    const sheet = read('components/companion/PetDetailSheet.tsx');
    expect(sheet).toContain("const skinsShown = mobileM0KeepsEntry('pet_detail_skins');");
    expect(sheet).toContain('const skinPills = skinsShown ? skins.slice(0, 3) : [];');
    expect(sheet).toContain("title={skinsShown ? '🧠 技能 / 皮肤' : '🧠 技能'}");
  });
});

describe('新手引导', () => {
  it('M0: does not ask whether a plot was claimed (v1/aeon)', async () => {
    const facts = await fetchExternalFacts(true);
    expect(listMyPlots).not.toHaveBeenCalled();
    expect(facts.hasClaimedPlot).toBe(false);
  });

  it('other builds: asks as before', async () => {
    const facts = await fetchExternalFacts(false);
    expect(listMyPlots).toHaveBeenCalledTimes(1);
    expect(facts.hasClaimedPlot).toBe(true);
  });

  it('M0 never reaches 安家永曜城, and 诞生 hides 拍一张 / 去市场选', () => {
    expect(read('components/onboarding/SoulBirthHost.tsx')).toContain('resolveCurrentStep(firstRunCompleted(completed))');
    const birth = read('components/onboarding/steps/BirthStep.tsx');
    expect(birth).toContain("const AWAY_SHOWN = mobileM0KeepsEntry('onboarding_birth_away');");
    const gate = birth.indexOf('{AWAY_SHOWN ? (');
    expect(gate).toBeGreaterThan(0);
    const end = birth.indexOf(') : null}', gate);
    for (const handler of ['onPress={handleCameraGenerate}', 'onPress={handleGoMarket}']) {
      const at = birth.indexOf(handler);
      expect([handler, at > gate && at < end]).toEqual([handler, true]);
    }
    expect(birth.indexOf('onPress={handleSwitchBuiltin}')).toBeLessThan(gate);
  });
});

describe('screens (source guards)', () => {
  it('扫描页: M0 has QR pairing only and does not list pet tasks', () => {
    const scan = read('screens/me/ScanScreen.tsx');
    expect(scan).toContain("const PET_SCAN_SHOWN = mobileM0KeepsEntry('scan_pet_mode');");
    expect(scan).toMatch(/\{PET_SCAN_SHOWN \? \(\n\s*<View style=\{styles\.modeSwitch\}>/);
    expect(scan).toContain("{PET_SCAN_SHOWN && mode === 'pet' ? (");
    expect(scan).toMatch(/React\.useEffect\(\(\) => \{\n\s*if \(!PET_SCAN_SHOWN\) return undefined;\n\s*let cancelled = false;\n\s*listPetTasks\(8\)/);
    expect(scan).toContain("useState<ScreenMode>('qr')");
  });

  it('链上授权: M0 has no 新增授权; revoke and the record stay in every build', () => {
    const auth = read('screens/me/OnchainAuthScreen.tsx');
    expect(auth).toContain("const CREATE_SHOWN = mobileM0KeepsEntry('onchain_mandate_create');");
    expect(auth).toMatch(/\{CREATE_SHOWN \? \(\n\s*<TouchableOpacity style=\{styles\.addBtn\} onPress=\{\(\) => setModalOpen\(true\)\}>/);
    expect(auth).toContain('<Modal visible={CREATE_SHOWN && modalOpen}');
    expect(auth).toContain('if (!CREATE_SHOWN) return;');
    expect(auth.split('setModalOpen(true)').length - 1).toBe(1);
    // Revoke is not behind the switch.
    expect(auth).toContain("const canRevoke = mandate.status === 'active';");
    expect(auth).toContain('await revokeOnchainMandate(m.id);');
    const card = auth.slice(auth.indexOf('function MandateCard('));
    expect(card).not.toContain('CREATE_SHOWN');
    expect(auth).toContain("queryFn: () => fetchOnchainActions(20),");
  });

  it('授权中心 creates nothing: it only reads the overview', () => {
    const plane = read('screens/me/SovereigntyControlPlaneScreen.tsx');
    expect(plane).not.toMatch(/createOnchainMandate/);
  });

  it('赌球卡片: M0 shows no 下注 and no composer; cash-out stays', () => {
    const lsm = read('components/lsm/LsmCards.tsx');
    expect(lsm).toContain("const BET_SHOWN = mobileM0KeepsEntry('lsm_order');");
    const gate = lsm.indexOf('{BET_SHOWN ? (');
    const at = lsm.indexOf('onPress={() => setComposerMarket(m)}');
    expect(gate).toBeGreaterThan(0);
    expect(at).toBeGreaterThan(gate);
    expect(at).toBeLessThan(lsm.indexOf(') : null}', gate));
    expect(lsm).toContain('{BET_SHOWN && composerMarket ? (');
    expect(lsm.split('setComposerMarket(m)').length - 1).toBe(1);
    expect(lsm).toContain('onPress={() => onCashOut(o.id)}');
  });
});
