/**
 * R13 B1 T-19: withdrawing on the phone (withdrawal flow v1). Used only when the server's income summary says
 * `withdrawalFlow: 'v1'` (its switch `AGENT_WITHDRAWAL_FLOW_V1_ENABLED`); otherwise the phone keeps saying "withdraw on the web".
 * Same routes and shared decoders as the web (`AGENT_INCOME_ROUTES_V0`):
 *   POST /agent-income/:agentId/withdrawals                       { amountMinor, currency, idempotencyKey }
 *   GET  /agent-income/:agentId/withdrawals
 *   POST /agent-income/:agentId/withdrawals/:withdrawalRef/cancel
 * Amounts are checked here (at least the minimum, at most 可提) before anything is sent; the server checks again. One key per
 * confirmed amount: a retry after a lost answer sends the same key, so it is never a second withdrawal.
 */
import { getRandomBytes } from 'expo-crypto';
import {
  AGENT_WITHDRAWAL_CURRENCIES_V0,
  AGENT_WITHDRAWAL_MIN_MINOR_V0,
  AGENT_WITHDRAWAL_REF_PATTERN_V0,
  decodeAgentWithdrawalListV1,
  decodeAgentWithdrawalViewV0,
  type AgentIncomeBalanceV0,
  type AgentWithdrawalCurrencyV0,
  type AgentWithdrawalViewV0,
} from '../../shared/types/agent-income';
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';
import { isTwinSellerAgentRef } from './twinOrders';

type Copy = { zh: string; en: string };

export type WithdrawalCallResult<T> =
  | { kind: 'ok'; value: T }
  /** Refused by the server for a reason the owner can act on. */
  | { kind: 'refused'; code: 'insufficient' | 'not_ready' | 'not_cancellable' | 'closed' | 'other'; status: number }
  /** No answer (network, 5xx): a retry with the same key is safe. */
  | { kind: 'retry' }
  | { kind: 'unreadable' };

function dataOf(body: unknown): unknown {
  return typeof body === 'object' && body !== null && 'data' in body && !('withdrawalRef' in body) && !('items' in body) ? (body as { data: unknown }).data : body;
}

function codeOf(body: unknown): string {
  if (typeof body !== 'object' || body === null) return '';
  const record = body as { code?: unknown; message?: unknown };
  if (typeof record.code === 'string') return record.code;
  return typeof record.message === 'object' && record.message !== null && typeof (record.message as { code?: unknown }).code === 'string' ? ((record.message as { code: string }).code) : '';
}

async function send<T>(method: 'GET' | 'POST', path: string, body: unknown, decode: (value: unknown) => T | null, input: TwinStatusTransportInput): Promise<WithdrawalCallResult<T>> {
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'refused', code: 'other', status: 401 };
  let response;
  try {
    response = await transport.request({
      method,
      path: `${baseUrl}${path}`,
      headers: { ...twinAuthHeaders(token), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body } : {}),
    });
  } catch {
    return { kind: 'retry' };
  }
  if (response.status >= 500 || response.status === 429) return { kind: 'retry' };
  if (response.status < 200 || response.status >= 300) {
    const code = codeOf(response.body);
    const mapped =
      response.status === 404
        ? 'closed'
        : code === 'AGENT_INCOME_INSUFFICIENT'
          ? 'insufficient'
          : code === 'AGENT_INCOME_PAYOUT_NOT_READY'
            ? 'not_ready'
            : code === 'AGENT_INCOME_WITHDRAWAL_NOT_CANCELLABLE'
              ? 'not_cancellable'
              : 'other';
    return { kind: 'refused', code: mapped, status: response.status };
  }
  const value = decode(dataOf(response.body));
  return value === null ? { kind: 'unreadable' } : { kind: 'ok', value };
}

const base = (agentRef: string) => `/agent-income/${encodeURIComponent(agentRef)}/withdrawals`;

