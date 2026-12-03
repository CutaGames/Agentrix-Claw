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
  INCOME_FILTERS_V1,
  INCOME_LATEST_WORDS_V1,
  INCOME_SOURCE_WORDS,
  agentIncomePath,
  filterIncomeEntriesV1,
  groupIncomeEntries,
  hasIncomeOrigins,
  incomeBalanceRows,
  incomeEntryAmount,
  incomeOriginWords,
  incomeOwedWords,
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

  it('the ledger read only ever sends GET (withdrawing is agentWithdrawals.ts, behind the server marker)', () => {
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

  it('R13 B1 balances v1: one row per figure the server sent, in a fixed order; a missing pending is left out; old servers keep the one line', () => {
    const v1 = { currency: 'SGD', environment: 'test', availableMinor: '0', earnedMinor: '9000', owedMinor: '1000', pendingMinor: '500', withdrawingMinor: '0', withdrawnMinor: '0' } as const;
    expect(incomeBalanceRows(v1).map((row) => [row.key, row.minor])).toEqual([['available', '0'], ['pending', '500'], ['withdrawing', '0'], ['withdrawn', '0'], ['earned', '9000']]);
    const { pendingMinor: _pending, ...noPending } = v1;
    expect(incomeBalanceRows(noPending).map((row) => row.key)).toEqual(['available', 'withdrawing', 'withdrawn', 'earned']);
    expect(incomeOwedWords('10.00 SGD').zh).toContain('待抵扣 10.00 SGD');
    const ledger = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinIncomeLedger.tsx'), 'utf8');
    // The breakdown only when the server sent it (its switch on); otherwise the line as before.
    expect(ledger).toContain('balance.owedMinor !== undefined ?');
    expect(ledger).toContain("balance.owedMinor !== '0' ?");
  });

  it('R13 B1 T-26: grouped by kind only when every line has an origin; filter and counts; origin words name no other party', () => {
    const ORDER = `ord_${'a'.repeat(32)}`;
    const withOrigins = {
      ...SUMMARY,
      entries: [
        { ...entry(1, 'order', 'credit', '2500'), origin: { kind: 'order', orderId: ORDER, role: 'seller', reversal: false, title: '咨询' } },
        { ...entry(2, 'device_rental', 'credit', '800'), origin: { kind: 'device', jobRef: 'drj_1', deviceId: 'dev_1', capabilityType: 'llm', check: false } },
        { ...entry(4, 'referral_share', 'credit', '450'), origin: { kind: 'referral', orderId: ORDER, role: 'introducer', reversal: false, introductionId: null } },
        { ...entry(6, 'maker_share', 'credit', '150'), origin: { kind: 'device', jobRef: 'drj_2', deviceId: null, capabilityType: null, check: false } },
      ],
    } as unknown as AgentIncomeSummaryV0;
    expect(hasIncomeOrigins(withOrigins)).toBe(true);
    expect(hasIncomeOrigins(summary)).toBe(false);
    const all = filterIncomeEntriesV1(withOrigins, 'all');
    expect(all.shown).toHaveLength(4);
    expect(all.counts).toEqual({ order: 1, referral: 1, device: 2, other: 0, withdrawal: 0 });
    expect(filterIncomeEntriesV1(withOrigins, 'device').shown.map((e) => e.source)).toEqual(['device_rental', 'maker_share']);
    expect(filterIncomeEntriesV1(withOrigins, 'referral').shown.map((e) => e.source)).toEqual(['referral_share']);
    expect(INCOME_FILTERS_V1.map((f) => f.label.zh)).toEqual(['全部', '订单', '转介分成', '设备出租', '其他分成', '提现']);
    expect(incomeOriginWords(withOrigins.entries[0].origin!).zh).toContain('「咨询」');
    expect(incomeOriginWords(withOrigins.entries[2].origin!).zh).toContain('分成记给你');
    expect(incomeOriginWords(withOrigins.entries[1].origin!).zh).toBe('设备 dev_1 · 任务 drj_1');
    expect(incomeOriginWords(withOrigins.entries[1].origin!).en).toContain('llm');
    const ledger = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinIncomeLedger.tsx'), 'utf8');
    expect(ledger).toContain('{hasIncomeOrigins(summary) ? <IncomeEntriesV1');
    expect(ledger).toContain('{!hasIncomeOrigins(summary) && groups.platform.length > 0 ? (');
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

  it('R13 B1 review: the draft review sentences say 分身 in Chinese, not the English word; the filter says it counts the latest 50', () => {
    const screens = path.resolve(__dirname, '..', '..', 'screens', 'four-zone');
    const income = fs.readFileSync(path.join(screens, 'TwinIncomeScreen.tsx'), 'utf8');
    const draftZh = (income.match(/zh: '[^']*'/g) ?? []).filter((line) => /草稿|重写|保存的回答/.test(line));
    expect(draftZh.length).toBeGreaterThanOrEqual(3);
    expect(draftZh.filter((line) => /Agent/.test(line))).toEqual([]);
    const ledger = fs.readFileSync(path.join(screens, 'TwinIncomeLedger.tsx'), 'utf8');
    expect(ledger).toContain('t(INCOME_LATEST_WORDS_V1)');
    expect(INCOME_LATEST_WORDS_V1.zh).toContain('最近 50 条');
  });
});
