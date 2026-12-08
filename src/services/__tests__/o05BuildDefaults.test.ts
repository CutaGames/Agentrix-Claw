/**
 * O-05 (12-06 inventory, E335; phone 1.5.3): a build or a bundle that sets no switch must still be what users have,
 * and the app takes no OTA bundle until a CI job can publish one with the release-film switches.
 *
 * Before 1.5.3 the four-zone IA and M0 were off unless the build set them and the app checked for an OTA on every
 * launch, so one `eas update` without the release-film env would have sent every user back to the old
 * 世界 / 召唤 / 集市 / 我 tabs. Runtimes 1.5.1 and 1.5.2 still check on launch: never publish an OTA for them.
 */
import { describe, it, expect, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { onUnlessSwitchedOff } from '../buildSwitchDefaults';

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() }, Platform: { OS: 'android' } }), { virtual: true });
const mockUpdates = { checkForUpdateAsync: jest.fn(), fetchUpdateAsync: jest.fn(), reloadAsync: jest.fn() };
jest.mock('expo-updates', () => mockUpdates, { virtual: true });

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('O-05: the build default is the four-zone IA with M0', () => {
  it('a switch is on unless it says 0 or false', () => {
    for (const v of [undefined, '', '1', 'true', 1, null]) expect(onUnlessSwitchedOff(v)).toBe(true);
    for (const v of ['0', 'false']) expect(onUnlessSwitchedOff(v)).toBe(false);
  });

  it('with no EXPO_PUBLIC_* switch at all, the navigator flag and M0 are on', () => {
    const saved = { four: process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA, m0: process.env.EXPO_PUBLIC_MOBILE_M0 };
    delete process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
    delete process.env.EXPO_PUBLIC_MOBILE_M0;
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const flags = require('../mobileV6FeatureFlags') as typeof import('../mobileV6FeatureFlags');
        expect(flags.configureMobileV6FeatureFlagsFromEnvironment()['mobile.four_zone_ia']).toBe(true);
        flags.resetMobileV6FeatureFlags();
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        expect((require('../mobileM0') as typeof import('../mobileM0')).MOBILE_M0_ENABLED).toBe(true);
      });
      process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = '0';
      process.env.EXPO_PUBLIC_MOBILE_M0 = '0';
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const flags = require('../mobileV6FeatureFlags') as typeof import('../mobileV6FeatureFlags');
        expect(flags.configureMobileV6FeatureFlagsFromEnvironment()['mobile.four_zone_ia']).toBe(false);
        flags.resetMobileV6FeatureFlags();
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        expect((require('../mobileM0') as typeof import('../mobileM0')).MOBILE_M0_ENABLED).toBe(false);
      });
    } finally {
      if (saved.four === undefined) delete process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
      else process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = saved.four;
      if (saved.m0 === undefined) delete process.env.EXPO_PUBLIC_MOBILE_M0;
      else process.env.EXPO_PUBLIC_MOBILE_M0 = saved.m0;
    }
  });

  it('App.tsx and the theme read the four-zone switch the same way as the navigator', () => {
    expect(read('App.tsx')).toContain('const isFourZoneBuild = onUnlessSwitchedOff(process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA);');
    expect(read('src/theme/colors.ts')).toContain('const tokenThemed = onUnlessSwitchedOff(process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA);');
    expect(read('src/services/mobileM0.ts')).toContain('export const MOBILE_M0_ENABLED = mobileM0Enabled(process.env.EXPO_PUBLIC_MOBILE_M0);');
  });

  it('CI never leaves the four-zone IA or M0 empty: baselines say 0 for both, every ref outside the film says 0 for M0', () => {
    const yml = read('.github/workflows/build-apk.yml');
    expect(yml).toMatch(/^ {6}EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: \$\{\{ !startsWith\(github\.ref_name, 'build\/mobile-baseline-'\) && '1' \|\| '0' \}\}\r?$/m);
    expect(yml).toMatch(/^ {6}EXPO_PUBLIC_MOBILE_M0: \$\{\{ \(startsWith\(github\.ref_name, 'build\/mobile-four-zone-staging-'\) \|\| startsWith\(github\.ref_name, 'build\/mobile-release-film-'\)\) && '1' \|\| '0' \}\}\r?$/m);
  });
});

describe('O-05: no OTA bundle until a CI job publishes it with the release-film switches', () => {
  it('the binary never checks by itself (app.json and the committed Android manifest)', () => {
    const expo = JSON.parse(read('app.json')).expo;
    expect(expo.updates.checkAutomatically).toBe('NEVER');
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain(
      '<meta-data android:name="expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH" android:value="NEVER"/>',
    );
  });

  it('App.tsx does not check on launch or on coming back', () => {
    const app = read('App.tsx');
    expect(app).not.toMatch(/from '\.\/src\/services\/appUpdate\.service'/);
    for (const call of ['checkAndPromptUpdate(', 'silentBackgroundUpdate(', 'checkForUpdateAsync(', 'fetchUpdateAsync(']) expect(app).not.toContain(call);
  });

  it('every update call in the service refuses while OTA is off', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const svc = require('../appUpdate.service') as typeof import('../appUpdate.service');
    expect(svc.OTA_UPDATES_ALLOWED).toBe(false);
    expect(await svc.checkForUpdate()).toEqual({ available: false, error: 'OTA updates are off in this build (O-05)' });
    expect(await svc.downloadAndApplyUpdate()).toBe(false);
    await svc.silentBackgroundUpdate();
    await svc.checkAndPromptUpdate();
    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });

  it('no script or workflow publishes an OTA', () => {
    const pkg = JSON.parse(read('package.json'));
    for (const script of Object.values<string>(pkg.scripts ?? {})) expect(script).not.toMatch(/eas(-cli)?\s+update|expo\s+publish/);
    const dir = path.join(ROOT, '.github', 'workflows');
    for (const name of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');
      expect([name, /eas(-cli)?\s+update|expo\s+publish/.test(text)]).toEqual([name, false]);
    }
  });
});