export function newWithdrawalKey(): string {
  return `withdraw-${Array.from(getRandomBytes(12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export async function readWithdrawals(agentRef: string, input: TwinStatusTransportInput = {}): Promise<WithdrawalCallResult<{ items: AgentWithdrawalViewV0[] }>> {
  if (!isTwinSellerAgentRef(agentRef)) return { kind: 'refused', code: 'other', status: 0 };
  return send('GET', base(agentRef), undefined, decodeAgentWithdrawalListV1, input);
}

export async function submitWithdrawal(
  agentRef: string,
  request: { amountMinor: string; currency: AgentWithdrawalCurrencyV0; idempotencyKey: string },
  input: TwinStatusTransportInput = {},
): Promise<WithdrawalCallResult<AgentWithdrawalViewV0>> {
  if (!isTwinSellerAgentRef(agentRef)) return { kind: 'refused', code: 'other', status: 0 };
  return send('POST', base(agentRef), { amountMinor: request.amountMinor, currency: request.currency, idempotencyKey: request.idempotencyKey }, decodeAgentWithdrawalViewV0, input);
}

export async function cancelWithdrawal(agentRef: string, withdrawalRef: string, input: TwinStatusTransportInput = {}): Promise<WithdrawalCallResult<AgentWithdrawalViewV0>> {
  if (!isTwinSellerAgentRef(agentRef) || !AGENT_WITHDRAWAL_REF_PATTERN_V0.test(withdrawalRef)) return { kind: 'refused', code: 'other', status: 0 };
  return send('POST', `${base(agentRef)}/${encodeURIComponent(withdrawalRef)}/cancel`, {}, decodeAgentWithdrawalViewV0, input);
}

/** The balance a withdrawal comes from: a currency the payout side knows, with something withdrawable. */
export function withdrawableBalance(balances: AgentIncomeBalanceV0[]): (AgentIncomeBalanceV0 & { currency: AgentWithdrawalCurrencyV0 }) | null {
  const found = balances.find((balance) => (AGENT_WITHDRAWAL_CURRENCIES_V0 as readonly string[]).includes(balance.currency) && /^[1-9][0-9]*$/.test(balance.availableMinor));
  return (found as (AgentIncomeBalanceV0 & { currency: AgentWithdrawalCurrencyV0 }) | undefined) ?? null;
}

/** "20" / "20.5" / "20.50" → minor units; anything else (sign, more than two decimals, letters) is null. */
export function majorToMinor(text: string): string | null {
  const match = /^\s*(\d{1,10})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  return (BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0') || '0')).toString();
}

/** Why an amount cannot be sent (words), or null when it can: at least the minimum, at most 可提. */
export function withdrawalAmountProblem(minor: string | null, availableMinor: string): Copy | null {
  // fix7 F-16: 「请输入金额」 only when no amount could be read; an amount that is there but too small is told just that.
  if (minor === null) return { zh: '请输入金额，最少 10.00。', en: 'Enter an amount of at least 10.00.' };
  if (BigInt(minor) < BigInt(AGENT_WITHDRAWAL_MIN_MINOR_V0)) return { zh: '最少提 10.00。', en: 'The least you can withdraw is 10.00.' };
  if (BigInt(minor) > BigInt(availableMinor)) return { zh: '不能超过可提的金额。', en: 'At most the withdrawable amount.' };
  return null;
}

/** What a withdrawal record says (same words as the web). A finished test withdrawal says nothing was paid out. */
export function withdrawalStateWords(view: Pick<AgentWithdrawalViewV0, 'state' | 'environment'>): Copy {
  switch (view.state) {
    case 'pending':
      return { zh: '已提交', en: 'Submitted' };
    case 'processing':
      return { zh: '处理中', en: 'Processing' };
    case 'paid':
      return view.environment === 'test' ? { zh: '已完成（测试，没有真的打款）', en: 'Completed (test, nothing paid out)' } : { zh: '已完成', en: 'Completed' };
    case 'failed':
      return { zh: '没成功，钱已退回可提', en: 'Failed; the money is back' };
    case 'not_configured':
      return { zh: '收款还没开通，钱已退回可提', en: 'Payouts not set up; the money is back' };
    default:
      return { zh: '已撤回，钱已退回可提', en: 'Cancelled; the money is back' };
  }
}

export function withdrawalRefusedWords(code: Extract<WithdrawalCallResult<unknown>, { kind: 'refused' }>['code']): Copy {
  switch (code) {
    case 'insufficient':
      return { zh: '可提余额不够，请改金额。', en: 'Not enough withdrawable balance; change the amount.' };
    case 'not_ready':
      return { zh: '现在还不能提现，请到网页上看还缺什么。', en: 'You cannot withdraw yet; see what is missing on the web.' };
    case 'not_cancellable':
      return { zh: '没能撤回：这笔可能已经完成了。', en: 'Could not cancel it: it may have finished already.' };
    case 'closed':
      return { zh: '提现还没开放。', en: 'Withdrawals are not open yet.' };
    default:
      return { zh: '没有提交成功，请稍后再试。', en: 'It did not go through. Try again later.' };
  }
}
