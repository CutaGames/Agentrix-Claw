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

/**
 * `${{ <condition> && '1' || '' }}` for one ref, or `|| '0'` (O-05: M0 says '0' off the film because the app treats a
 * missing M0 as on); refuses any other shape so the test cannot pass by accident.
 */
function valueFor(expression: string, ref: string): string {
  const m = /^\$\{\{\s*(.+?)\s*&&\s*'1'\s*\|\|\s*'(0?)'\s*\}\}$/.exec(String(expression).trim());
  if (!m) throw new Error(`unexpected expression: ${expression}`);
  let condition = m[1];
  condition = condition.replace(/startsWith\(github\.ref_name,\s*'([^']*)'\)/g, (_all, prefix: string) => String(ref.startsWith(prefix)));
  if (!/^[\s()!&|truefals]*$/.test(condition)) throw new Error(`unexpected condition: ${m[1]}`);
  // eslint-disable-next-line no-new-func
  return new Function(`return (${condition});`)() ? '1' : m[2];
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

  it('C-121: build/mobile-release-film-* carries exactly the film list coord set, and nothing it left out', () => {
    const film = 'build/mobile-release-film-1.4.9';
    const on = Object.keys(ENV)
      .filter((name) => name.startsWith('EXPO_PUBLIC_') && /&& '1' \|\| '0?'/.test(String(ENV[name])) && valueFor(ENV[name], film) === '1')
      .map((name) => name.replace(/^EXPO_PUBLIC_/, ''))
      .sort();
    expect(on).toEqual(
      [
        'MOBILE_M0', 'TWIN_HUDDLE', 'TWIN_HUDDLE_SERIES', 'TWIN_HUDDLE_PLACES', 'TWIN_HUDDLE_FILL', 'TWIN_HUDDLE_MONEY', 'TWIN_HUDDLE_MONEY_CAP',
        'TWIN_ASK', 'TWIN_ASK_DEVICE_PROOF', 'MEMORY_PROPOSALS', 'TWIN_FIND', 'TWIN_FIND_MEET', 'TWIN_FIND_DATING', 'TWIN_FIND_CARD',
        'AGENT_PASS', 'RELATIONSHIP_BOOK', 'CARD_EXCHANGE', 'SHARE_PAGES', 'INTRODUCTIONS', 'TWIN_PRECHAT', 'TWIN_TELEGRAM', 'TWIN_TELEGRAM_GROUP',
        'TWIN_FAST_PATH_V1_ENABLED', 'ACCOUNT_EXPORT', 'ACCOUNT_EXPORT_BUSINESS_V1', 'DEVICE_ASSETS_ENABLED',
        'MOBILE_GLOBAL_PTT', 'OWNER_FOLLOW_UPS', 'SPEND_BUDGET_CARD',
        // fix8 (12-05, owner-decisions 10): after the staging device pass.
        'MEMORY_BROUGHT_IN', 'AGENT_PASS_ISSUE',
        // O-12 (1.5.3, E335): connected apps and automations, both on in production; staging phones reached the sign-in page.
        'COMPOSIO_CONNECT', 'AGENT_AUTOMATIONS',
        // E45: every ref except the baselines (it says '0' there, so the O-05 filter above sees it now).
        'MOBILE_FOUR_ZONE_IA',
      ].sort(),
    );
    for (const off of ['STAGING_SWITCH', 'PHONE_DEVICE_KEY', 'CHANNEL_INBOX', 'AGENT_MAILBOX', 'SPEND_APPROVAL_CARD',
      'AGENT_VAULT_SETUP_V1_ENABLED', 'DEVICE_RENTAL_ENABLED', 'DEVICE_RENTAL_PAYMENT_ENABLED', 'DEVICE_MARKET_ENABLED', 'SOUL_CORE_IDENTITY_VC_ENABLED', 'OWNER_GOALS', 'SEED_INVITES',
      'TRUST_LADDER', 'AGENT_COLLABORATION', 'DEVICE_MESH_ENABLED', 'MOBILE_PLAN_DECISION', 'MACHINE_MARKET_ENABLED']) {
      expect([off, valueFor(ENV[`EXPO_PUBLIC_${off}`], film)]).toEqual([off, '']);
    }
    // The guard refuses the left-out ones on this prefix.
    expect(WORKFLOW).toContain('build/mobile-release-film-*)');
    expect(WORKFLOW).toContain('release-film build with EXPO_PUBLIC_$v set; refusing (C-121)');
  });

  it('C-121 review L6: the film build’s spend limit card shows nothing while the server spend routes are off (404)', () => {
    const card = fs.readFileSync(path.join(ROOT, 'src', 'components', 'SpendBudgetCard.tsx'), 'utf8');
    expect(card).toContain("if (query.isError && query.error instanceof SpendBudgetError && query.error.failure === 'not_found') return null;");
    expect(fs.readFileSync(path.join(ROOT, 'src', 'services', 'spendBudget.ts'), 'utf8')).toContain("if (status === 404) return 'not_found';");
    expect(WORKFLOW).toContain('EXPO_PUBLIC_SPEND_BUDGET_CARD: lower a budget, or raise it after a fresh sign-in');
  });

  describe('C-121 review: the release-film guard, run in bash the way Actions runs it', () => {
    const GUARD: string = yaml.load(WORKFLOW).jobs.build.steps.find((s: { name?: string }) => s.name === 'Staging switch guard').run;
    // COMPOSIO_CONNECT and AGENT_AUTOMATIONS left this list in O-12 (1.5.3, E335): the film build carries them now.
    const MUST_BE_EMPTY = ['CHANNEL_INBOX', 'AGENT_MAILBOX', 'SPEND_APPROVAL_CARD', 'AGENT_VAULT_SETUP_V1_ENABLED',
      'DEVICE_RENTAL_ENABLED', 'DEVICE_RENTAL_PAYMENT_ENABLED', 'DEVICE_MARKET_ENABLED', 'SOUL_CORE_IDENTITY_VC_ENABLED', 'OWNER_GOALS', 'SEED_INVITES', 'TRUST_LADDER',
      // DEVICE_RENTAL_PAYMENT_ENABLED (rpay lane): staging previews only, like device rental itself (coord, C-121).
      // MOBILE_PLAN_DECISION (gaps lane, T-30): staging only until the DESK-7 decision (coord, F1 merge, C-121).
      // AGENT_PASS_ISSUE left this list in fix8 (12-05, owner-decisions 10): the film build carries it now.
      'AGENT_COLLABORATION', 'DEVICE_MESH_ENABLED', 'MOBILE_PLAN_DECISION',
      // fix8 review L4: the F-4 probe switches (navF4Probe.ts) are for coord's Metro only, never a film build.
      'NAV_F4_ANIMATION', 'NAV_F4_FREEZE', 'NAV_F4_TOUCH_LOG',
      // MACHINE_MARKET_ENABLED (me1e, machine economy stage 1): staging previews only until the owner approves the public release (E95).
      'MACHINE_MARKET_ENABLED'];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { spawnSync } = require('child_process') as typeof import('child_process');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const os = require('os') as typeof import('os');
    const run = (ref: string, env: Record<string, string>, dotenv?: string) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-guard-'));
      if (dotenv) fs.writeFileSync(path.join(dir, '.env.production'), dotenv);
      const formal = ref.startsWith('build/mobile-release-');
      const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', GUARD], {
        cwd: dir,
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin', GITHUB_REF_NAME: ref, RELEASE_SIGNING: formal ? 'true' : 'false', MOBILE_FOUR_ZONE_BUILD: formal ? 'false' : 'true', NODE_ENV: 'test', ...env },
      });
      fs.rmSync(dir, { recursive: true, force: true });
      return { status: result.status, out: `${result.stdout}${result.stderr}` };
    };
    const film = 'build/mobile-release-film-1.4.9';

    it('lists and prints every left-out switch', () => {
      const loop = /for v in ([A-Z0-9_ ]+); do/.exec(GUARD)?.[1].trim().split(/\s+/) ?? [];
      expect(loop.sort()).toEqual([...MUST_BE_EMPTY].sort());
      const line = GUARD.split(/\r?\n/).find((l) => l.includes('[ci] release-film must be empty:')) ?? '';
      for (const name of MUST_BE_EMPTY) expect(line).toContain(`${name}='\${EXPO_PUBLIC_${name}:-}'`);
      // fix8: the two film switches added on 12-05 are printed with the film switches, not as must-be-empty.
      expect(line).not.toContain('AGENT_PASS_ISSUE');
      const filmLine = GUARD.split(/\r?\n/).find((l) => l.includes('[ci] release-film switches:')) ?? '';
      for (const name of ['MEMORY_BROUGHT_IN', 'AGENT_PASS_ISSUE', 'COMPOSIO_CONNECT', 'AGENT_AUTOMATIONS']) expect(filmLine).toContain(`${name}='\${EXPO_PUBLIC_${name}:-}'`);
      for (const name of ['COMPOSIO_CONNECT', 'AGENT_AUTOMATIONS']) expect(line).not.toContain(`${name}=`);
    });

    it('passes a clean film build and one with the film switches on', () => {
      expect(run(film, {}).status).toBe(0);
      expect(run(film, { EXPO_PUBLIC_MOBILE_M0: '1', EXPO_PUBLIC_AGENT_PASS: '1' }, 'EXPO_PUBLIC_MOBILE_M0=1\n').status).toBe(0);
    });

    it('fix8: lets EXPO_PUBLIC_AGENT_PASS_ISSUE and EXPO_PUBLIC_MEMORY_BROUGHT_IN through on the film prefix; still refuses a left-out one', () => {
      expect(run(film, { EXPO_PUBLIC_AGENT_PASS_ISSUE: '1', EXPO_PUBLIC_MEMORY_BROUGHT_IN: '1' }).status).toBe(0);
      const film1 = run(film, { EXPO_PUBLIC_MOBILE_PLAN_DECISION: '1' });
      expect(film1.status).toBe(1);
      expect(film1.out).toContain('release-film build with EXPO_PUBLIC_MOBILE_PLAN_DECISION set; refusing (C-121)');
      expect(run('build/mobile-four-zone-staging-20261203', { EXPO_PUBLIC_MOBILE_PLAN_DECISION: '1' }).status).toBe(0);
    });

    it('refuses a left-out switch that comes from a .env file on the film prefix', () => {
      for (const line of ['EXPO_PUBLIC_TRUST_LADDER=1\n', '  export EXPO_PUBLIC_AGENT_COLLABORATION=1\n', 'EXPO_PUBLIC_NAV_F4_TOUCH_LOG=1\n']) {
        expect(run(film, {}, line).status).toBe(1);
      }
      expect(run('build/mobile-four-zone-staging-20261203', {}, 'EXPO_PUBLIC_TRUST_LADDER=1\n').status).toBe(0);
    });
  });

  it('the build log prints all four on the L9 line', () => {
    const line = WORKFLOW.split(/\r?\n/).find((l) => l.includes('[ci] L9 switches:')) ?? '';
    for (const name of L9) {
      const short = name.replace(/^EXPO_PUBLIC_/, '');
      expect(line).toContain(`${short}='\${${name}:-}'`);
    }
  });
});
