/**
 * O-04 (12-06 inventory, owner E335): six loose scripts in the repository root (04-05) and the push URL in
 * scripts/public-build/manual-sync-to-claw.ps1 (06-04) had GitHub tokens written in. They are removed (the tokens are revoked on
 * GitHub by the owner). This keeps the root, scripts/ and .github/ free of anything shaped like a GitHub token, a private key
 * block or a live Stripe key. Test fixtures with fake tokens live elsewhere (desktop and backend specs).
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SHAPES: Array<[string, RegExp]> = [
  ['github token', /\bgh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}/],
  ['private key block', /BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['live stripe key', /\b(sk|rk)_live_[A-Za-z0-9]{10,}/],
];
const TEXT = /\.(js|cjs|mjs|ts|py|sh|ps1|json|ya?ml|txt|md|env)$/;

function files(dir: string, depth: number): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.lstatSync(full);
    if (stat.isDirectory()) {
      if (depth > 0 && name !== 'node_modules' && name !== '.git') out.push(...files(full, depth - 1));
    } else if (stat.isFile() && TEXT.test(name) && stat.size < 2_000_000) {
      out.push(full);
    }
  }
  return out;
}

describe('no credentials written into the repository root, scripts/ or .github/ (O-04)', () => {
  it('the removed scripts stay removed', () => {
    for (const name of ['_set_secret.js', '_fix_and_trigger.ps1', '_push_watch_to_claw.ps1', '_push_watch_to_claw2.ps1', '_push_watch_to_claw3.ps1', '_trigger_watch.ps1']) {
      expect([name, fs.existsSync(path.join(ROOT, name))]).toEqual([name, false]);
    }
  });

  it('nothing token-shaped in those places (names and line numbers only, never the text)', () => {
    const hits: string[] = [];
    for (const file of [...files(ROOT, 0), ...files(path.join(ROOT, 'scripts'), 4), ...files(path.join(ROOT, '.github'), 3)]) {
      fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        for (const [kind, rx] of SHAPES) if (rx.test(line)) hits.push(`${path.relative(ROOT, file)}:${i + 1} ${kind}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
