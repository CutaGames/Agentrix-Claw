/**
 * Push on Android (FCM, 1.5.4, coord 12-09): the phone only gets an Expo push token when the package carries the Firebase app
 * config of app.agentrix.claw. The config is not committed: the build job writes it from the repository secret
 * GOOGLE_SERVICES_JSON before `expo prebuild`, which copies it into android/app because app.json names it.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('FCM config for push', () => {
  it('app.json points expo prebuild at google-services.json for the app package', () => {
    const expo = JSON.parse(read('app.json')).expo;
    expect(expo.android.package).toBe('app.agentrix.claw');
    expect(expo.android.googleServicesFile).toBe('./google-services.json');
  });

  it('the file is never committed (ignored at the root and in android/app, not on the mirror list)', () => {
    const ignore = read('.gitignore').split(/\r?\n/);
    expect(ignore).toEqual(expect.arrayContaining(['/google-services.json', '/android/app/google-services.json']));
    const mirror = read('scripts/public-build/mobile_mirror_paths.txt').split(/\r?\n/);
    expect(mirror.filter((l) => /google-services/.test(l))).toEqual([]);
  });

  it('the build job writes it from the secret before prebuild, checks the package, and stops when it is missing', () => {
    const yml = read('.github/workflows/build-apk.yml');
    const write = yml.indexOf('- name: Firebase config for push (FCM)');
    const prebuild = yml.indexOf('- name: Expo prebuild');
    const verify = yml.indexOf('- name: Verify the FCM config is in the Android project');
    expect(write).toBeGreaterThan(0);
    expect(write).toBeLessThan(prebuild);
    expect(verify).toBeGreaterThan(prebuild);
    const step = yml.slice(write, prebuild);
    expect(step).toContain('GOOGLE_SERVICES_JSON: ${{ secrets.GOOGLE_SERVICES_JSON }}');
    expect(step).toMatch(/if \[ -z "\$GOOGLE_SERVICES_JSON" \]; then[\s\S]*exit 1/);
    expect(step).toContain("includes('app.agentrix.claw')");
    // The step never prints the file.
    expect(step).not.toMatch(/cat google-services\.json|echo "\$GOOGLE_SERVICES_JSON"/);
  });
});
