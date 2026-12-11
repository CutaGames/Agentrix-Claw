/**
 * Release version guard (I-014 / E36, REQ-mobile-014, REQ-release-025).
 *
 * The next phone release is 1.5.6 / versionCode 19 (C-121, 12-11: the share improvements of E362 with a new native
 * module, expo-media-library, so a new runtimeVersion; E372). 1.5.5 / 18 is on the download page since 12-10 (E354,
 * Android only). 1.5.4 / 17 is the formal package from 12-09 (E347) and on TestFlight as iOS build 19; 1.5.3 / 16
 * was before it (E338, iOS build 18), 1.5.2 / 15 before that (E334, iOS build 17), 1.5.1 / 14 before that (E324, iOS
 * build 15), 1.5.0 / 13 before that (E318, iOS build 14). 1.4.5 / 10 is taken by the staging previews 559 to 566 on test phones, and
 * 1.4.6 / 11 and 1.4.7 / 12 by the formal builds 549 (11-11) and 550 (11-15) handed to the owner from
 * another branch line (aapt read on previews/mobile, 12-05); a first 1.5.0 / 11 (Claw run 47483695052,
 * on the download page 12-05 05:53Z) was replaced by 13.
 * Earlier numbers taken: 1.4.1 / 6 (preview), 1.4.2 / 7
 * (formal-signing check build 545), 1.4.3 / 8 (owner test build 546, not on the
 * download page), 1.4.4 / 9 (L9 package 3 preview already handed to the owner).
 * versionCode only goes up: builds
 * already on phones are 1.1.0 / 1 (download page before 上线 2), 1.2.0 / 2
 * (factory APK), the 1.3.0 / 3 four-zone preview (CI build 528, debug-signed),
 * 1.3.0 / 4 (上线 2, on the download page since 09-29, L2 §11 B8) and
 * 1.4.0 / 5 (上线 3 candidate, build 537, on owner test phones), and Android
 * refuses to install a lower code over a higher one. The five places a version lives must agree, as in the 1.2.0
 * release (f75f9ed3): CI runs `expo prebuild` without `--clean`, so the
 * checked-in build.gradle has to match app.json too. `runtimeVersion` moves
 * with the version so an OTA published for an older binary never lands on
 * this one (expo-updates is on).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const expo = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;
const gradle = fs.readFileSync(path.join(ROOT, 'android', 'app', 'build.gradle'), 'utf8');

const SHIPPED_VERSION_CODES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

describe('release version', () => {
  it('我的 → 设置与隐私 shows the app\'s own version, not a fixed string (owner checklist step 1)', () => {
    const settings = fs.readFileSync(path.join(ROOT, 'src', 'screens', 'me', 'ClawSettingsScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(settings).toContain('Constants.expoConfig?.version');
    // The 应用版本 item, up to its closing brace (REQ-mobile-089 made it several lines: an update offer
    // is shown after the installed version, never instead of it).
    const at = settings.indexOf("id: 'version'");
    expect(at).toBeGreaterThan(0);
    const item = settings.slice(at, settings.indexOf('\n        },', at));
    expect(item).toContain("appVersion ? `v${appVersion}` : ''");
    expect(item).toContain('`v${appVersion} · ');
    expect(item).not.toMatch(/value: '\d/);
    expect(item).not.toMatch(/`v\d/);
  });
  it('app.json, runtimeVersion, iOS build number and build.gradle agree', () => {
    const code = expo.android.versionCode;
    expect(Number.isInteger(code)).toBe(true);
    expect(expo.runtimeVersion).toBe(expo.version);
    expect(expo.ios.buildNumber).toBe(String(code));
    expect(gradle).toMatch(new RegExp(`\\bversionCode ${code}\\b`));
    expect(gradle).toMatch(new RegExp(`\\bversionName "${expo.version.replace(/\./g, '\\.')}"`));
    expect(gradle.match(/\bversionCode \d+/g)).toHaveLength(1);
  });

  it('the iOS export-compliance answer is in the binary: no non-exempt encryption (owner, App Store Connect, 12-05)', () => {
    // The owner answered it for 1.5.0 (14) in App Store Connect (usesNonExemptEncryption false); with the key in Info.plist
    // later builds do not stop at "missing export compliance". Changing it is the owner's declaration, not a code choice.
    expect(expo.ios.infoPlist.ITSAppUsesNonExemptEncryption).toBe(false);
  });

  it('versionCode is above every shipped build and the version is plain semver', () => {
    expect(expo.android.versionCode).toBeGreaterThan(Math.max(...SHIPPED_VERSION_CODES));
    expect(expo.android.versionCode).toBeGreaterThanOrEqual(10);
    expect(expo.version).toMatch(/^\d+\.\d+\.\d+$/);
    const [major, minor] = expo.version.split('.').map(Number);
    // 1.4.0 is on phones with runtimeVersion 1.4.0; a new binary needs a new runtimeVersion so no
    // 1.4.0 OTA can land on it (and the reverse). runtimeVersion equals the version (test above).
    expect(major * 10000 + minor * 100 + Number(expo.version.split('.')[2])).toBeGreaterThanOrEqual(10405);
  });
});
