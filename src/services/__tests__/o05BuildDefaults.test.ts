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

  it('with no EXPO_PUBLIC_* switch at all, M0 is on; only an explicit 0 turns it off', () => {
    const saved = { m0: process.env.EXPO_PUBLIC_MOBILE_M0 };
    delete process.env.EXPO_PUBLIC_MOBILE_M0;
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        expect((require('../mobileM0') as typeof import('../mobileM0')).MOBILE_M0_ENABLED).toBe(true);
      });
      process.env.EXPO_PUBLIC_MOBILE_M0 = '0';
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        expect((require('../mobileM0') as typeof import('../mobileM0')).MOBILE_M0_ENABLED).toBe(false);
      });
    } finally {
      if (saved.m0 === undefined) delete process.env.EXPO_PUBLIC_MOBILE_M0;
      else process.env.EXPO_PUBLIC_MOBILE_M0 = saved.m0;
    }
  });

  it('O-27 (1.5.4): no switch can bring the old navigators back, whatever a build or bundle sets', () => {
    const saved = { four: process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA, first: process.env.EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA };
    process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = '0';
    process.env.EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA = '1';
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const flags = require('../mobileV6FeatureFlags') as typeof import('../mobileV6FeatureFlags');
        const snapshot = flags.configureMobileV6FeatureFlagsFromEnvironment();
        expect(snapshot).not.toHaveProperty('mobile.four_zone_ia');
        expect(snapshot).not.toHaveProperty('mobile.agent_first_ia');
        flags.resetMobileV6FeatureFlags();
      });
    } finally {
      if (saved.four === undefined) delete process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
      else process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = saved.four;
      if (saved.first === undefined) delete process.env.EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA;
      else process.env.EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA = saved.first;
    }
    for (const file of ['App.tsx', 'src/theme/colors.ts', 'src/navigation/MainTabNavigator.tsx', 'src/services/mobileV6FeatureFlags.ts']) {
      expect([file, read(file).includes('EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA')]).toEqual([file, false]);
      expect([file, read(file).includes('EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA')]).toEqual([file, false]);
    }
    expect(read('src/services/mobileM0.ts')).toContain('export const MOBILE_M0_ENABLED = mobileM0Enabled(process.env.EXPO_PUBLIC_MOBILE_M0);');
  });

  it('CI never leaves M0 empty (every ref outside the film says 0) and sets no navigator switch (O-27)', () => {
    const yml = read('.github/workflows/build-apk.yml');
    expect(yml).not.toMatch(/^\s+EXPO_PUBLIC_MOBILE_(FOUR_ZONE|AGENT_FIRST)_IA:/m);
    expect(yml).not.toMatch(/^\s+MOBILE_FOUR_ZONE_IA:/m);
    expect(yml).not.toContain('Four-zone IA version guard');
    expect(yml).toContain('mapfile -t ALL_FLOWS < <(find .maestro/four-zone -maxdepth 1');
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

  it('no script or workflow publishes an OTA except the manual, guarded mobile-ota.yml (O-05 ②, 1.5.4)', () => {
    const publishes = /eas(-cli)?(@[\w.^~-]+)?\s+update|expo\s+publish/;
    const pkg = JSON.parse(read('package.json'));
    for (const script of Object.values<string>(pkg.scripts ?? {})) expect(script).not.toMatch(publishes);
    const dir = path.join(ROOT, '.github', 'workflows');
    for (const name of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join('\n');
      expect([name, publishes.test(text)]).toEqual([name, name === 'mobile-ota.yml']);
    }
    // That workflow only starts by hand and runs the guard before it exports and again before it publishes.
    const ota = read('.github/workflows/mobile-ota.yml');
    expect(ota).toMatch(/^on:\n {2}workflow_dispatch:\n/m);
    expect(ota.match(/node ops\/mobile-ota\/ota-guard\.mjs /g)?.length).toBe(2);
  });

  // The self-test builds throwaway git repositories. The server gate's container has no git (coord 12-09, gate
  // 57bf23e6-20261209T0137Z: ENOENT spawnSync git), so there this one test is skipped and says so; with git it always runs.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const gitOnPath = (require('child_process') as typeof import('child_process')).spawnSync('git', ['--version']).status === 0;
  if (!gitOnPath) console.warn('o05BuildDefaults: no git on PATH, the OTA guard self-test is skipped here');
  (gitOnPath ? it : it.skip)('the OTA guard self-test passes (refuses 1.5.1, 1.5.2, older runtimes, switch, native and app.json changes)', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { spawnSync } = require('child_process') as typeof import('child_process');
    const run = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'mobile-ota', 'ota-guard.selftest.mjs')], { cwd: ROOT, encoding: 'utf8' });
    expect([run.status, run.stderr.slice(0, 2000)]).toEqual([0, '']);
    expect(run.stdout).toMatch(/ota-guard selftest: \d+ passed/);
  });
});
