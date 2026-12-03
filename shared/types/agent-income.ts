/**
 * 每个 Agent 的收入账本和提现 v0（L5 C3，backlog backend 9 / web 6；10-03）。
 *
 * - 收入来自已放款的订单（卖方所得）、完成的出租任务、引荐分成；提现走收款付款端口（`external-ports.ts`），
 *   卖方四样（收款、KYC、报税、条款和年龄）都过了才能提。
 * - 订单的卖方所得在放款时已经直接转给卖方（Connect；测试模式不动钱），所以只记收入、不进可提余额
 *   （`withdrawable: false`）；出租收入和引荐分成由平台托着，进可提余额。
 * - 账本只加不改：每笔收入一条贷记，提现一条借记；提现没成（端口没配、失败）就再记一条冲回，不删原记录。
 * - 金额一律是币种最小单位的十进制字符串；测试模式和真钱分开算，测试模式的余额永远提不到真实账户。
 * - 引荐分成 v0 只记账（后端），没有对外的分成页；比例有上限。
 * - 开关 `AGENT_INCOME_V0_ENABLED` 默认关（关着时路由一律 404）。
 */

export const AGENT_INCOME_SOURCES_V0 = ['order', 'device_rental', 'referral_share', 'withdrawal', 'withdrawal_reversal'] as const;
export type AgentIncomeSourceV0 = (typeof AGENT_INCOME_SOURCES_V0)[number];

/**
 * L8 D9 / D2: two more income sources. `skill_share` = the developer's share of one use of a listed skill by someone
 * else; `maker_share` = a Maker's share of one rented job on a certified device. Both are test-mode only in this release,
 * each source has its own cap per entry and per day (`agentIncomeCapsV1`), and both sit behind their own switches
 * (`MARKET_UNIFIED_V1_ENABLED`, `MAKER_PROGRAM_V1_ENABLED`) on top of `AGENT_INCOME_V0_ENABLED`. The V0 list above is
 * what migration 2017 created; the V1 list is the superset migration 2084 allows.
 */
export const AGENT_INCOME_SOURCES_V1 = [...AGENT_INCOME_SOURCES_V0, 'skill_share', 'maker_share'] as const;
export type AgentIncomeSourceV1 = (typeof AGENT_INCOME_SOURCES_V1)[number];

/** The D9 switch: books the developer's skill share and opens the unified market list (`shared/types/unified-market.ts`). */
export const MARKET_UNIFIED_V1_FLAG = 'MARKET_UNIFIED_V1_ENABLED';

export const AGENT_INCOME_CAPPED_SOURCES_V1 = ['skill_share', 'maker_share'] as const;
export type AgentIncomeCappedSourceV1 = (typeof AGENT_INCOME_CAPPED_SOURCES_V1)[number];

/** USD minor units (cents). One entry may not exceed `perEntryMinor`; one Agent's credits of one source per UTC day may not exceed `perDayMinor`. */
export const AGENT_INCOME_CAP_DEFAULTS_V1: Readonly<Record<AgentIncomeCappedSourceV1, { perEntryMinor: bigint; perDayMinor: bigint }>> = {
  skill_share: { perEntryMinor: BigInt(5_000), perDayMinor: BigInt(50_000) },
  maker_share: { perEntryMinor: BigInt(20_000), perDayMinor: BigInt(200_000) },
};

function capFromEnv(raw: string | undefined, fallback: bigint): bigint {
  if (raw === undefined || !/^[1-9][0-9]{0,9}$/.test(raw)) return fallback;
  return BigInt(raw);
}

/**
 * The caps of a capped source: `AGENT_INCOME_CAP_<SOURCE>_ENTRY_MINOR` and `AGENT_INCOME_CAP_<SOURCE>_DAY_MINOR` (decimal,
 * 1 to 9999999999); a missing or malformed value is the default, never "no cap". The per-day cap is never below the per-entry cap.
 */
export function agentIncomeCapsV1(
  source: AgentIncomeCappedSourceV1,
  env: Readonly<Record<string, string | undefined>>,
): { perEntryMinor: bigint; perDayMinor: bigint } {
  const defaults = AGENT_INCOME_CAP_DEFAULTS_V1[source];
  const name = source.toUpperCase();
  const perEntryMinor = capFromEnv(env[`AGENT_INCOME_CAP_${name}_ENTRY_MINOR`], defaults.perEntryMinor);
  const perDay = capFromEnv(env[`AGENT_INCOME_CAP_${name}_DAY_MINOR`], defaults.perDayMinor);
  return { perEntryMinor, perDayMinor: perDay < perEntryMinor ? perEntryMinor : perDay };
}

