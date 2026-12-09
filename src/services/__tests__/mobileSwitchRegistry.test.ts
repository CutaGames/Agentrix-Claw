/**
 * O-29 (1.5.4): the phone's switch registry (src/config/mobileSwitches.ts) against the code and the workflow.
 *
 * - Every `process.env.EXPO_PUBLIC_*` the app code reads (src/ without tests and mocks, App.tsx) has a row, and every
 *   row is read somewhere.
 * - Every read uses its row's reading: a 'switch' or 'test' row is on only for exactly '1'; a 'default-on' row is off
 *   only for '0' or 'false'. A read passes when it compares with '1' itself, hands the value to a helper whose return
 *   is such a comparison, or fills an `env` object whose function compares `env.NAME === '1'`.
 * - `release` / `staging` are what .github/workflows/build-apk.yml gives build/mobile-release-film-* and
 *   build/mobile-four-zone-staging-* (evaluated with ops/ios-release/release-film-env.mjs, as the iOS build does), and
 *   the workflow sets no name the registry does not know.
 * - No ref the workflow knows ever sets a switch to anything but '1', '0' or '' (so reading only '1' as on, O-29,
 *   gives every CI build the result it had before 1.5.4, when two readers also took 'true').
 */
import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { MOBILE_SWITCHES, type MobileSwitchEntry } from '../../config/mobileSwitches';
import { readNavF4Probe } from '../../navigation/navF4Probe';
import { onUnlessSwitchedOff, switchedOn } from '../buildSwitchDefaults';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const READ = /process\.env\.(EXPO_PUBLIC_[A-Z0-9_]+)/g;

function appFiles(): string[] {
  const out = [path.join(ROOT, 'App.tsx')];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== '__tests__' && entry.name !== '__mocks__') walk(p);
      } else if (/\.(ts|tsx|js)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
        out.push(p);
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  return out;
}

interface Read { name: string; file: string; line: number; before: string; after: string; text: string }

const FILES = appFiles();
const TEXT = new Map(FILES.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const READS: Read[] = [];
for (const [file, text] of TEXT) {
  for (const m of text.matchAll(READ)) {
    const at = m.index as number;
    const lineStart = text.lastIndexOf('\n', at) + 1;
    const lineEnd = text.indexOf('\n', at);
    READS.push({
      name: m[1],
      file: path.relative(ROOT, file),
      line: text.slice(0, at).split('\n').length,
      before: text.slice(lineStart, at),
      after: text.slice(at + m[0].length, lineEnd < 0 ? undefined : lineEnd),
      text,
    });
  }
}

const BY_NAME = new Map<string, MobileSwitchEntry>(MOBILE_SWITCHES.map((e) => [e.name, e]));

// Helper definitions in the app and in shared/: name → the expression of its first `return`.
const HELPERS = new Map<string, string>();
const sharedFiles: string[] = [];
const walkShared = (dir: string) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') walkShared(p);
    } else if (/\.ts$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) sharedFiles.push(p);
  }
};
walkShared(path.join(ROOT, 'shared'));
for (const file of [...FILES, ...sharedFiles]) {
  const text = TEXT.get(file) ?? fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/function (\w+)\(([^)]*)\)[^{]*\{\s*return ([^;]+);/g)) {
    if (!HELPERS.has(m[1])) HELPERS.set(m[1], m[3].replace(/\s+/g, ' ').trim());
  }
}

const ONE_ONLY = [
  /^\w+ === '1'$/, // value === '1'
  /^\w+ && \w+ === '1'$/, // passEnabled && value === '1'
  /^\w+ === '1' && \w+ === '1'$/, // telegram === '1' && group === '1'
];
const OFF_ONLY = /^!\(\w+ === '0' \|\| \w+ === 'false'\)$/;

// Reads handed on inside an object literal to a pure reader; the reader's behaviour is tested below.
const READER_TESTED_BELOW: Record<string, string[]> = {
  'src/navigation/navF4Probe.ts': ['EXPO_PUBLIC_NAV_F4_FREEZE', 'EXPO_PUBLIC_NAV_F4_TOUCH_LOG'],
};

