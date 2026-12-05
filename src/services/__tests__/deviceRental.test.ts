/**
 * T-24 on the phone (deviceRental.ts): rent out, order with the approval round trip, read the device receipt.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import type { MachineActionReceiptViewV1 } from '../../../shared/types/machine-task';
import {
  approvalRefOf,
  createMobileDeviceRentalClient,
  DEVICE_RENTAL_COPY,
  deviceRentalMobileEnabled,
  rentalFailureOf,
  rentalOrderMaxLine,
  rentalOfferTitle,
  rentalReceiptLines,
  rentalRuleFromDraft,
} from '../deviceRental';

const AGENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OFFER = `dro_${'1'.repeat(32)}`;
const JOB = `drj_${'2'.repeat(32)}`;
const SPA = `spa_${'3'.repeat(32)}`;

function deps(answers: HttpResponseV1[], token: string | null = 'tok') {
  const seen: HttpRequestV1[] = [];
  const transport: HttpTransportV1 = { request: jest.fn(async (req) => (seen.push(req), answers.shift() ?? { status: 500, headers: {}, body: null })) };
  return { client: createMobileDeviceRentalClient({ transport, baseUrl: 'https://api.example.test/api', token: () => token }), seen };
}
const res = (status: number, body: unknown): HttpResponseV1 => ({ status, headers: {}, body });
const job = { schemaVersion: 0, jobRef: JOB, offerRef: OFFER, role: 'buyer', capabilityType: 'llm.generate.v1', unit: 'job', priceCentsPerUnit: 25, maxUnits: 2, maxAmountCents: 50, status: 'pending', escrowState: 'held', unitsUsed: null, amountCents: null, resultDigest: null, output: null, createdAt: '2026-12-03T00:00:00.000Z', finishedAt: null };

describe('deviceRental (T-24)', () => {
  it("fix8 N-3: offers are titled with the seller Agent's name and the device kind, never the Agent id; duplicates are listed once", async () => {
    expect(rentalOfferTitle({ sellerAgentName: '小美的 Agent', deviceKind: 'desktop' })).toEqual({ zh: '小美的 Agent 的电脑', en: "小美的 Agent's computer" });
    expect(rentalOfferTitle({ deviceKind: 'mobile' }).zh).toBe('别人的手机');
    expect(rentalOfferTitle({}).zh).toBe('别人的设备');
    // fix8 review M1: the screen passes the whole offer, so two sellers with the same name differ by the last 4 of the Agent id.
    expect(rentalOfferTitle({ sellerAgentName: '小美的 Agent', deviceKind: 'desktop', sellerAgentId: 'AGT-1-aaaaa1b2' }).zh).toBe('小美的 Agent 的电脑 · …a1b2');
    expect(rentalOfferTitle({ sellerAgentName: '小美的 Agent', deviceKind: 'desktop', sellerAgentId: 'AGT-2-bbbbc3d4' }).zh).toBe('小美的 Agent 的电脑 · …c3d4');
    const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'DeviceRentalScreen.tsx'), 'utf8');
    expect(screen).toContain('${t(rentalOfferTitle(offer))} · ${t(DEVICE_RENTAL_COPY.priceLine)}');
    expect(screen).not.toContain('${offer.sellerAgentId} ·');

    const offer = (ref: string, extra: Record<string, unknown> = {}) => ({
      schemaVersion: 0, offerRef: ref, sellerAgentId: 'AGT-seller-1', capabilityType: 'llm.generate.v1', unit: 'job', priceCentsPerUnit: 25,
      limits: { maxOutputTokens: 1024 }, verification: 'none', assurance: 'device_key', reputation: { completedJobs: 3, completionRateBps: 10000, disputes: 0 }, availableNow: true, ...extra,
    });
    const { client } = deps([res(200, { items: [offer(OFFER), offer(`dro_${'4'.repeat(32)}`), offer(`dro_${'5'.repeat(32)}`, { priceCentsPerUnit: 30 })] })]);
    const listed = await client.offers();
    expect(listed.ok === true ? listed.value.map((o) => o.offerRef) : null).toEqual([OFFER, `dro_${'5'.repeat(32)}`]);
  });

  it('is off unless the build value is exactly 1', () => {
    expect(deviceRentalMobileEnabled('1')).toBe(true);
    for (const v of [undefined, '0', 'true', '']) expect(deviceRentalMobileEnabled(v)).toBe(false);
  });

  it('order: the body has only what the server reads; over the no-approval amount the 409 gives the card reference', async () => {
    const { client, seen } = deps([
      res(409, { success: false, code: 'DEVICE_RENTAL_APPROVAL_REQUIRED', current: { approvalRef: SPA } }),
      res(200, job),
    ]);
    const first = await client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 2, input: 'Summarise.' });
    expect(first).toEqual({ ok: false, failure: 'approval_required', approvalRef: SPA });
    expect(seen[0]).toMatchObject({ method: 'POST', path: 'https://api.example.test/api/device-rental/jobs', body: { offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 2, input: 'Summarise.' } });
    const again = await client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 2, input: 'Summarise.', approvalRef: SPA });
    expect(again).toMatchObject({ ok: true, job: { jobRef: JOB } });
    expect(seen[1].body).toEqual({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 2, input: 'Summarise.', approvalRef: SPA });
  });

  it('order refusals: checked before sending; server answers mapped, never read as ordered', async () => {
    const { client, seen } = deps([
      res(409, { code: 'DEVICE_RENTAL_BUDGET_DENIED' }),
      res(409, { code: 'DEVICE_RENTAL_APPROVAL_NOT_USABLE' }),
      res(409, { code: 'DEVICE_RENTAL_OWN_OFFER' }),
      res(404, {}),
      res(200, { ...job, role: 'seller' }),
    ]);
    for (const failure of ['budget_denied', 'approval_not_usable', 'own_offer', 'not_open', 'unreadable']) {
      await expect(client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 1, input: 'x' })).resolves.toEqual({ ok: false, failure });
    }
    for (const bad of [{ offerRef: 'dro_x' }, { buyerAgentAccountId: 'nope' }, { maxUnits: 0 }, { input: '  ' }, { approvalRef: 'spa_x' }]) {
      await expect(client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 1, input: 'x', ...bad })).resolves.toEqual({ ok: false, failure: 'invalid' });
    }
    expect(seen).toHaveLength(5);
    expect(approvalRefOf({ approvalRef: SPA })).toBeNull();
    expect(approvalRefOf({ current: { approvalRef: 'spa_bad' } })).toBeNull();
  });

  it('the rule keeps who the device already serves, adds renting, and passes the contract check', () => {
    const existing = { deviceId: 'dev_1', capabilityType: 'llm.generate.v1', audience: ['own_agents' as const], windows: ['09:00-17:00'], timezone: 'UTC', requireIdle: true, requireOnPower: false, approval: 'every_time' as const, revision: 4 };
    const built = rentalRuleFromDraft(existing, 'dev_1', { windows: '00:00-00:00', priceDollars: '0.25', maxJobsPerDay: '10' }, 'Asia/Shanghai');
    expect(built).toMatchObject({ ok: true, priceCents: 25, maxJobs: 10, rule: { audience: ['own_agents', 'other_agents'], approval: 'every_time', requireIdle: true, revision: 4, minPriceCentsPerJob: 25, maxJobsPerDay: 10, timezone: 'Asia/Shanghai' } });
    expect(rentalRuleFromDraft(null, 'dev_1', { windows: '00:00-00:00', priceDollars: '0.25', maxJobsPerDay: '10' }, 'UTC')).toMatchObject({ ok: true, rule: { approval: 'first_time', revision: 0 } });
    for (const bad of [{ priceDollars: '0' }, { priceDollars: '-1' }, { maxJobsPerDay: '0' }, { windows: '' }, { windows: '25:00-01:00' }]) {
      expect(rentalRuleFromDraft(null, 'dev_1', { windows: '00:00-00:00', priceDollars: '1', maxJobsPerDay: '1', ...bad }, 'UTC')).toEqual({ ok: false });
    }
  });

  it('the receipt says who, what, how long, how much, and only what the server checks say about the signatures', () => {
    const view = {
      schemaVersion: 1, receiptRef: `mar_${'4'.repeat(32)}`, taskRef: JOB, role: 'buyer',
      claims: { environment: 'test', capabilityType: 'llm.generate.v1', sellerAgentId: 'AGT-seller-1', outcome: 'completed', unitsUsed: 2, priceCentsPerUnit: 25, maxAmountCents: 40, startedAt: '2026-12-03T00:00:00.000Z', deviceFinishedAt: '2026-12-03T00:00:30.000Z' },
      checks: { platformSignature: 'valid', deviceSignature: 'valid' },
      deviceProof: null, platformJws: 'a.b.c',
    } as unknown as MachineActionReceiptViewV1;
    const lines = rentalReceiptLines(view);
    expect(lines.who.zh).toContain('AGT-seller-1');
    expect(lines.what.zh).toContain('本地模型推理');
    expect(lines.howLong.zh).toContain('30 秒');
    expect(lines.howMuch.zh).toBe('0.40 美元 · 测试账，不是真钱');
    expect(lines.signatureOk).toBe(true);
    expect(rentalReceiptLines({ ...view, checks: { platformSignature: 'valid', deviceSignature: 'invalid' } } as never).signatureOk).toBe(false);
    expect(rentalReceiptLines({ ...view, checks: { platformSignature: 'invalid', deviceSignature: 'valid' } } as never).signatureOk).toBe(false);
    // Review L8: "test ledger" is what the receipt says about itself; a receipt from another environment does not get it.
    const live = rentalReceiptLines({ ...view, claims: { ...view.claims, environment: 'live' } } as never);
    expect(live.howMuch).toEqual({ zh: '0.40 美元', en: '$0.40' });
  });

  it('review L7: the order page says the most the order can cost, and that the text goes to the other owner\'s device', () => {
    expect(rentalOrderMaxLine('3', 25)).toEqual({ zh: '这一单最多 0.75 美元', en: 'This order costs at most $0.75' });
    expect(rentalOrderMaxLine(' 40 ', 250)?.zh).toBe('这一单最多 100.00 美元');
    for (const bad of ['0', '', 'x', '12345', '-1']) expect(rentalOrderMaxLine(bad, 25)).toBeNull();
    expect(DEVICE_RENTAL_COPY.inputGoesOut.zh).toContain('对方主人的设备');
    const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/DeviceRentalScreen.tsx'), 'utf8');
    const form = screen.slice(screen.indexOf('function OrderForm'), screen.indexOf('function TaskList'));
    expect(form).toMatch(/rentalOrderMaxLine\(maxUnits, offer\.priceCentsPerUnit\)/);
    expect(form).toContain('DEVICE_RENTAL_COPY.inputGoesOut');
  });

  it('review L3 (phone side): while a card waits, the first order button is off; changing the order lets a new one be asked', () => {
    const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/DeviceRentalScreen.tsx'), 'utf8');
    const form = screen.slice(screen.indexOf('function OrderForm'), screen.indexOf('function TaskList'));
    // R13 rpay: with a payment chosen, the button also waits for the payment to be paid (`!canOrder`).
    expect(form).toMatch(/disabled=\{busy \|\| !offer\.availableNow \|\| approvalRef !== null(?: \|\| !canOrder)?\}[^\n]*testID="device-rental-order"/);
    expect(form).toMatch(/onChangeText=\{\(v\) => \{ setTask\(v\); setApprovalRef\(null\); \}\}/);
    expect(form).toMatch(/onChangeText=\{\(v\) => \{ setMaxUnits\(v\); setApprovalRef\(null\); \}\}/);
  });

  it('receipts and lists: only a well-formed ref is asked; a receipt for another task is unreadable', async () => {
    const { client, seen } = deps([res(200, { schemaVersion: 1, receiptRef: 'x' })]);
    await expect(client.receipt(JOB)).resolves.toEqual({ ok: false, failure: 'unreadable' });
    await expect(client.receipt('../x')).resolves.toEqual({ ok: false, failure: 'invalid' });
    expect(seen).toHaveLength(1);
    expect(seen[0].path).toBe(`https://api.example.test/api/machine-tasks/${JOB}/receipt`);
    expect(rentalFailureOf(503, { code: 'DEVICE_RENTAL_GATES_NOT_PASSED' })).toBe('gates_closed');
  });

  it('source guard: the screen sends nothing itself and never shows money as real', () => {
    const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/DeviceRentalScreen.tsx'), 'utf8');
    expect(screen).not.toMatch(/transport\.request|fetch\(|apiFetch/);
    expect(screen).toContain('DEVICE_RENTAL_COPY.testMode');
  });
});