export const AGENT_WITHDRAWAL_STATES_V0 = ['pending', 'paid', 'failed', 'not_configured'] as const;
/**
 * R13 B1（12-03）：提现流程 v1 多两个状态（迁移 2330 放宽表上的 CHECK）。`processing` = 处理中，`cancelled` = 主人撤回了，钱已退回可提。
 * 只有 `AGENT_WITHDRAWAL_FLOW_V1_ENABLED` 开着才会出现；关着时状态只有 V0 那四个。
 */
export const AGENT_WITHDRAWAL_STATES_V1 = [...AGENT_WITHDRAWAL_STATES_V0, 'processing', 'cancelled'] as const;
export type AgentWithdrawalStateV0 = (typeof AGENT_WITHDRAWAL_STATES_V1)[number];

/**
 * R13 B1（12-03）收入口径 v1（后端开关，默认关；关着时汇总和现在一模一样）：
 * - 可提不为负：能提现的贷记减借记是负数时（比如卖方付了转介分成，而订单所得放款时已直接给了卖方，平台托着的钱不够扣），
 *   可提记 0，差额记「待抵扣」（`owedMinor`），以后进来的可提收入先抵它；
 * - 累计收入 = 各类收入的贷记减借记（订单、转介分成、设备出租、技能和 Maker 分成；不算提现和提现退回），不为负；
 * - 另给「待结算」（买方已付、还没放款的订单，放款后到手）、「提现处理中」「已提现」；
 * - 每条记录带 `origin`：哪个订单、哪条转介、哪台设备。
 */
export const AGENT_INCOME_BALANCES_V1_FLAG = 'AGENT_INCOME_BALANCES_V1_ENABLED';
/**
 * R13 B1（12-03）提现流程 v1（后端开关，默认关；关着时提现接口和现在一模一样）：汇总带 `withdrawalFlow: 'v1'`，两端据此显示提现入口。
 * 测试模式（付款端口不是真钱）：不调付款端口、不看收款资料，状态 已提交（`pending`）→ 处理中（`processing`）→ 已完成（测试，`paid`），
 * 完成前可以撤回（`cancelled`，钱退回可提）。真钱：走现有的付款端口那条路，不变。
 */
export const AGENT_WITHDRAWAL_FLOW_V1_FLAG = 'AGENT_WITHDRAWAL_FLOW_V1_ENABLED';
/** 测试提现从提交到「处理中」、再到「已完成（测试）」的秒数。 */
export const AGENT_TEST_WITHDRAWAL_PROCESSING_AFTER_SECONDS_V1 = 10;
export const AGENT_TEST_WITHDRAWAL_PAID_AFTER_SECONDS_V1 = 60;

/** 收入页的分组：订单、转介分成、设备出租（含 Maker 设备分成）、其他分成、提现。 */
export const AGENT_INCOME_GROUPS_V1 = ['order', 'referral', 'device', 'other', 'withdrawal'] as const;
export type AgentIncomeGroupV1 = (typeof AGENT_INCOME_GROUPS_V1)[number];

export function agentIncomeGroupV1(source: AgentIncomeSourceV1): AgentIncomeGroupV1 {
  switch (source) {
    case 'order':
      return 'order';
    case 'referral_share':
      return 'referral';
    case 'device_rental':
    case 'maker_share':
      return 'device';
    case 'withdrawal':
    case 'withdrawal_reversal':
      return 'withdrawal';
    default:
      return 'other';
  }
}

/** 一条记录的来源（v1）。不含买方、介绍人或对方的账号。 */
export type AgentIncomeOriginV1 =
  /** `role`：`seller` = 你接的单；`member` = 工作室里别人接的单，分给你的那份。`title` 只在你是卖方时有。 */
  | { kind: 'order'; orderId: string; role: 'seller' | 'member'; reversal: boolean; title: string | null }
  /** `role`：`introducer` = 你介绍的，分成记给你；`seller` = 你接的单，分成从你的所得里付给介绍人。 */
  | { kind: 'referral'; orderId: string; role: 'introducer' | 'seller'; reversal: boolean; introductionId: string | null }
  /** `check`：平台抽检设备的报酬（没有出租任务）。`deviceId` 是你自己的设备。 */
  | { kind: 'device'; jobRef: string | null; deviceId: string | null; capabilityType: string | null; check: boolean }
  | { kind: 'withdrawal'; withdrawalRef: string }
  | { kind: 'other' };

