/**
 * An Agent's income ledger on the phone (A6, IOS-6): read-only. The same route and shared decoder as the web
 * (`AgentIncomeSection`, `shared/types/agent-income.ts`). Orders are listed by `twinOrders.ts`; this is the rest of the
 * ledger, in two groups:
 *   1. rental and referral income that the platform holds (`device_rental`, `referral_share`), with withdrawals and their
 *      reversals, which are lines of the same ledger;
 *   2. skill and Maker shares (`skill_share`, `maker_share`), which are test-ledger only in this release.
 * No withdrawal is made from the phone: the web page has the amount box and the payout checks, the phone links to it.
 * Test-mode lines are always marked "not real money" (same words as the web).
 *
 * Route (under the API base): GET /agent-income/:agentId — 404 while the server switch `AGENT_INCOME_V0_ENABLED` is off.
 */
import {
  agentIncomeGroupV1,
  decodeAgentIncomeSummaryV0,
  type AgentIncomeBalanceV0,
  type AgentIncomeEntryViewV0,
  type AgentIncomeGroupV1,
  type AgentIncomeOriginV1,
  type AgentIncomeSourceV1,
  type AgentIncomeSummaryV0,
} from '../../shared/types/agent-income';
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';
import { isTwinSellerAgentRef } from './twinOrders';

export type AgentIncomeRead =
  | { kind: 'ready'; summary: AgentIncomeSummaryV0 }
  /** The server switch is off (or this account has no income ledger): the phone shows nothing for it. */
  | { kind: 'closed' }
  | { kind: 'unavailable'; reason: 'authentication_required' | 'agent_ref_required' }
  | { kind: 'error'; retryable: boolean };

type Copy = { zh: string; en: string };

export function agentIncomePath(agentRef: string): string {
  return `/agent-income/${encodeURIComponent(agentRef)}`;
}

export async function readAgentIncome(agentRef: string | null | undefined, input: TwinStatusTransportInput = {}): Promise<AgentIncomeRead> {
  if (!isTwinSellerAgentRef(agentRef)) return { kind: 'unavailable', reason: 'agent_ref_required' };
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'unavailable', reason: 'authentication_required' };
  let response;
  try {
    response = await transport.request({ method: 'GET', path: `${baseUrl}${agentIncomePath(agentRef)}`, headers: twinAuthHeaders(token) });
  } catch {
    return { kind: 'error', retryable: true };
  }
  if (response.status === 404) return { kind: 'closed' };
  if (response.status === 401) return { kind: 'unavailable', reason: 'authentication_required' };
  if (response.status < 200 || response.status >= 300) return { kind: 'error', retryable: response.status >= 500 || response.status === 429 };
  const body = response.body;
  const value = typeof body === 'object' && body !== null && 'data' in body && !('schemaVersion' in body) ? (body as { data: unknown }).data : body;
  const summary = decodeAgentIncomeSummaryV0(value);
  return summary && summary.agentId === agentRef ? { kind: 'ready', summary } : { kind: 'error', retryable: false };
}

export const INCOME_SOURCE_WORDS: Readonly<Record<AgentIncomeSourceV1, Copy>> = {
  order: { zh: '订单所得（放款时已直接转给你）', en: 'Order proceeds (paid out to you at settlement)' },
  device_rental: { zh: '设备出租', en: 'Device rental' },
  referral_share: { zh: '转介分成', en: 'Referral share' },
  skill_share: { zh: '技能被使用的分成（测试账）', en: 'Share of a skill use (test ledger)' },
  maker_share: { zh: 'Maker 设备出租分成（测试账）', en: 'Maker device-rental share (test ledger)' },
  withdrawal: { zh: '提现', en: 'Withdrawal' },
  withdrawal_reversal: { zh: '提现没成，退回', en: 'Withdrawal returned' },
};

const PLATFORM_SOURCES: readonly AgentIncomeSourceV1[] = ['device_rental', 'referral_share', 'withdrawal', 'withdrawal_reversal'];
const SHARE_SOURCES: readonly AgentIncomeSourceV1[] = ['skill_share', 'maker_share'];

