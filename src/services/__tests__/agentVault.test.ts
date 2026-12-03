/**
 * T-22 on the phone (agentVault.ts): the Agent's wallet on the passport screen, and 建钱包.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import {
  AgentVaultError,
  agentVaultSetupEnabled,
  agentWalletViewOfCard,
  clearPendingVaultRecovery,
  createMobileAgentVaultClient,
  keepVaultDeviceShard,
  pendingVaultRecovery,
  setupVaultHoldingRecovery,
  vaultRecoveryText,
  vaultShardStoreKey,
} from '../agentVault';

const AGENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BASE = 'https://api.example.test/api/';
const ADDR = '0x1234567890abcdef1234567890abcdef12345678';

function transport(answers: Array<HttpResponseV1 | Error>) {
  const seen: HttpRequestV1[] = [];
  const t: HttpTransportV1 = {
    request: jest.fn(async (req: HttpRequestV1) => {
      seen.push(req);
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return next ?? { status: 500, headers: {}, body: null };
    }),
  };
  return { t, seen };
}
const ok = (data: unknown, status = 200): HttpResponseV1 => ({ status, headers: {}, body: { success: true, data } });
const card = (wallet: Record<string, unknown>, chain = 'BSC Testnet') => ({ agentUniqueId: 'agx_1', wallet: { status: 'enabled', balances: { platform: '12.50', currency: 'USDT' }, ...wallet }, onchain: { status: 'not_enabled', chain } });

describe('agentVault', () => {
  it('is off unless the build value is exactly 1', () => {
    expect(agentVaultSetupEnabled('1')).toBe(true);
    for (const v of [undefined, '', '0', 'true', 1]) expect(agentVaultSetupEnabled(v)).toBe(false);
  });

  it('reads the card: none, custody, external, own account; a wallet without a readable address is unreadable', () => {
    expect(agentWalletViewOfCard(card({ type: 'none', status: 'not_enabled' }))).toEqual({ kind: 'none', shortAddress: null, balance: null, chain: 'BSC Testnet' });
    expect(agentWalletViewOfCard(card({ type: 'mpc', address: ADDR }))).toEqual({ kind: 'custody', shortAddress: '0x123456…345678', balance: '12.50 USDT', chain: 'BSC Testnet' });
    expect(agentWalletViewOfCard(card({ type: 'external', address: ADDR }))?.kind).toBe('external');
    expect(agentWalletViewOfCard(card({ type: 'own_account', address: ADDR }))?.kind).toBe('own_account');
    expect(agentWalletViewOfCard(card({ type: 'mpc', address: 'not-an-address' }))).toBeNull();
    expect(agentWalletViewOfCard(card({ type: 'mainnet' }))).toBeNull();
    expect(agentWalletViewOfCard({ wallet: null })).toBeNull();
    // A balance that is not a plain number is left out, never shown as written.
    expect(agentWalletViewOfCard(card({ type: 'mpc', address: ADDR, balances: { platform: '<b>9</b>', currency: 'USDT' } }))?.balance).toBeNull();
  });

  it('read: the identity card route with the owner token; 404 / 403 hide the block; anything else is unreadable', async () => {
    const { t, seen } = transport([ok(card({ type: 'none' })), { status: 404, headers: {}, body: {} }, { status: 403, headers: {}, body: {} }, { status: 500, headers: {}, body: {} }, ok({ wallet: 'x' }), new Error('offline')]);
    const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
    await expect(client.read(AGENT)).resolves.toMatchObject({ kind: 'ready', view: { kind: 'none' } });
    expect(seen[0]).toMatchObject({ method: 'GET', path: `https://api.example.test/api/agent-accounts/${AGENT}/economic-identity` });
    expect(seen[0].headers?.Authorization).toBe('Bearer tok');
    await expect(client.read(AGENT)).resolves.toEqual({ kind: 'hidden' });
    await expect(client.read(AGENT)).resolves.toEqual({ kind: 'hidden' });
    await expect(client.read(AGENT)).resolves.toEqual({ kind: 'unreadable' });
    await expect(client.read(AGENT)).resolves.toEqual({ kind: 'unreadable' });
    await expect(client.read(AGENT)).resolves.toEqual({ kind: 'unreadable' });
    await expect(client.read('../x')).resolves.toEqual({ kind: 'unreadable' });
    expect(seen).toHaveLength(6);
  });

  it('setup: created hands back the shard and the recovery code; linked and already set do not', async () => {
    const { t, seen } = transport([
      ok({ outcome: 'created', walletAddress: ADDR, encryptedShardA: 'shard-a', encryptedShardC: 'recovery-c' }),
      ok({ outcome: 'bound_existing', walletAddress: ADDR }),
      ok({ outcome: 'own_vault', walletAddress: ADDR, accountId: 'x', chainId: 97, status: 'counterfactual' }),
    ]);
    const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
    await expect(client.setup(AGENT)).resolves.toEqual({ outcome: 'created', walletAddress: ADDR, encryptedShardA: 'shard-a', recoveryCode: 'recovery-c' });
    expect(seen[0]).toMatchObject({ method: 'POST', path: `https://api.example.test/api/agent-accounts/${AGENT}/vault/setup` });
    await expect(client.setup(AGENT)).resolves.toEqual({ outcome: 'bound_existing', walletAddress: ADDR });
    await expect(client.setup(AGENT)).resolves.toEqual({ outcome: 'own_vault', walletAddress: ADDR });
  });

  it('setup failures: not yours (404), paused, a wallet passkey first, a broken answer, no session; nothing is claimed', async () => {
    const err = (status: number, code?: string): HttpResponseV1 => ({ status, headers: {}, body: { code } });
    const { t, seen } = transport([err(404), err(409, 'agent_not_active'), err(409, 'wallet_passkey_required'), err(503), ok({ outcome: 'created', walletAddress: ADDR }), ok({ outcome: 'created', walletAddress: 'nope', encryptedShardA: 'a', encryptedShardC: 'c' })]);
    const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
    for (const failure of ['not_found', 'not_active', 'wallet_passkey_required', 'unavailable', 'unreadable', 'unreadable']) {
      await expect(client.setup(AGENT)).rejects.toMatchObject({ failure });
    }
    const signedOut = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => null });
    await expect(signedOut.setup(AGENT)).rejects.toBeInstanceOf(AgentVaultError);
    await expect(signedOut.setup(AGENT)).rejects.toMatchObject({ failure: 'no_session' });
    expect(seen).toHaveLength(6);
  });

  it('the device shard: kept under the owner key, best effort; the recovery text names the wallet and the code', async () => {
    const store = { setItem: jest.fn(async () => undefined) };
    await expect(keepVaultDeviceShard(store, OWNER, 'shard-a')).resolves.toBe(true);
    expect(store.setItem).toHaveBeenCalledWith(vaultShardStoreKey(OWNER), 'shard-a');
    await expect(keepVaultDeviceShard({ setItem: async () => { throw new Error('locked'); } }, OWNER, 'shard-a')).resolves.toBe(false);
    await expect(keepVaultDeviceShard(store, '', 'shard-a')).resolves.toBe(false);
    const text = vaultRecoveryText(ADDR, 'recovery-c', new Date('2026-12-03T00:00:00Z'));
    expect(text).toContain(ADDR);
    expect(text).toContain('recovery-c');
  });

  it('source guard: the recovery code is never logged or written to storage by the card', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../components/AgentWalletCard.tsx'), 'utf8');
    expect(source).not.toMatch(/console\.(log|warn|error|info)/);
    expect(source).not.toMatch(/AsyncStorage/);
    expect(source).not.toMatch(/setItem[^\n]*recoveryCode/);
    const vault = fs.readFileSync(path.join(__dirname, '../agentVault.ts'), 'utf8');
    expect(vault).not.toMatch(/console\.(log|warn|error|info)/);
    expect(vault).not.toMatch(/setItem[^\n]*recoveryCode|AsyncStorage|SecureStore/);
  });

  describe('review M2: a new wallet\'s recovery code is held until the owner saved it', () => {
    const created = () => ok({ outcome: 'created', walletAddress: ADDR, encryptedShardA: 'shard-a', encryptedShardC: 'recovery-c' });
    afterEach(() => clearPendingVaultRecovery(AGENT));

    it('held before the shard is kept and before setup returns; still there when nobody reads the answer (the card unmounted)', async () => {
      const { t } = transport([created()]);
      const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
      let duringShard: unknown = 'not called';
      const keepShard = jest.fn(async () => {
        duringShard = pendingVaultRecovery(AGENT);
        return true;
      });
      // The card would have unmounted here: the result is dropped on the floor.
      await setupVaultHoldingRecovery(client, AGENT, keepShard);
      expect(duringShard).toEqual({ walletAddress: ADDR, recoveryCode: 'recovery-c', shardKept: null });
      // A card mounted again for this Agent reads it back.
      expect(pendingVaultRecovery(AGENT)).toEqual({ walletAddress: ADDR, recoveryCode: 'recovery-c', shardKept: true });
      expect(pendingVaultRecovery(OWNER)).toBeNull();
      clearPendingVaultRecovery(AGENT);
      expect(pendingVaultRecovery(AGENT)).toBeNull();
    });

    it('a shard the phone cannot keep (or that throws) still leaves the code held; linking an existing wallet holds nothing', async () => {
      const { t } = transport([created(), ok({ outcome: 'bound_existing', walletAddress: ADDR })]);
      const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
      await setupVaultHoldingRecovery(client, AGENT, async () => { throw new Error('locked'); });
      expect(pendingVaultRecovery(AGENT)).toEqual({ walletAddress: ADDR, recoveryCode: 'recovery-c', shardKept: false });
      clearPendingVaultRecovery(AGENT);
      await expect(setupVaultHoldingRecovery(client, AGENT, async () => true)).resolves.toEqual({ outcome: 'bound_existing', walletAddress: ADDR });
      expect(pendingVaultRecovery(AGENT)).toBeNull();
    });

    it('a failed setup holds nothing and throws as before', async () => {
      const { t } = transport([{ status: 503, headers: {}, body: {} }]);
      const client = createMobileAgentVaultClient({ transport: t, baseUrl: BASE, token: () => 'tok' });
      await expect(setupVaultHoldingRecovery(client, AGENT, async () => true)).rejects.toMatchObject({ failure: 'unavailable' });
      expect(pendingVaultRecovery(AGENT)).toBeNull();
    });

    it('source guard: the card starts from the held code, holds before any unmount check, closes only after a share, asks before leaving', () => {
      const source = fs.readFileSync(path.join(__dirname, '../../components/AgentWalletCard.tsx'), 'utf8');
      expect(source).toMatch(/useState<PendingVaultRecoveryV1 \| null>\(\(\) => pendingVaultRecovery\(agentAccountId\)\)/);
      const create = source.slice(source.indexOf('const create = async'), source.indexOf('const saveCode'));
      expect(create).toMatch(/setupVaultHoldingRecovery\(/);
      expect(create).not.toMatch(/\.setup\(agentAccountId\)/);
      expect(create.indexOf('setupVaultHoldingRecovery(')).toBeLessThan(create.indexOf('if (!alive.current) return;'));
      expect(source).toMatch(/outcome\.action === Share\.sharedAction/);
      expect(source).toMatch(/disabled=\{!shared\}/);
      const codeSaved = source.slice(source.indexOf('const codeSaved'), source.indexOf('const view ='));
      expect(codeSaved).toMatch(/if \(!shared\) return;[\s\S]*clearPendingVaultRecovery\(agentAccountId\)/);
      expect(source).toMatch(/usePreventRemove\(fresh !== null/);
    });
  });
});