const ORIGIN_ORDER_ID = /^ord_[0-9a-f]{32}$/;
const ORIGIN_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function decodeOrigin(value: unknown): AgentIncomeOriginV1 | null {
  if (!isRecord(value)) return null;
  const optString = (v: unknown, max: number) => v === null || (typeof v === 'string' && v.length > 0 && v.length <= max);
  switch (value.kind) {
    case 'order':
      if (typeof value.orderId !== 'string' || !ORIGIN_ORDER_ID.test(value.orderId) || (value.role !== 'seller' && value.role !== 'member')) return null;
      if (typeof value.reversal !== 'boolean' || !optString(value.title, 80)) return null;
      return { kind: 'order', orderId: value.orderId, role: value.role, reversal: value.reversal, title: value.title as string | null };
    case 'referral':
      if (typeof value.orderId !== 'string' || !ORIGIN_ORDER_ID.test(value.orderId) || (value.role !== 'introducer' && value.role !== 'seller')) return null;
      if (typeof value.reversal !== 'boolean') return null;
      if (!(value.introductionId === null || (typeof value.introductionId === 'string' && ORIGIN_UUID.test(value.introductionId)))) return null;
      return { kind: 'referral', orderId: value.orderId, role: value.role, reversal: value.reversal, introductionId: value.introductionId as string | null };
    case 'device':
      if (!optString(value.jobRef, 64) || !optString(value.deviceId, 128) || !optString(value.capabilityType, 96) || typeof value.check !== 'boolean') return null;
      return { kind: 'device', jobRef: value.jobRef as string | null, deviceId: value.deviceId as string | null, capabilityType: value.capabilityType as string | null, check: value.check };
    case 'withdrawal':
      if (typeof value.withdrawalRef !== 'string' || !AGENT_WITHDRAWAL_REF_PATTERN_V0.test(value.withdrawalRef)) return null;
      return { kind: 'withdrawal', withdrawalRef: value.withdrawalRef };
    case 'other':
      return { kind: 'other' };
    default:
      return null;
  }
}

/** L8 D7 widened this with MYR and THB so a settled order in them is booked (migration 2095 widens the table's CHECK). */
export const AGENT_INCOME_CURRENCIES_V0 = ['USD', 'SGD', 'MYR', 'THB'] as const;
export type AgentIncomeCurrencyV0 = (typeof AGENT_INCOME_CURRENCIES_V0)[number];
/** 提现只认付款端口能出款的币种；MYR / THB 只记账，不能提现（端口还不认它们）。 */
export const AGENT_WITHDRAWAL_CURRENCIES_V0 = ['USD', 'SGD'] as const;
export type AgentWithdrawalCurrencyV0 = (typeof AGENT_WITHDRAWAL_CURRENCIES_V0)[number];

/** 引荐分成的比例上限（基点）：10%。 */
export const REFERRAL_SHARE_MAX_BPS_V0 = 1000;
/** 单次提现的下限（最小单位）：10.00。 */
export const AGENT_WITHDRAWAL_MIN_MINOR_V0 = 1000;

export const AGENT_INCOME_ROUTES_V0 = {
  summary: 'GET /api/agent-income/:agentId',
  withdraw: 'POST /api/agent-income/:agentId/withdrawals',
  withdrawals: 'GET /api/agent-income/:agentId/withdrawals',
  /** 提现流程 v1：撤回一笔还没完成的测试提现（开关关着时 404）。 */
  cancelWithdrawal: 'POST /api/agent-income/:agentId/withdrawals/:withdrawalRef/cancel',
} as const;

export interface AgentIncomeEntryViewV0 {
  entryRef: string;
  source: AgentIncomeSourceV1;
  /** 订单号、出租任务号、提现号；不含买方或推荐人的账号。 */
  sourceRef: string;
  direction: 'credit' | 'debit';
  amountMinor: string;
  currency: AgentIncomeCurrencyV0;
  environment: 'test' | 'live';
  /** 这笔钱是不是由平台托着、能提现（订单所得放款时已直接转给卖方，为 false）。 */
  withdrawable: boolean;
  at: string;
  /** 收入口径 v1：这笔从哪来。开关关着时没有这一项。 */
  origin?: AgentIncomeOriginV1;
}

