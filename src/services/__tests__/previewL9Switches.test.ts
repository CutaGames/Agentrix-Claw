/**
 * C-113 (12-01, backlog D-4, DESK-42): the staging preview APK lacked four switches the formal builds have, so the
 * preview showed less than what ships: the twin fast path, account export, the business export and device assets.
 * They were set only on build/mobile-signing-check-*. They are set on build/mobile-four-zone-staging-* as well now;
 * every other ref (build/mobile-release-*, main, baselines) still leaves them empty, and the build log prints them.
 *
 * The test reads the workflow and works out each switch's value for a ref the way GitHub Actions would, for the
 * one expression shape these lines use (startsWith(github.ref_name, '…') joined by && and ||, then && '1' || '').
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require('js-yaml') as { load: (text: string) => any };

const ROOT = path.resolve(__dirname, '..', '..', '..');
const WORKFLOW = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build-apk.yml'), 'utf8');
const ENV: Record<string, string> = yaml.load(WORKFLOW).jobs.build.env;

const L9 = [
  'EXPO_PUBLIC_TWIN_FAST_PATH_V1_ENABLED',
  'EXPO_PUBLIC_ACCOUNT_EXPORT',
  'EXPO_PUBLIC_ACCOUNT_EXPORT_BUSINESS_V1',
  'EXPO_PUBLIC_DEVICE_ASSETS_ENABLED',
];

/** `${{ <condition> && '1' || '' }}` for one ref; refuses any other shape so the test cannot pass by accident. */
function valueFor(expression: string, ref: string): string {
  const m = /^\$\{\{\s*(.+?)\s*&&\s*'1'\s*\|\|\s*''\s*\}\}$/.exec(String(expression).trim());
  if (!m) throw new Error(`unexpected expression: ${expression}`);
  let condition = m[1];
  condition = condition.replace(/startsWith\(github\.ref_name,\s*'([^']*)'\)/g, (_all, prefix: string) => String(ref.startsWith(prefix)));
  if (!/^[\s()!&|truefals]*$/.test(condition)) throw new Error(`unexpected condition: ${m[1]}`);
  // eslint-disable-next-line no-new-func
  return new Function(`return (${condition});`)() ? '1' : '';
}

describe('the four L9 switches in the APK build', () => {
  const refs: Array<[string, string]> = [
    ['build/mobile-four-zone-staging-20261201-763eca894', '1'],
    ['build/mobile-signing-check-20261201', '1'],
    ['build/mobile-release-1.4.8', ''],
    ['build/mobile-baseline-20261201', ''],
    ['main', ''],
  ];
  for (const name of L9) {
    it(`${name}: on for the staging previews and the signing check, empty everywhere else`, () => {
      expect(ENV[name]).toBeDefined();
      for (const [ref, want] of refs) {
        expect([ref, valueFor(ENV[name], ref)]).toEqual([ref, want]);
      }
    });
  }

  it('the staging switch itself is still only on the previews (same refs as before)', () => {
    expect(valueFor(ENV.EXPO_PUBLIC_STAGING_SWITCH, 'build/mobile-four-zone-staging-x')).toBe('1');
    expect(valueFor(ENV.EXPO_PUBLIC_STAGING_SWITCH, 'build/mobile-signing-check-x')).toBe('');
  });

  it('the build log prints all four on the L9 line', () => {
    const line = WORKFLOW.split(/\r?\n/).find((l) => l.includes('[ci] L9 switches:')) ?? '';
    for (const name of L9) {
      const short = name.replace(/^EXPO_PUBLIC_/, '');
      expect(line).toContain(`${short}='\${${name}:-}'`);
    }
  });
});
