/**
 * O-17 (1.5.4): one 花钱上限 (spend-budgets), set only in 我的 → 钱包与预算. The passport and 权限与急停 pages show one line
 * and a link there; neither edits a limit any more, and every page calls it the same.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { SETTLEMENT_LIMIT_READONLY_WORDS, SPEND_LIMIT_ONE_PLACE_WORDS } from '../spendBudget';
import { getAgentAccountWebUrl } from '../webHandoff';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('O-17: 花钱上限 in one place', () => {
  const wallet = read('src/screens/four-zone/MyWalletScreen.tsx');
  const passport = read('src/screens/four-zone/TwinPassportScreen.tsx');
  const permissions = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
  const soulCore = read('src/screens/soul-core/SoulCoreViewScreen.tsx');

  it('the card that sets it is only on 钱包与预算', () => {
    expect(wallet).toContain('<SpendBudgetCard agentAccountId={agentAccountId} />');
    expect(passport).not.toMatch(/<SpendBudgetCard|import \{ SpendBudgetCard \}/);
    expect(permissions).not.toMatch(/<SpendBudgetCard|import \{ SpendBudgetCard \}/);
  });

  it('the passport and 权限与急停 show one line and a link to 钱包与预算, and nothing there edits a limit', () => {
    expect(passport).toContain("onPress={() => navigation.navigate('My', { screen: 'MyWallet', initial: false })}");
    expect(passport).toContain('{t(SPEND_LIMIT_ONE_PLACE_WORDS.body)}');
    expect(permissions).toContain("onPress={() => navigation.navigate('MyWallet')}");
    expect(permissions).toContain('{t(SPEND_LIMIT_ONE_PLACE_WORDS.body)}');
    // The second set of limits (单笔 / 每天 / 每月 on the authorizations) is no longer edited on the phone.
    expect(permissions).not.toMatch(/patchAuthorizations\([^)]*spendingLimits|saveLimits|LimitEditRow|TextInput|支付限额/);
    expect(soulCore).toContain("onEditLimit={() => navigation.navigate('MyWallet')}");
    expect(soulCore).not.toContain("navigate('SovereigntyControlPlane', { agentAccountId: agentId })");
  });

  it('权限与急停 still shows the settlement limits the server checks, read only, with the web page to change them (o16 review MEDIUM-1)', () => {
    expect(permissions).toContain('testID="permissions-settlement-limits"');
    for (const field of ['singleTxLimit', 'dailyLimit', 'monthlyLimit']) expect(permissions).toContain(`value={view.spendingLimits?.${field}}`);
    expect(permissions).toContain('value={view.usage.remainingDaily ?? undefined}');
    expect(permissions).toContain('{t(SETTLEMENT_LIMIT_READONLY_WORDS.note)}');
    expect(permissions).toContain('void Linking.openURL(getAgentAccountWebUrl())');
    // Nothing on the page writes a limit: the only patchAuthorizations call is the capability switch.
    expect(permissions.match(/patchAuthorizations\(/g)).toHaveLength(1);
    expect(permissions).toContain('patchAuthorizations(agentAccountId, { permissions: { [capKey]: next } })');
    expect(SETTLEMENT_LIMIT_READONLY_WORDS.note.zh).toContain('花钱上限以「我的 → 钱包与预算」为准');
    for (const words of Object.values(SETTLEMENT_LIMIT_READONLY_WORDS)) expect(words.zh).not.toMatch(/[A-Za-z]/);
    expect(getAgentAccountWebUrl('https://www.example.test')).toBe('https://www.example.test/agent-account');
  });

  it('every page says 花钱上限 (not 花费预算 or 支付限额), in Chinese', () => {
    expect(SPEND_LIMIT_ONE_PLACE_WORDS.title.zh).toBe('花钱上限');
    expect(SPEND_LIMIT_ONE_PLACE_WORDS.body.zh).toContain('「我的 → 钱包与预算」');
    expect(SPEND_LIMIT_ONE_PLACE_WORDS.button.zh).toBe('去钱包与预算');
    for (const words of Object.values(SPEND_LIMIT_ONE_PLACE_WORDS)) expect(words.zh).not.toMatch(/[A-Za-z]/);
    for (const file of [
      'src/components/SpendBudgetCard.tsx',
      'src/screens/four-zone/MyWalletScreen.tsx',
      'src/services/agentVault.ts',
      'src/services/deviceRental.ts',
      'src/screens/me/SovereigntyControlPlaneScreen.tsx',
    ]) {
      expect(read(file)).not.toMatch(/zh: '[^']*(花费预算|支付限额)/);
    }
  });
});