export interface AgentIncomeBalanceV0 {
  currency: AgentIncomeCurrencyV0;
  environment: 'test' | 'live';
  /** 可提：能提现的贷记减借记（含冲回）。 */
  availableMinor: string;
  /** 累计收入：所有贷记（不含冲回），包括已直接放款的订单所得。v1：各类收入贷记减借记，不为负。 */
  earnedMinor: string;
  /** 以下四项只在收入口径 v1 开着时有（都不为负）。待抵扣：欠平台、以后的可提收入先抵的。 */
  owedMinor?: string;
  /** 待结算：买方已付、还没放款的订单，放款后到手（扣平台费）。 */
  pendingMinor?: string;
  /** 提现处理中（已从可提里扣掉）。 */
  withdrawingMinor?: string;
  /** 已提现。 */
  withdrawnMinor?: string;
}

export interface AgentIncomeSummaryV0 {
  schemaVersion: 0;
  agentId: string;
  balances: AgentIncomeBalanceV0[];
  /** 最近的记录，新的在前，最多 50 条。 */
  entries: AgentIncomeEntryViewV0[];
  /** 提现流程 v1 开着时为 `'v1'`：两端显示提现入口（填金额、确认、记录、撤回）。 */
  withdrawalFlow?: 'v1';
}

export interface AgentWithdrawalViewV0 {
  withdrawalRef: string;
  amountMinor: string;
  currency: AgentIncomeCurrencyV0;
  environment: 'test' | 'live';
  state: AgentWithdrawalStateV0;
  createdAt: string;
  updatedAt: string;
  /** 提现流程 v1：现在还能撤回（测试提现，还没完成）。 */
  cancellable?: boolean;
}

export interface AgentWithdrawRequestV0 {
  amountMinor: string;
  currency: AgentWithdrawalCurrencyV0;
  idempotencyKey: string;
}

const MINOR = /^(0|[1-9][0-9]{0,15})$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
export const AGENT_INCOME_ENTRY_REF_PATTERN_V0 = /^aie_[0-9a-f]{32}$/;
export const AGENT_WITHDRAWAL_REF_PATTERN_V0 = /^awd_[0-9a-f]{32}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isOneOf<T extends string>(value: unknown, set: readonly T[]): value is T {
  return typeof value === 'string' && (set as readonly string[]).includes(value);
}

/** 服务端用：提现请求。金额要是正整数的十进制字符串，不低于下限。 */
export function validateAgentWithdrawRequestV0(value: unknown): { valid: boolean; errors: string[] } {
  if (!isRecord(value)) return { valid: false, errors: ['body: expected object'] };
  const errors: string[] = [];
  for (const key of Object.keys(value)) if (!['amountMinor', 'currency', 'idempotencyKey'].includes(key)) errors.push(`${key}: unexpected field`);
  if (typeof value.amountMinor !== 'string' || !MINOR.test(value.amountMinor) || BigInt(value.amountMinor) < BigInt(AGENT_WITHDRAWAL_MIN_MINOR_V0)) {
    errors.push(`amountMinor: decimal string, at least ${AGENT_WITHDRAWAL_MIN_MINOR_V0}`);
  }
  if (!isOneOf(value.currency, AGENT_WITHDRAWAL_CURRENCIES_V0)) errors.push(`currency: one of ${AGENT_WITHDRAWAL_CURRENCIES_V0.join(', ')}`);
  if (typeof value.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(value.idempotencyKey)) errors.push('idempotencyKey: invalid');
  return { valid: errors.length === 0, errors };
}

function decodeEntry(value: unknown): AgentIncomeEntryViewV0 | null {
  if (!isRecord(value)) return null;
  if (typeof value.entryRef !== 'string' || !AGENT_INCOME_ENTRY_REF_PATTERN_V0.test(value.entryRef)) return null;
  if (!isOneOf(value.source, AGENT_INCOME_SOURCES_V1) || typeof value.sourceRef !== 'string' || value.sourceRef.length === 0 || value.sourceRef.length > 64) return null;
  if (value.direction !== 'credit' && value.direction !== 'debit') return null;
  if (typeof value.amountMinor !== 'string' || !MINOR.test(value.amountMinor)) return null;
  if (!isOneOf(value.currency, AGENT_INCOME_CURRENCIES_V0) || (value.environment !== 'test' && value.environment !== 'live')) return null;
  if (typeof value.withdrawable !== 'boolean' || typeof value.at !== 'string' || !ISO.test(value.at)) return null;
  const entry: AgentIncomeEntryViewV0 = { entryRef: value.entryRef, source: value.source, sourceRef: value.sourceRef, direction: value.direction, amountMinor: value.amountMinor, currency: value.currency, environment: value.environment, withdrawable: value.withdrawable, at: value.at };
  if (value.origin !== undefined) {
    const origin = decodeOrigin(value.origin);
    if (!origin) return null;
    entry.origin = origin;
  }
  return entry;
}

