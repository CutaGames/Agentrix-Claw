/**
 * A6 / IOS-6: the income ledger on the phone. Read-only; orders are not repeated; test-mode lines say they are not real money;
 * the phone never sends a withdrawal.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { AGENT_INCOME_SOURCES_V1, type AgentIncomeSummaryV0 } from '../../../shared/types/agent-income';
import {
  INCOME_SOURCE_WORDS,
  agentIncomePath,
  groupIncomeEntries,
  incomeEntryAmount,
  minorToMajor,
  readAgentIncome,
} from '../agentIncome';
import { getTwinIncomeWebUrl } from '../webHandoff';

const BASE = 'https://api.example.test/api';
const AGENT = 'AGT-7F3A91C2';
const base = { baseUrl: BASE, token: 'tok' };
const hex = (n: number) => n.toString(16).padStart(32, '0');
const entry = (n: number, source: string, direction: 'credit' | 'debit', amountMinor: string, environment: 'test' | 'live' = 'test') => ({
  entryRef: `aie_${hex(n)}`,
  source,
  sourceRef: `ref_${n}`,
  direction,
  amountMinor,
  currency: 'USD',
  environment,
  withdrawable: source !== 'order',
  at: '2026-12-01T01:00:00Z',
});
const SUMMARY = {
  schemaVersion: 0,
  agentId: AGENT,
  balances: [{ currency: 'USD', environment: 'test', availableMinor: '1250', earnedMinor: '4000' }],
  entries: [
    entry(1, 'order', 'credit', '2500'),
    entry(2, 'device_rental', 'credit', '800'),
    entry(3, 'skill_share', 'credit', '300'),
    entry(4, 'referral_share', 'credit', '450'),
    entry(5, 'withdrawal', 'debit', '1000'),
    entry(6, 'maker_share', 'credit', '150'),
    entry(7, 'withdrawal_reversal', 'credit', '1000'),
  ],
};

function transport(answer: { status: number; body: unknown } | 'throw'): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      if (answer === 'throw') throw new Error('offline');
      return { status: answer.status, headers: {}, body: answer.body };
    },
  };
}

describe('readAgentIncome', () => {
  it('reads the ledger with one GET and decodes it with the shared decoder', async () => {
    const t = transport({ status: 200, body: SUMMARY });
    const read = await readAgentIncome(AGENT, { ...base, transport: t });
    expect(read.kind).toBe('ready');
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ method: 'GET', path: `${BASE}${agentIncomePath(AGENT)}` });
    expect(agentIncomePath(AGENT)).toBe('/agent-income/AGT-7F3A91C2');
  });

  it('only ever sends GET (no withdrawal from the phone)', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '..', 'agentIncome.ts'), 'utf8');
    expect(source).not.toMatch(/method: 'POST'|idempotencyKey|\/withdrawals/);
  });

  it('a 404 means closed (nothing shown), not an error', async () => {
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 404, body: {} }) })).toEqual({ kind: 'closed' });
  });

  it('failures: signed out, server trouble, offline, a body that does not decode, a ledger of another Agent', async () => {
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 401, body: {} }) })).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 503, body: {} }) })).toEqual({ kind: 'error', retryable: true });
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 400, body: {} }) })).toEqual({ kind: 'error', retryable: false });
    expect(await readAgentIncome(AGENT, { ...base, transport: transport('throw') })).toEqual({ kind: 'error', retryable: true });
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 200, body: { schemaVersion: 0, agentId: AGENT, balances: 'x', entries: [] } }) })).toEqual({ kind: 'error', retryable: false });
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 200, body: { ...SUMMARY, agentId: 'AGT-OTHER999' } }) })).toEqual({ kind: 'error', retryable: false });
    // one bad line voids the whole answer (shared decoder)
    expect(await readAgentIncome(AGENT, { ...base, transport: transport({ status: 200, body: { ...SUMMARY, entries: [{ ...SUMMARY.entries[0], source: 'nope' }] } }) })).toEqual({ kind: 'error', retryable: false });
  });

  it('sends nothing without a token, or without an external agent id (an account UUID is not one)', async () => {
    const t = transport({ status: 200, body: SUMMARY });
    expect(await readAgentIncome(AGENT, { baseUrl: BASE, token: '', transport: t })).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
    expect(await readAgentIncome(null, { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_ref_required' });
    expect(await readAgentIncome('75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a', { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_ref_required' });
    expect(t.calls).toHaveLength(0);
  });
});

describe('groups and words', () => {
  const summary = SUMMARY as unknown as AgentIncomeSummaryV0;

  it('rental and referral lines (with withdrawals and their reversals) are one group, skill and Maker shares the other, orders neither', () => {
    const groups = groupIncomeEntries(summary);
    expect(groups.platform.map((e) => e.source)).toEqual(['device_rental', 'referral_share', 'withdrawal', 'withdrawal_reversal']);
    expect(groups.shares.map((e) => e.source)).toEqual(['skill_share', 'maker_share']);
    expect([...groups.platform, ...groups.shares].some((e) => e.source === 'order')).toBe(false);
  });

  it('every ledger source has words in both languages', () => {
    for (const source of AGENT_INCOME_SOURCES_V1) {
      expect(INCOME_SOURCE_WORDS[source].zh.length).toBeGreaterThan(0);
      expect(INCOME_SOURCE_WORDS[source].en.length).toBeGreaterThan(0);
    }
    expect(INCOME_SOURCE_WORDS.skill_share.zh).toContain('测试账');
    expect(INCOME_SOURCE_WORDS.maker_share.zh).toContain('测试账');
  });

  it('formats minor units with two decimals and a sign for debits', () => {
    expect(minorToMajor('2000')).toBe('20.00');
    expect(minorToMajor('5')).toBe('0.05');
    expect(minorToMajor('-250')).toBe('-2.50');
    expect(incomeEntryAmount(summary.entries[4])).toBe('-10.00 USD');
    expect(incomeEntryAmount(summary.entries[1])).toBe('+8.00 USD');
  });

  it('the web income page link is built from a safe account id only', () => {
    expect(getTwinIncomeWebUrl('75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a', 'https://www.agentrix.top')).toBe(
      'https://www.agentrix.top/agents/75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a/twin/income',
    );
    expect(getTwinIncomeWebUrl('../x')).toBeNull();
    expect(getTwinIncomeWebUrl(null)).toBeNull();
  });

  it('the screen shows the ledger above the orders, marks test mode, and has no amount box or withdraw request', () => {
    const screens = path.resolve(__dirname, '..', '..', 'screens', 'four-zone');
    const income = fs.readFileSync(path.join(screens, 'TwinIncomeScreen.tsx'), 'utf8');
    const ledger = fs.readFileSync(path.join(screens, 'TwinIncomeLedger.tsx'), 'utf8');
    expect(income).toContain('<TwinIncomeLedger agentRef={sellerAgentRef} agentAccountId={agentAccountId} />');
    expect(income.indexOf('<TwinIncomeLedger')).toBeLessThan(income.indexOf('orders.map((order, orderIndex)'));
    expect(ledger).toContain("entry.environment === 'test' ? t(INCOME_TEST_MODE_WORDS)");
    expect(ledger).toContain("balance.environment === 'test' ? t(INCOME_TEST_MODE_WORDS)");
    expect(ledger).not.toMatch(/TextInput|useMutation|withdraw\(/);
  });
});