export interface IncomeGroups {
  /** Rental and referral income the platform holds, with withdrawals and reversals. */
  platform: AgentIncomeEntryViewV0[];
  /** Skill and Maker shares (test ledger). */
  shares: AgentIncomeEntryViewV0[];
}

/** Order lines are left out: the orders list above them shows each order. The server's order (newest first) is kept. */
export function groupIncomeEntries(summary: AgentIncomeSummaryV0): IncomeGroups {
  return {
    platform: summary.entries.filter((entry) => PLATFORM_SOURCES.includes(entry.source)),
    shares: summary.entries.filter((entry) => SHARE_SOURCES.includes(entry.source)),
  };
}

/** "2000" → "20.00", "-250" → "-2.50" (minor units, two decimals). */
export function minorToMajor(minor: string): string {
  const negative = minor.startsWith('-');
  const digits = (negative ? minor.slice(1) : minor).padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** A line's amount with its sign: a debit (withdrawal) is negative. */
export function incomeEntryAmount(entry: AgentIncomeEntryViewV0): string {
  return `${entry.direction === 'debit' ? '-' : '+'}${minorToMajor(entry.amountMinor)} ${entry.currency}`;
}

export const INCOME_TEST_MODE_WORDS: Copy = { zh: '（测试模式，不是真钱）', en: ' (test mode, not real money)' };

/**
 * R13 B1 balances v1 (the server sends `owedMinor` and the rest only with its switch on): one row per figure, in this order.
 * A figure the server did not send (pending, when the orders could not be read) is left out, never shown as 0.
 */
export function incomeBalanceRows(balance: AgentIncomeBalanceV0): Array<{ key: 'available' | 'pending' | 'withdrawing' | 'withdrawn' | 'earned'; label: Copy; minor: string }> {
  const rows: Array<{ key: 'available' | 'pending' | 'withdrawing' | 'withdrawn' | 'earned'; label: Copy; minor: string | undefined }> = [
    { key: 'available', label: { zh: '可提', en: 'Withdrawable' }, minor: balance.availableMinor },
    { key: 'pending', label: { zh: '待结算（放款后到手）', en: 'Pending release' }, minor: balance.pendingMinor },
    { key: 'withdrawing', label: { zh: '提现处理中', en: 'Withdrawal in progress' }, minor: balance.withdrawingMinor },
    { key: 'withdrawn', label: { zh: '已提现', en: 'Withdrawn' }, minor: balance.withdrawnMinor },
    { key: 'earned', label: { zh: '累计收入', en: 'Earned' }, minor: balance.earnedMinor },
  ];
  return rows.filter((row): row is { key: typeof row.key; label: Copy; minor: string } => row.minor !== undefined);
}

/** R13 B1 T-26: the filter chips, in this order (same as the web). */
export const INCOME_FILTERS_V1: ReadonlyArray<{ key: 'all' | AgentIncomeGroupV1; label: Copy }> = [
  { key: 'all', label: { zh: '全部', en: 'All' } },
  { key: 'order', label: { zh: '订单', en: 'Orders' } },
  { key: 'referral', label: { zh: '转介分成', en: 'Referral shares' } },
  { key: 'device', label: { zh: '设备出租', en: 'Device rental' } },
  { key: 'other', label: { zh: '其他分成', en: 'Other shares' } },
  { key: 'withdrawal', label: { zh: '提现', en: 'Withdrawals' } },
];

/** R13 B1 T-26: the lines and the counts are the latest 50 the server sends, not the whole ledger (same words as the web). */
export const INCOME_LATEST_WORDS_V1: Copy = { zh: '只列最近 50 条记录，按类别的条数也只算这 50 条。', en: 'Only the latest 50 lines are listed; the counts by kind are of those 50.' };

/** R13 B1 T-26: whether the server sent the v1 origins (its balances v1 switch); only then the grouped view is shown. */
export function hasIncomeOrigins(summary: AgentIncomeSummaryV0): boolean {
  return summary.entries.length > 0 && summary.entries.every((entry) => entry.origin !== undefined);
}

/** R13 B1 T-26: the lines of one filter (server order kept) and the count of each group. */
export function filterIncomeEntriesV1(summary: AgentIncomeSummaryV0, filter: 'all' | AgentIncomeGroupV1): { shown: AgentIncomeEntryViewV0[]; counts: Record<AgentIncomeGroupV1, number> } {
  const counts: Record<AgentIncomeGroupV1, number> = { order: 0, referral: 0, device: 0, other: 0, withdrawal: 0 };
  for (const entry of summary.entries) counts[agentIncomeGroupV1(entry.source)] += 1;
  return { shown: summary.entries.filter((entry) => filter === 'all' || agentIncomeGroupV1(entry.source) === filter), counts };
}

const shortRef = (ref: string) => (ref.length > 12 ? `${ref.slice(0, 12)}…` : ref);

/** Where a line came from, in words (same words as the web). Nothing about the other side. */
export function incomeOriginWords(origin: AgentIncomeOriginV1): Copy {
  switch (origin.kind) {
    case 'order':
      if (origin.role === 'member') return origin.reversal ? { zh: `工作室分账退回（订单 ${shortRef(origin.orderId)}）`, en: `Studio split reversed (order ${shortRef(origin.orderId)})` } : { zh: `工作室分账：别人接的单分给你的那份（订单 ${shortRef(origin.orderId)}）`, en: `Studio split: your share of a member's order (${shortRef(origin.orderId)})` };
      return {
        zh: `${origin.reversal ? '退款冲回 · ' : ''}订单 ${shortRef(origin.orderId)}${origin.title ? `「${origin.title}」` : ''}`,
        en: `${origin.reversal ? 'Refund reversal · ' : ''}Order ${shortRef(origin.orderId)}${origin.title ? ` “${origin.title}”` : ''}`,
      };
    case 'referral':
      if (origin.role === 'introducer') {
        return origin.reversal ? { zh: `订单退款，分成冲回（订单 ${shortRef(origin.orderId)}）`, en: `Order refunded, share taken back (${shortRef(origin.orderId)})` } : { zh: `你介绍成的单，分成记给你（订单 ${shortRef(origin.orderId)}）`, en: `An order you introduced: your share (${shortRef(origin.orderId)})` };
      }
      return origin.reversal ? { zh: `订单退款，付出的分成退回（订单 ${shortRef(origin.orderId)}）`, en: `Order refunded, the share you paid came back (${shortRef(origin.orderId)})` } : { zh: `你接的单，付给介绍人的分成（订单 ${shortRef(origin.orderId)}）`, en: `Your order: the share paid to the introducer (${shortRef(origin.orderId)})` };
    case 'device':
      if (origin.check) return { zh: '平台抽检设备的报酬', en: "Pay for the platform's spot check" };
      return {
        // The capability type is a code (llm.generate.v1); the Chinese line leaves it out rather than show an English word.
        zh: `设备 ${origin.deviceId ? shortRef(origin.deviceId) : '（读不到）'}${origin.jobRef ? ` · 任务 ${shortRef(origin.jobRef)}` : ''}`,
        en: `Device ${origin.deviceId ? shortRef(origin.deviceId) : '(unknown)'}${origin.capabilityType ? ` · ${origin.capabilityType}` : ''}${origin.jobRef ? ` · job ${shortRef(origin.jobRef)}` : ''}`,
      };
    case 'withdrawal':
      return { zh: `提现 ${shortRef(origin.withdrawalRef)}`, en: `Withdrawal ${shortRef(origin.withdrawalRef)}` };
    default:
      return { zh: '来源读不到', en: 'Source unknown' };
  }
}

/** What 待抵扣 means (same words as the web). */
export function incomeOwedWords(amount: string): Copy {
  return {
    zh: `待抵扣 ${amount}：付给介绍人的分成从已直接放款给你的订单所得里扣，平台托着的钱不够扣；以后进来的可提收入先抵这一笔。`,
    en: `To offset ${amount}: a referral share came out of order proceeds already paid to you; later withdrawable income pays it first.`,
  };
}

/** Withdrawing is done on the web, with the payout checks; the phone says so and has no amount box. */
export const INCOME_WITHDRAW_ON_WEB_WORDS: Copy = { zh: '提现请到网页上办。', en: 'Withdraw on the web.' };