const BALANCE_V1_FIELDS = ['owedMinor', 'pendingMinor', 'withdrawingMinor', 'withdrawnMinor'] as const;

/** 三端用：解码收入汇总。任何一项不对整份不收。 */
export function decodeAgentIncomeSummaryV0(value: unknown): AgentIncomeSummaryV0 | null {
  if (!isRecord(value) || value.schemaVersion !== 0 || typeof value.agentId !== 'string' || !Array.isArray(value.balances) || !Array.isArray(value.entries)) return null;
  const balances: AgentIncomeBalanceV0[] = [];
  for (const item of value.balances) {
    if (!isRecord(item) || !isOneOf(item.currency, AGENT_INCOME_CURRENCIES_V0) || (item.environment !== 'test' && item.environment !== 'live')) return null;
    if (typeof item.availableMinor !== 'string' || !/^-?(0|[1-9][0-9]{0,15})$/.test(item.availableMinor)) return null;
    if (typeof item.earnedMinor !== 'string' || !MINOR.test(item.earnedMinor)) return null;
    const balance: AgentIncomeBalanceV0 = { currency: item.currency, environment: item.environment, availableMinor: item.availableMinor, earnedMinor: item.earnedMinor };
    for (const field of BALANCE_V1_FIELDS) {
      const raw = item[field];
      if (raw === undefined) continue;
      if (typeof raw !== 'string' || !MINOR.test(raw)) return null;
      balance[field] = raw;
    }
    balances.push(balance);
  }
  const entries: AgentIncomeEntryViewV0[] = [];
  for (const item of value.entries) {
    const entry = decodeEntry(item);
    if (!entry) return null;
    entries.push(entry);
  }
  if (value.withdrawalFlow !== undefined && value.withdrawalFlow !== 'v1') return null;
  return { schemaVersion: 0, agentId: value.agentId, balances, entries, ...(value.withdrawalFlow === 'v1' ? { withdrawalFlow: 'v1' as const } : {}) };
}

/** 三端用：解码一笔提现。 */
export function decodeAgentWithdrawalViewV0(value: unknown): AgentWithdrawalViewV0 | null {
  if (!isRecord(value)) return null;
  if (typeof value.withdrawalRef !== 'string' || !AGENT_WITHDRAWAL_REF_PATTERN_V0.test(value.withdrawalRef)) return null;
  if (typeof value.amountMinor !== 'string' || !MINOR.test(value.amountMinor)) return null;
  if (!isOneOf(value.currency, AGENT_INCOME_CURRENCIES_V0) || (value.environment !== 'test' && value.environment !== 'live')) return null;
  if (!isOneOf(value.state, AGENT_WITHDRAWAL_STATES_V1)) return null;
  if (typeof value.createdAt !== 'string' || !ISO.test(value.createdAt) || typeof value.updatedAt !== 'string' || !ISO.test(value.updatedAt)) return null;
  if (value.cancellable !== undefined && typeof value.cancellable !== 'boolean') return null;
  return {
    withdrawalRef: value.withdrawalRef,
    amountMinor: value.amountMinor,
    currency: value.currency,
    environment: value.environment,
    state: value.state,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    ...(typeof value.cancellable === 'boolean' ? { cancellable: value.cancellable } : {}),
  };
}

/** 三端用：解码提现列表（任何一笔不对整份不收）。 */
export function decodeAgentWithdrawalListV1(value: unknown): { items: AgentWithdrawalViewV0[] } | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items: AgentWithdrawalViewV0[] = [];
  for (const item of value.items) {
    const view = decodeAgentWithdrawalViewV0(item);
    if (!view) return null;
    items.push(view);
  }
  return { items };
}

/** 引荐分成：按基点算、向下取整到最小单位；比例超上限或不是整数一律拒绝（返回 null）。 */
export function referralShareMinorV0(baseMinor: string, bps: number): string | null {
  if (!MINOR.test(baseMinor) || !Number.isInteger(bps) || bps < 1 || bps > REFERRAL_SHARE_MAX_BPS_V0) return null;
  return ((BigInt(baseMinor) * BigInt(bps)) / BigInt(10_000)).toString();
}
