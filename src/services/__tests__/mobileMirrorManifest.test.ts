/**
 * The Agentrix-Claw build mirror copies only the paths in scripts/public-build/mobile_mirror_paths.txt (the sync
 * workflow, scripts/public-build/_agent-mirror-branch.sh and the hand-run mirror scripts all read that list). Every
 * local Expo config plugin that app.json lists has to be on it, or `expo prebuild` stops on the build machine with
 * "Failed to resolve plugin" (12-01 staging preview of df802fde0, run 46576869385: withIosPodBuildFixes and
 * withIosUIScene were in app.json but not in the list; DESK-20).
 *
 * scripts/public-build/validate_mobile_mirror.cjs already checks exactly this, but nothing ran it. This test runs it.
 */
import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const VALIDATOR = path.join(ROOT, 'scripts', 'public-build', 'validate_mobile_mirror.cjs');
const MANIFEST = path.join(ROOT, 'scripts', 'public-build', 'mobile_mirror_paths.txt');

function manifestEntries(): string[] {
  return fs
    .readFileSync(MANIFEST, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

describe('mobile build mirror path list', () => {
  it('passes validate_mobile_mirror.cjs (every listed path exists, every local app.json plugin is listed)', () => {
    const run = spawnSync(process.execPath, [VALIDATOR], { cwd: ROOT, encoding: 'utf8' });
    expect(run.stderr.trim()).toBe('');
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('[public-build] mirror validation passed');
  });

  it('lists the two iOS config plugins that app.json names', () => {
    const plugins = (JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo.plugins as unknown[])
      .map((p) => (Array.isArray(p) ? p[0] : p))
      .filter((p): p is string => typeof p === 'string' && p.startsWith('./plugins/'));
    expect(plugins).toEqual(
      expect.arrayContaining(['./plugins/withIosPodBuildFixes', './plugins/withIosUIScene']),
    );
    const entries = manifestEntries();
    for (const plugin of plugins) {
      expect(entries).toContain(plugin.slice(2) + '.js');
    }
  });

  it('never lists backend/ or frontend/', () => {
    const bad = manifestEntries().filter((e) => /^(backend|frontend)(\/|$)/.test(e.replace(/\\/g, '/')));
    expect(bad).toEqual([]);
  });
});
