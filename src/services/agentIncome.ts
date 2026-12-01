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
  decodeAgentIncomeSummaryV0,
  type AgentIncomeEntryViewV0,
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

/** Withdrawing is done on the web, with the payout checks; the phone says so and has no amount box. */
export const INCOME_WITHDRAW_ON_WEB_WORDS: Copy = { zh: '提现请到网页上办。', en: 'Withdraw on the web.' };
