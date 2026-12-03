/**
 * R13 (inventory 3.1 #2): while signed in, nothing under 我的 reaches a page that calls `walletSignatureLogin` (which
 * replaces the signed-in account with the wallet's). WalletConnectScreen stays in the sign-in stack only.
 */
import * as fs from 'fs';
import * as path from 'path';
import { FOUR_ZONE_STACK_SCREENS, fourZoneTarget, resolveFourZoneNavigation } from '../four-zone/fourZoneRoutes';

const SRC = path.join(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

function sourcesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__' && entry.name !== 'node_modules') out.push(...sourcesUnder(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('我的 → 钱包 never signs in as the wallet', () => {
  it('opens MyWallet, not WalletConnect', () => {
    expect(fourZoneTarget('my', 'wallet')).toEqual({ tab: 'My', screen: 'MyWallet' });
    expect(resolveFourZoneNavigation({ zone: 'my', tab: 'wallet' } as never)).toMatchObject({ name: 'Main', params: { screen: 'My', params: { screen: 'MyWallet' } } });
    expect(FOUR_ZONE_STACK_SCREENS.My).not.toContain('WalletConnect');
  });

  it('the 我的 stack does not register WalletConnectScreen; only the sign-in stack does', () => {
    const me = read('navigation/MeStackNavigator.tsx');
    expect(me).not.toMatch(/WalletConnectScreen/);
    expect(me).not.toMatch(/name="WalletConnect"/);
    const root = read('navigation/RootNavigator.tsx');
    const authBlock = root.slice(root.indexOf('function AuthNavigator'), root.indexOf('export function RootNavigator'));
    expect(authBlock).toMatch(/name="WalletConnect"/);
    expect(root.slice(root.indexOf('export function RootNavigator'))).not.toMatch(/name="WalletConnect"/);
  });

  it('the wallet page and its cards never touch the sign-in wallet code', () => {
    for (const rel of ['screens/four-zone/MyWalletScreen.tsx', 'components/AgentWalletCard.tsx', 'services/agentVault.ts']) {
      const source = read(rel);
      expect([rel, /from '[./]*\/?(services\/)?walletConnect'|setAuth\(/.test(source)]).toEqual([rel, false]);
    }
  });

  it('review M4: the account page promises no external wallet; its wallet button shows only with the wallet card switch', () => {
    const account = read('screens/AccountScreen.tsx');
    expect(account).not.toMatch(/en: 'Connect external wallet'|zh: '连接外部钱包'/);
    const at = account.indexOf("navigation.navigate('MyWallet' as never)");
    expect(at).toBeGreaterThan(0);
    const gate = account.lastIndexOf('{AGENT_VAULT_SETUP_ENABLED ? (', at);
    expect(gate).toBeGreaterThan(0);
    expect(account.slice(gate, at)).not.toMatch(/\) : null\}/);
    expect(account.slice(at, account.indexOf(') : null}', at))).toMatch(/钱包与预算/);
    expect(account).toMatch(/import \{ AGENT_VAULT_SETUP_ENABLED \} from '\.\.\/services\/agentVault';/);
  });

  it('only the sign-in page navigates to WalletConnect', () => {
    const callers = sourcesUnder(SRC)
      .filter((file) => /navigate\(\s*['"]WalletConnect['"]|screen:\s*['"]WalletConnect['"]/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(SRC, file).split(path.sep).join('/'));
    expect(callers).toEqual(['screens/auth/LoginScreen.tsx']);
  });
});
