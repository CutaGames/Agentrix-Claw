/**
 * T-22 on the phone (R13): the Agent's wallet on the passport screen. Off unless the build sets
 * `EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED=1` (the same name as the web's `NEXT_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED`); the
 * server route has its own switch (`AGENT_VAULT_SETUP_V1_ENABLED`, 404 while off or for an Agent that is not yours).
 *
 * - Read: `GET /agent-accounts/:id/economic-identity` (the identity card): wallet type, short address, balance, chain.
 * - Create: `POST /agent-accounts/:id/vault/setup` (建立金库, as on the web). The Agent has a wallet → unchanged; the owner
 *   has one → it is linked; none → one is made, and the recovery code comes back this one time only. The phone shows
 *   it once to be saved by the owner; it is never stored, logged or sent anywhere else. The device shard is kept in the
 *   phone's secure store when that works (best effort, like the web's IndexedDB); the recovery code is the real backup.
 * - With the own-wallet build switch on and the card carrying `ownWallet`, the card is the own-wallet one
 *   (`AgentEconomicIdentityCard`): this block only says so and does not offer a custody wallet.
 * No React Native import: the transport, token and store are injected.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { parseApiErrorBodyV1 } from '../../shared/types/api-error';

type Copy = { zh: string; en: string };

export function agentVaultSetupEnabled(value: unknown): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const AGENT_VAULT_SETUP_ENABLED = agentVaultSetupEnabled(process.env.EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED);

const SAFE_ID = /^[0-9a-zA-Z_-]{8,80}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export interface AgentWalletViewV1 {
  /** `none`: no wallet yet (the create button shows). `custody` / `external` / `own_account`: what the card says. */
  kind: 'none' | 'custody' | 'external' | 'own_account';
  /** First 8, last 6; null without an address. */
  shortAddress: string | null;
  /** `12.50 USDT`, as the card's platform balance says; null when the card has none. */
  balance: string | null;
  chain: string | null;
}

export type AgentWalletReadV1 = { kind: 'ready'; view: AgentWalletViewV1 } | { kind: 'hidden' } | { kind: 'unreadable' };

export type AgentVaultSetupV1 =
  | { outcome: 'already_set' | 'bound_existing'; walletAddress: string }
  | { outcome: 'created'; walletAddress: string; encryptedShardA: string; recoveryCode: string }
  | { outcome: 'own_vault'; walletAddress: string };

export type AgentVaultFailureV1 = 'not_found' | 'not_active' | 'wallet_passkey_required' | 'unavailable' | 'unreadable' | 'no_session';

export class AgentVaultError extends Error {
  readonly failure: AgentVaultFailureV1;
  constructor(failure: AgentVaultFailureV1) {
    super(failure);
    this.name = 'AgentVaultError';
    this.failure = failure;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function payloadOf(response: HttpResponseV1): unknown {
  const body = response.body;
  return isObject(body) && isObject(body.data) ? body.data : body;
}

export function shortWalletAddress(address: unknown): string | null {
  return typeof address === 'string' && ADDRESS.test(address) ? `${address.slice(0, 8)}…${address.slice(-6)}` : null;
}

/** The identity card as this block shows it. A card without a readable wallet part is unreadable, never "no wallet". */
export function agentWalletViewOfCard(card: unknown): AgentWalletViewV1 | null {
  if (!isObject(card) || !isObject(card.wallet)) return null;
  const wallet = card.wallet;
  const type = wallet.type;
  if (type !== 'none' && type !== 'mpc' && type !== 'external' && type !== 'own_account') return null;
  const balances = isObject(wallet.balances) ? wallet.balances : null;
  const amount = balances && typeof balances.platform === 'string' && /^-?\d+(\.\d+)?$/.test(balances.platform) ? balances.platform : null;
  const currency = balances && typeof balances.currency === 'string' && /^[A-Z0-9]{2,10}$/.test(balances.currency) ? balances.currency : null;
  const onchain = isObject(card.onchain) ? card.onchain : {};
  const chain = typeof onchain.chain === 'string' && onchain.chain.length > 0 && onchain.chain.length <= 40 ? onchain.chain : null;
  const shortAddress = shortWalletAddress(wallet.address);
  if (type !== 'none' && shortAddress === null) return null;
  return {
    kind: type === 'mpc' ? 'custody' : type,
    shortAddress: type === 'none' ? null : shortAddress,
    balance: type !== 'none' && amount !== null ? `${amount}${currency ? ` ${currency}` : ''}` : null,
    chain,
  };
}

export interface MobileAgentVaultClientV1 {
  read(agentAccountId: string): Promise<AgentWalletReadV1>;
  setup(agentAccountId: string): Promise<AgentVaultSetupV1>;
}

export function createMobileAgentVaultClient(deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined }): MobileAgentVaultClientV1 {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const send = async (method: 'GET' | 'POST', path: string): Promise<HttpResponseV1> => {
    const token = deps.token();
    if (!token) throw new AgentVaultError('no_session');
    try {
      return await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(method === 'POST' ? { body: {} } : {}),
      });
    } catch {
      throw new AgentVaultError('unavailable');
    }
  };
  return {
    async read(agentAccountId) {
      if (!SAFE_ID.test(agentAccountId)) return { kind: 'unreadable' };
      let response: HttpResponseV1;
      try {
        response = await send('GET', `/agent-accounts/${encodeURIComponent(agentAccountId)}/economic-identity`);
      } catch {
        return { kind: 'unreadable' };
      }
      if (response.status === 404 || response.status === 403) return { kind: 'hidden' };
      if (response.status !== 200) return { kind: 'unreadable' };
      const view = agentWalletViewOfCard(payloadOf(response));
      return view ? { kind: 'ready', view } : { kind: 'unreadable' };
    },
    async setup(agentAccountId) {
      if (!SAFE_ID.test(agentAccountId)) throw new AgentVaultError('not_found');
      const response = await send('POST', `/agent-accounts/${encodeURIComponent(agentAccountId)}/vault/setup`);
      if (response.status !== 200 && response.status !== 201) {
        const { code } = parseApiErrorBodyV1(payloadOf(response));
        if (response.status === 404) throw new AgentVaultError('not_found');
        if (response.status === 409 && code === 'agent_not_active') throw new AgentVaultError('not_active');
        if (response.status === 409 && code === 'wallet_passkey_required') throw new AgentVaultError('wallet_passkey_required');
        throw new AgentVaultError('unavailable');
      }
      const v = payloadOf(response);
      if (!isObject(v) || typeof v.walletAddress !== 'string' || !ADDRESS.test(v.walletAddress)) throw new AgentVaultError('unreadable');
      if (v.outcome === 'already_set' || v.outcome === 'bound_existing') return { outcome: v.outcome, walletAddress: v.walletAddress };
      if (v.outcome === 'own_vault') return { outcome: 'own_vault', walletAddress: v.walletAddress };
      if (v.outcome === 'created' && typeof v.encryptedShardA === 'string' && v.encryptedShardA.length > 0 && typeof v.encryptedShardC === 'string' && v.encryptedShardC.length > 0) {
        return { outcome: 'created', walletAddress: v.walletAddress, encryptedShardA: v.encryptedShardA, recoveryCode: v.encryptedShardC };
      }
      throw new AgentVaultError('unreadable');
    },
  };
}