/** Why a read does not use its row's reading, or null when it does. */
function readingProblem(r: Read, kind: MobileSwitchEntry['kind']): string | null {
  if (READER_TESTED_BELOW[r.file]?.includes(r.name)) return null;
  const after = r.after.trimStart();
  if (kind === 'switch' || kind === 'test') {
    if (/^(===|!==) '1'/.test(after)) return null;
    const call = /(\w+)\((?:[^()]*,\s*)?$/.exec(r.before);
    if (call) {
      if (call[1] === 'switchedOn') return null;
      const body = HELPERS.get(call[1]);
      if (body && (ONE_ONLY.some((re) => re.test(body)) || body === 'switchedOn(value)')) return null;
      return `${call[1]}() returns \`${body ?? '?'}\``;
    }
    const prop = new RegExp(`\\b${r.name}\\??: process\\.env\\.$`).exec(r.before + 'process.env.');
    if (prop) {
      // `env: { NAME?: string } = { NAME: process.env.NAME }` → the function body compares env.NAME with '1'.
      const rest = r.text.slice(r.text.indexOf(r.before + 'process.env.' + r.name));
      const body = rest.slice(0, rest.indexOf('\n}') + 2);
      if (new RegExp(`env\\.${r.name} === '1'`).test(body)) return null;
      return 'env object whose function does not compare with \'1\'';
    }
    return `read as \`${(r.before.trim() + ' … ' + after).slice(0, 120)}\``;
  }
  if (kind === 'default-on') {
    if (/^=== '0' \|\|/.test(after) || /^=== 'false'/.test(after)) return null;
    const call = /(\w+)\($/.exec(r.before);
    if (call && (call[1] === 'onUnlessSwitchedOff' || HELPERS.get(call[1]) === 'onUnlessSwitchedOff(value)')) return null;
    if (call && HELPERS.get(call[1]) && OFF_ONLY.test(HELPERS.get(call[1]) as string)) return null;
    return `read as \`${(r.before.trim() + ' … ' + after).slice(0, 120)}\``;
  }
  return null;
}

function ciEnv(ref: string): Record<string, string> {
  const script = `
    import { readFileSync } from 'node:fs';
    import { jobEnv } from ${JSON.stringify(path.join(ROOT, 'ops/ios-release/release-film-env.mjs'))};
    const env = jobEnv(readFileSync(${JSON.stringify(path.join(ROOT, '.github/workflows/build-apk.yml'))}, 'utf8'), process.argv[1]);
    process.stdout.write(JSON.stringify(env));
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script, ref], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout);
}

const REFS = {
  film: 'build/mobile-release-film-o29',
  staging: 'build/mobile-four-zone-staging-o29',
  fourZone: 'build/mobile-four-zone-o29',
  baseline: 'build/mobile-baseline-o29',
  signingCheck: 'build/mobile-signing-check-o29',
  main: 'main',
};
const CI = Object.fromEntries(Object.entries(REFS).map(([k, ref]) => [k, ciEnv(ref)])) as Record<keyof typeof REFS, Record<string, string>>;
const ciNames = (env: Record<string, string>) => Object.keys(env).filter((k) => k.startsWith('EXPO_PUBLIC_'));

describe('O-29 phone switch registry', () => {
  it('has one row per name, each with a feature, a code default and a removal plan', () => {
    expect(new Set(MOBILE_SWITCHES.map((e) => e.name)).size).toBe(MOBILE_SWITCHES.length);
    for (const e of MOBILE_SWITCHES) {
      expect(e.name).toMatch(/^EXPO_PUBLIC_[A-Z0-9_]+$/);
      expect(e.feature.length).toBeGreaterThan(1);
      expect(e.removal.length).toBeGreaterThan(1);
      if (e.kind === 'switch' || e.kind === 'test') expect([e.name, e.codeDefault]).toEqual([e.name, '关']);
      if (e.kind === 'default-on') expect([e.name, e.codeDefault]).toEqual([e.name, '开']);
    }
  });

  it('lists every EXPO_PUBLIC_* name the app code reads', () => {
    const missing = [...new Set(READS.map((r) => r.name))].filter((n) => !BY_NAME.has(n)).sort();
    expect(missing).toEqual([]);
  });

  it('has no row the app code does not read', () => {
    const read = new Set(READS.map((r) => r.name));
    expect(MOBILE_SWITCHES.map((e) => e.name).filter((n) => !read.has(n))).toEqual([]);
  });

  it('every read uses its row\'s reading (switches: only exactly \'1\' is on)', () => {
    const problems = READS.map((r) => {
      const problem = readingProblem(r, (BY_NAME.get(r.name) as MobileSwitchEntry).kind);
      return problem ? `${r.file}:${r.line} ${r.name}: ${problem}` : null;
    }).filter(Boolean);
    expect(problems).toEqual([]);
  });

  it('the reading check refuses other readings', () => {
    const fake = (before: string, after: string): Read => ({ name: 'EXPO_PUBLIC_FAKE', file: 'x.ts', line: 1, before, after, text: `${before}process.env.EXPO_PUBLIC_FAKE${after}` });
    expect(readingProblem(fake('const a = ', " === '1';"), 'switch')).toBeNull();
    expect(readingProblem(fake('const a = switchedOn(', ');'), 'switch')).toBeNull();
    expect(readingProblem(fake('const a = ', " === 'true'"), 'switch')).not.toBeNull();
    expect(readingProblem(fake('const a = Boolean(', ');'), 'switch')).not.toBeNull();
    expect(readingProblem(fake('const a = notARegisteredHelper(', ');'), 'switch')).not.toBeNull();
    expect(readingProblem(fake('const a = switchedOn(', ');'), 'default-on')).not.toBeNull();
    expect(readingProblem(fake('const a = onUnlessSwitchedOff(', ');'), 'default-on')).toBeNull();
  });

  it('the F-4 probe (an object of three reads) also takes only exactly \'1\'', () => {
    expect(readNavF4Probe({ freeze: '1', touchLog: '1' })).toEqual({ animation: null, freezeOnBlur: true, touchLog: true });
    expect(readNavF4Probe({ freeze: 'true', touchLog: 'yes' })).toEqual({ animation: null, freezeOnBlur: false, touchLog: false });
  });

  it('the two readings', () => {
    for (const v of ['1']) expect(switchedOn(v)).toBe(true);
    for (const v of [undefined, '', '0', 'true', 'TRUE', 'yes', 'on', ' 1', 1, true]) expect(switchedOn(v)).toBe(false);
    for (const v of ['0', 'false']) expect(onUnlessSwitchedOff(v)).toBe(false);
    for (const v of [undefined, '', '1', 'true']) expect(onUnlessSwitchedOff(v)).toBe(true);
  });

  it('release and staging match build-apk.yml for every row', () => {
    const mismatches = MOBILE_SWITCHES.flatMap((e) => {
      const film = e.name in CI.film ? CI.film[e.name] : null;
      const staging = e.name in CI.staging ? CI.staging[e.name] : null;
      return film === e.release && staging === e.staging ? [] : [`${e.name}: registry ${JSON.stringify([e.release, e.staging])}, workflow ${JSON.stringify([film, staging])}`];
    });
    expect(mismatches).toEqual([]);
  });

  it('the workflow sets no EXPO_PUBLIC_* name the registry does not know', () => {
    const unknown = Object.values(CI).flatMap(ciNames).filter((n) => !BY_NAME.has(n));
    expect([...new Set(unknown)]).toEqual([]);
  });

  it('no ref sets a switch to anything but \'1\', \'0\' or \'\' (the 1.5.4 reading changes no CI build)', () => {
    const odd = Object.entries(CI).flatMap(([ref, env]) =>
      ciNames(env).filter((n) => BY_NAME.get(n)?.kind !== 'setting' && !['1', '0', ''].includes(env[n])).map((n) => `${ref} ${n}=${env[n]}`));
    expect(odd).toEqual([]);
  });

  it('the formal package sets no test switch to \'1\', and every row the release-film guard refuses is empty there', () => {
    for (const e of MOBILE_SWITCHES.filter((x) => x.kind === 'test')) expect([e.name, e.release === '1']).toEqual([e.name, false]);
    const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    const refused = (/for v in ([A-Z0-9_ ]+); do/.exec(yml.slice(yml.indexOf('build/mobile-release-film-*)'))) as RegExpExecArray)[1].trim().split(/\s+/);
    for (const short of refused) {
      const e = BY_NAME.get(`EXPO_PUBLIC_${short}`);
      expect([short, Boolean(e)]).toEqual([short, true]);
      expect([short, e?.release === null || e?.release === '']).toEqual([short, true]);
    }
  });

  it('every staging-only switch is refused in the formal package by a CI guard', () => {
    const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    const refused = new Set((/for v in ([A-Z0-9_ ]+); do/.exec(yml.slice(yml.indexOf('build/mobile-release-film-*)'))) as RegExpExecArray)[1].trim().split(/\s+/));
    const signingGuard = new Set(['EXPO_PUBLIC_STAGING_SWITCH', 'EXPO_PUBLIC_PHONE_DEVICE_KEY']);
    const unguarded = MOBILE_SWITCHES
      .filter((e) => e.staging === '1' && e.release !== '1')
      .map((e) => e.name)
      .filter((n) => !refused.has(n.replace(/^EXPO_PUBLIC_/, '')) && !signingGuard.has(n));
    expect(unguarded).toEqual([]);
    expect(yml).toContain('if [ -n "${EXPO_PUBLIC_STAGING_SWITCH:-}" ] || [ -n "${EXPO_PUBLIC_PHONE_DEVICE_KEY:-}" ]');
  });

  it('filmSince is set exactly for the rows the formal package has at \'1\'', () => {
    for (const e of MOBILE_SWITCHES) expect([e.name, Boolean(e.filmSince)]).toEqual([e.name, e.release === '1']);
  });

  it('CI runs this test before it builds', () => {
    const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
    const step = yml.indexOf('- name: Switch registry check (O-29)');
    expect(step).toBeGreaterThan(yml.indexOf('- name: npm install'));
    expect(step).toBeLessThan(yml.indexOf('- name: Build public release APK'));
    expect(yml.slice(step, step + 600)).toContain('src/services/__tests__/mobileSwitchRegistry.test.ts');
  });
});
