/**
 * R13 B1 T-19: withdrawing on the phone. Exactly the contract routes and bodies; amounts checked before anything is sent; the
 * shared decoders; refusals in words; a retry keeps its key; the panel shows only behind the server marker.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import {
  cancelWithdrawal,
  majorToMinor,
  newWithdrawalKey,
  readWithdrawals,
  submitWithdrawal,
  withdrawableBalance,
  withdrawalAmountProblem,
  withdrawalRefusedWords,
  withdrawalStateWords,
} from '../agentWithdrawals';

const BASE = 'https://api.example.test/api';
const AGENT = 'AGT-7F3A91C2';
const REF = `awd_${'d'.repeat(32)}`;
const view = (state: string, cancellable = true) => ({ withdrawalRef: REF, amountMinor: '2000', currency: 'USD', environment: 'test', state, createdAt: '2026-12-03T06:00:00Z', updatedAt: '2026-12-03T06:00:00Z', cancellable });

function transport(...answers: Array<{ status: number; body: unknown } | 'throw'>): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      const answer = answers.shift() ?? { status: 200, body: {} };
      if (answer === 'throw') throw new Error('offline');
      return { status: answer.status, headers: {}, body: answer.body };
    },
  };
}
const input = (t: HttpTransportV1) => ({ baseUrl: BASE, token: 'tok', transport: t });

describe('agentWithdrawals', () => {
  it('submits exactly the amount, currency and key to the contract route, and decodes the answer', async () => {
    const t = transport({ status: 200, body: view('pending') });
    const result = await submitWithdrawal(AGENT, { amountMinor: '2000', currency: 'USD', idempotencyKey: 'withdraw-000000000001' }, input(t));
    expect(result).toEqual({ kind: 'ok', value: view('pending') });
    expect(t.calls[0]).toMatchObject({ method: 'POST', path: `${BASE}/agent-income/${AGENT}/withdrawals`, body: { amountMinor: '2000', currency: 'USD', idempotencyKey: 'withdraw-000000000001' } });
  });

  it('reads the records and cancels on the contract routes; a wrapped body is unwrapped; a bad state voids the list', async () => {
    const t = transport({ status: 200, body: { data: { items: [view('processing')] } } }, { status: 200, body: view('cancelled', false) }, { status: 200, body: { items: [view('weird')] } });
    expect(await readWithdrawals(AGENT, input(t))).toEqual({ kind: 'ok', value: { items: [view('processing')] } });
    expect(await cancelWithdrawal(AGENT, REF, input(t))).toEqual({ kind: 'ok', value: view('cancelled', false) });
    expect(t.calls.map((call) => [call.method, call.path])).toEqual([
      ['GET', `${BASE}/agent-income/${AGENT}/withdrawals`],
      ['POST', `${BASE}/agent-income/${AGENT}/withdrawals/${REF}/cancel`],
    ]);
    expect(await readWithdrawals(AGENT, input(t))).toEqual({ kind: 'unreadable' });
  });

  it('refusals: insufficient, not ready, not cancellable, closed (404); no answer or 5xx is a safe retry', async () => {
    const t = transport(
      { status: 409, body: { code: 'AGENT_INCOME_INSUFFICIENT' } },
      { status: 409, body: { message: { code: 'AGENT_INCOME_PAYOUT_NOT_READY' } } },
      { status: 409, body: { code: 'AGENT_INCOME_WITHDRAWAL_NOT_CANCELLABLE' } },
      { status: 404, body: {} },
      { status: 503, body: {} },
      'throw',
    );
    const req = { amountMinor: '2000', currency: 'USD' as const, idempotencyKey: 'withdraw-000000000001' };
    expect(await submitWithdrawal(AGENT, req, input(t))).toMatchObject({ kind: 'refused', code: 'insufficient' });
    expect(await submitWithdrawal(AGENT, req, input(t))).toMatchObject({ kind: 'refused', code: 'not_ready' });
    expect(await cancelWithdrawal(AGENT, REF, input(t))).toMatchObject({ kind: 'refused', code: 'not_cancellable' });
    expect(await readWithdrawals(AGENT, input(t))).toMatchObject({ kind: 'refused', code: 'closed' });
    expect(await submitWithdrawal(AGENT, req, input(t))).toEqual({ kind: 'retry' });
    expect(await submitWithdrawal(AGENT, req, input(t))).toEqual({ kind: 'retry' });
    for (const code of ['insufficient', 'not_ready', 'not_cancellable', 'closed', 'other'] as const) expect(withdrawalRefusedWords(code).zh.length).toBeGreaterThan(0);
  });

  it('O-16 negative: someone else’s Agent is 404 to read, to withdraw and to cancel; a refusal is one request, never repeated', async () => {
    const OTHER = 'AGT-00000000';
    const t = transport({ status: 404, body: {} }, { status: 404, body: {} }, { status: 404, body: {} }, { status: 409, body: { code: 'AGENT_INCOME_INSUFFICIENT' } });
    const req = { amountMinor: '2000', currency: 'USD' as const, idempotencyKey: 'withdraw-000000000002' };
    expect(await readWithdrawals(OTHER, input(t))).toMatchObject({ kind: 'refused', code: 'closed', status: 404 });
    expect(await submitWithdrawal(OTHER, req, input(t))).toMatchObject({ kind: 'refused', code: 'closed', status: 404 });
    expect(await cancelWithdrawal(OTHER, REF, input(t))).toMatchObject({ kind: 'refused', code: 'closed', status: 404 });
    expect(t.calls).toHaveLength(3);
    expect(await submitWithdrawal(AGENT, req, input(t))).toMatchObject({ kind: 'refused', code: 'insufficient' });
    // Exactly one request per call: a refusal is shown as is and never sent again by the client.
    expect(t.calls).toHaveLength(4);
    // The request carries no balance or fee the phone worked out: amount, currency and key only.
    expect(Object.keys(t.calls[3].body as object).sort()).toEqual(['amountMinor', 'currency', 'idempotencyKey']);
  });

  it('O-16: the panel takes the amount ceiling from the server balance, marks test mode, and offers the web when not ready', () => {
    const panel = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinWithdrawPanel.tsx'), 'utf8');
    expect(panel).toContain('withdrawalAmountProblem(minor, balance.availableMinor)');
    expect(panel).toContain("balance.environment === 'test' ? (");
    expect(panel).toContain("setNotReady(result.code === 'not_ready');");
    expect(panel).toContain('{notReady && webUrl ? (');
    // Only the owner's tap sends: submitWithdrawal is called in one place, from confirm.
    expect(panel.match(/submitWithdrawal\(/g)).toHaveLength(1);
    const ledger = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinIncomeLedger.tsx'), 'utf8');
    expect(ledger).toContain('webUrl={webUrl} />');
  });

  it('sends nothing without a token, for an account UUID instead of the external id, or for a malformed withdrawal ref', async () => {
    const t = transport();
    expect(await submitWithdrawal(AGENT, { amountMinor: '2000', currency: 'USD', idempotencyKey: 'withdraw-000000000001' }, { baseUrl: BASE, token: '', transport: t })).toMatchObject({ kind: 'refused' });
    expect(await readWithdrawals('75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a', input(t))).toMatchObject({ kind: 'refused' });
    expect(await cancelWithdrawal(AGENT, '../x', input(t))).toMatchObject({ kind: 'refused' });
    expect(t.calls).toHaveLength(0);
  });

  it('amounts: at least 10.00, at most 可提; only USD/SGD with something withdrawable is a source; keys are random and well-formed', () => {
    expect(majorToMinor('20')).toBe('2000');
    expect(majorToMinor('20.5')).toBe('2050');
    expect(majorToMinor('-1')).toBeNull();
    expect(majorToMinor('1.234')).toBeNull();
    expect(withdrawalAmountProblem('999', '5000')?.zh).toContain('最少');
    // fix7 F-16: an amount that is filled in (0.25) is not told to enter an amount.
    expect(withdrawalAmountProblem('25', '25')?.zh).toBe('最少提 10.00。');
    expect(withdrawalAmountProblem(null, '5000')?.zh).toBe('请输入金额，最少 10.00。');
    expect(withdrawalAmountProblem('5001', '5000')?.zh).toContain('不能超过');
    expect(withdrawalAmountProblem(null, '5000')).not.toBeNull();
    expect(withdrawalAmountProblem('5000', '5000')).toBeNull();
    const b = (currency: string, availableMinor: string) => ({ currency, environment: 'test', availableMinor, earnedMinor: '0' }) as never;
    expect(withdrawableBalance([b('MYR', '5000'), b('USD', '0'), b('SGD', '3000')])).toMatchObject({ currency: 'SGD' });
    expect(withdrawableBalance([b('USD', '0'), b('USD', '-5')])).toBeNull();
    const k1 = newWithdrawalKey();
    expect(k1).toMatch(/^withdraw-[0-9a-f]{24}$/);
    expect(newWithdrawalKey()).not.toBe(k1);
  });

  it('state words: 已提交, 处理中, 已完成（测试） for a finished test one, 已撤回', () => {
    expect(withdrawalStateWords({ state: 'pending', environment: 'test' }).zh).toBe('已提交');
    expect(withdrawalStateWords({ state: 'processing', environment: 'test' }).zh).toBe('处理中');
    expect(withdrawalStateWords({ state: 'paid', environment: 'test' }).zh).toBe('已完成（测试，没有真的打款）');
    expect(withdrawalStateWords({ state: 'paid', environment: 'live' }).zh).toBe('已完成');
    expect(withdrawalStateWords({ state: 'cancelled', environment: 'test' }).zh).toContain('已撤回');
  });

  it('the panel shows only behind the server marker; a retry keeps its key; 撤回 only while cancellable; no English in the Chinese words', () => {
    const screens = path.resolve(__dirname, '..', '..', 'screens', 'four-zone');
    const ledger = fs.readFileSync(path.join(screens, 'TwinIncomeLedger.tsx'), 'utf8');
    const panel = fs.readFileSync(path.join(screens, 'TwinWithdrawPanel.tsx'), 'utf8');
    expect(ledger).toContain("summary.withdrawalFlow === 'v1' && agentRef ? (");
    expect(ledger).toContain('testID="twin-income-withdraw-web"');
    // The key is made once per confirmed amount (review), and reused by confirm.
    expect(panel).toContain("setStep({ kind: 'confirm', minor: minor as string, key: newWithdrawalKey() });");
    expect(panel).toContain('idempotencyKey: step.key');
    expect(panel.match(/newWithdrawalKey\(\)/g)).toHaveLength(1);
    expect(panel).toContain('{record.cancellable ? (');
    for (const zh of panel.match(/zh: '[^']*'/g) ?? []) expect(zh).not.toMatch(/[A-Za-z]{3,}/);
  });
});