/** Where the device shard is kept (the same record the web keeps in IndexedDB, keyed by the owner). */
export function vaultShardStoreKey(userId: string): string | null {
  return typeof userId === 'string' && SAFE_ID.test(userId.replace(/-/g, '')) ? `agentrix_mpc_shard_a_${userId.replace(/[^0-9a-zA-Z_-]/g, '')}` : null;
}

/** Best effort: false when the phone cannot keep it. Never throws. */
export async function keepVaultDeviceShard(
  store: { setItem: (key: string, value: string) => Promise<void> },
  userId: string,
  encryptedShardA: string,
): Promise<boolean> {
  const key = vaultShardStoreKey(userId);
  if (!key || typeof encryptedShardA !== 'string' || encryptedShardA.length === 0) return false;
  try {
    await store.setItem(key, encryptedShardA);
    return true;
  } catch {
    return false;
  }
}

/**
 * Review M2: a new wallet's recovery code waits here, in memory, until the owner has saved it. The server hands it out
 * this one time only, so it must not go with the card when the page is left or the card unmounts before the answer
 * arrives. Module level, so a card mounted again for the same Agent shows it again. Never written to the phone's
 * storage: the device shard already sits in the secure store, and the code next to it would put both halves on one phone.
 * Gone when the app process ends (the leave prompt says so).
 */
export interface PendingVaultRecoveryV1 {
  walletAddress: string;
  recoveryCode: string;
  /** null while the device shard is still being kept. */
  shardKept: boolean | null;
}

const pendingRecovery = new Map<string, PendingVaultRecoveryV1>();

export function pendingVaultRecovery(agentAccountId: string): PendingVaultRecoveryV1 | null {
  return pendingRecovery.get(agentAccountId) ?? null;
}

/** Only after the owner said it is saved (and the share sheet said it was shared). */
export function clearPendingVaultRecovery(agentAccountId: string): void {
  pendingRecovery.delete(agentAccountId);
}

/**
 * 建钱包 with the recovery code held first: whatever happens to the card afterwards, a `created` answer's code is in
 * `pendingVaultRecovery(agentAccountId)` before the device shard is kept and before this returns.
 */
export async function setupVaultHoldingRecovery(
  client: Pick<MobileAgentVaultClientV1, 'setup'>,
  agentAccountId: string,
  keepShard: (encryptedShardA: string) => Promise<boolean>,
): Promise<AgentVaultSetupV1> {
  const result = await client.setup(agentAccountId);
  if (result.outcome !== 'created') return result;
  pendingRecovery.set(agentAccountId, { walletAddress: result.walletAddress, recoveryCode: result.recoveryCode, shardKept: null });
  let shardKept = false;
  try {
    shardKept = await keepShard(result.encryptedShardA);
  } catch {
    shardKept = false;
  }
  const held = pendingRecovery.get(agentAccountId);
  if (held) pendingRecovery.set(agentAccountId, { ...held, shardKept });
  return result;
}

/** The text the owner saves (same lines as the web's recovery file). */
export function vaultRecoveryText(walletAddress: string, recoveryCode: string, savedAt: Date = new Date()): string {
  return [
    'Agentrix 金库恢复码 / Vault recovery code',
    `钱包地址 / Wallet address: ${walletAddress}`,
    `保存时间 / Saved at: ${savedAt.toISOString()}`,
    '',
    recoveryCode,
    '',
    '放在安全的地方，不要发给任何人。换手机或删了 App 时，要靠它找回金库。',
    'Keep it somewhere safe and never share it. You need it to get the vault back on a new phone or after removing the app.',
    '',
  ].join('\n');
}

export const AGENT_WALLET_COPY = {
  title: { zh: '钱包', en: 'Wallet' },
  none: { zh: '这只 Agent 还没有钱包。建好以后，它才有 DID、身份凭证，花钱也有地方记。', en: 'This Agent has no wallet yet. Once it has one it gets a DID and an identity credential, and its spending has somewhere to go.' },
  create: { zh: '建钱包', en: 'Create wallet' },
  creating: { zh: '正在建钱包…', en: 'Creating the wallet…' },
  custody: { zh: '托管钱包', en: 'Custody wallet' },
  external: { zh: '你连接的外部钱包', en: 'The external wallet you connected' },
  ownAccount: { zh: '它自己的钱包', en: 'Its own wallet' },
  ownAccountMore: { zh: '自己的钱包在「经济身份」里看和管理。', en: 'See and manage its own wallet under Economic identity.' },
  address: { zh: '地址', en: 'Address' },
  balance: { zh: '余额', en: 'Balance' },
  chain: { zh: '链', en: 'Chain' },
  noBalance: { zh: '暂时读不到余额', en: 'Balance not available right now' },
  limitsBelow: { zh: '花钱的上限在下面的「花费预算」里设：单笔、每天、每月；超过免批准额度的，每一笔都要你批准。', en: 'Set the spending limits in Spending budget below: per payment, per day, per month. Anything above the no-approval amount waits for you.' },
  savedTitle: { zh: '钱包建好了', en: 'The wallet is ready' },
  savedBody: { zh: '下面是恢复码，只显示这一次。现在就存到安全的地方（比如密码管理器），不要发给任何人。', en: 'Below is the recovery code. It is shown this one time only. Save it somewhere safe now (a password manager, say) and never share it.' },
  saveCode: { zh: '保存恢复码', en: 'Save recovery code' },
  savedDone: { zh: '我已经存好了', en: 'I have saved it' },
  shareFirst: { zh: '先点「保存恢复码」存到别的地方，存好以后才能关掉这一段。', en: 'Tap Save recovery code and save it somewhere first; then this can be closed.' },
  shareDismissed: { zh: '还没有存好。恢复码还在这里，请再点一次「保存恢复码」。', en: 'Not saved yet. The recovery code is still here; tap Save recovery code again.' },
  leaveTitle: { zh: '恢复码还没存好', en: 'The recovery code is not saved yet' },
  leaveBody: { zh: '离开以后，在 App 关掉之前回到这里还能看到它；App 关掉以后就再也拿不到了。', en: 'If you leave, it is still here until the app is closed; after that it cannot be shown again.' },
  leaveStay: { zh: '留下来存', en: 'Stay and save it' },
  leaveAnyway: { zh: '先离开', en: 'Leave for now' },
  shardNotKept: { zh: '这台手机没能留下设备分片，以后要用恢复码找回。', en: 'This phone could not keep its device shard; you will need the recovery code to get the vault back.' },
  linked: { zh: '已经接上你原有的钱包。', en: 'Your existing wallet is linked.' },
  unreadable: { zh: '钱包暂时读不到，请稍后再看。', en: 'The wallet cannot be read right now.' },
  retry: { zh: '重新读取', en: 'Read again' },
} satisfies Record<string, Copy>;

export const AGENT_VAULT_FAILURE_COPY: Readonly<Record<AgentVaultFailureV1, Copy>> = {
  not_found: { zh: '这只 Agent 现在不能建钱包。', en: 'A wallet cannot be made for this Agent right now.' },
  not_active: { zh: '这只 Agent 停用了，先恢复它再建钱包。', en: 'This Agent is paused. Resume it first, then create the wallet.' },
  wallet_passkey_required: { zh: '要先在钱包页建一把钱包钥匙，再回来。', en: 'Create a wallet passkey on the wallet page first, then come back.' },
  unavailable: { zh: '没有建成，什么都没变。请稍后再试。', en: 'That did not work and nothing changed. Try again later.' },
  unreadable: { zh: '读不懂服务器的回答，请重新读取钱包再看。', en: 'The answer could not be read. Read the wallet again.' },
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
};
