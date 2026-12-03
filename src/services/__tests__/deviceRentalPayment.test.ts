/**
 * R13 rpay on the phone (deviceRental.ts): open a test-card or testnet-stablecoin payment for one order, confirm it, order
 * with it, cancel; the seller's testnet payout address. Switch off: the screen shows none of it and orders as before.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import {
  createMobileDeviceRentalClient,
  DEVICE_RENTAL_FAILURE_COPY,
  DEVICE_RENTAL_PAYMENT_COPY,
  deviceRentalPaymentMobileEnabled,
  RENTAL_PAYMENT_STATUS_COPY,
  rentalChargeLine,
  rentalFailureOf,
  rentalPaymentLegLine,
} from '../deviceRental';

const AGENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OFFER = `dro_${'1'.repeat(32)}`;
const PAY = `drp_${'4'.repeat(32)}`;
const TX = `0x${'ab'.repeat(32)}`;
const ADDR = `0x${'5e'.repeat(20)}`;

function deps(answers: HttpResponseV1[]) {
  const seen: HttpRequestV1[] = [];
  const transport: HttpTransportV1 = { request: jest.fn(async (req) => (seen.push(req), answers.shift() ?? { status: 500, headers: {}, body: null })) };
  return { client: createMobileDeviceRentalClient({ transport, baseUrl: 'https://api.example.test/api', token: () => 'tok' }), seen };
}
const res = (status: number, body: unknown): HttpResponseV1 => ({ status, headers: {}, body });
const view = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1, paymentRef: PAY, role: 'buyer', method: 'stablecoin_testnet', status: 'awaiting_payment', environment: 'test', amountCents: 100, currency: 'USD',
  chargeCurrency: null, offerRef: OFFER, jobRef: null, createdAt: '2026-12-03T06:00:00.000Z', expiresAt: '2026-12-03T06:30:00.000Z', paidAt: null, checkoutUrl: null,
  stablecoin: { network: 'bsc_testnet', chainId: 97, tokenSymbol: 'USDT', tokenAddress: `0x${'33'.repeat(20)}`, decimals: 18, receiveAddress: `0x${'77'.repeat(20)}`, amountBase: '1000000000000001234', amountDisplay: '1.000000000000001234', minConfirmations: 3, txHash: null, explorerTxPrefix: 'https://testnet.bscscan.com/tx/' },
  release: null, refund: null, ...over,
});

describe('deviceRental payments (R13 rpay)', () => {
  it('is off unless the build value is exactly 1', () => {
    expect(deviceRentalPaymentMobileEnabled('1')).toBe(true);
    for (const v of [undefined, '0', 'true', '']) expect(deviceRentalPaymentMobileEnabled(v)).toBe(false);
  });

  it('open: the same fields as the order plus the method (and the network for a stablecoin); a seller view is unreadable', async () => {
    const { client, seen } = deps([res(200, view()), res(200, view({ role: 'seller' }))]);
    const opened = await client.openPayment({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 4, input: 'Summarise.', method: 'stablecoin_testnet' });
    expect(opened).toMatchObject({ ok: true, value: { paymentRef: PAY, stablecoin: { amountDisplay: '1.000000000000001234' } } });
    expect(seen[0]).toMatchObject({ method: 'POST', path: 'https://api.example.test/api/device-rental/payments', body: { offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 4, input: 'Summarise.', method: 'stablecoin_testnet', network: 'bsc_testnet' } });
    expect(await client.openPayment({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 4, input: 'x', method: 'stripe_test_card' })).toEqual({ ok: false, failure: 'unreadable' });
    expect(seen[1].body).not.toHaveProperty('network');
    for (const bad of [{ method: 'paypal' }, { maxUnits: 0 }, { input: ' ' }, { offerRef: 'x' }]) {
      expect(await client.openPayment({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 1, input: 'x', method: 'stripe_test_card', ...bad } as never)).toEqual({ ok: false, failure: 'invalid' });
    }
    expect(seen).toHaveLength(2);
  });

  it('confirm with the transaction hash; order with the payment; cancel; refusals mapped', async () => {
    const { client, seen } = deps([
      res(409, { code: 'DEVICE_RENTAL_PAYMENT_NOT_PAID', current: { confirmations: 1 } }),
      res(200, view({ status: 'paid', paidAt: '2026-12-03T06:05:00.000Z' })),
      res(409, { code: 'DEVICE_RENTAL_PAYMENT_NOT_USABLE' }),
      res(200, view({ status: 'cancelled' })),
    ]);
    expect(await client.confirmPayment(PAY, TX)).toEqual({ ok: false, failure: 'not_paid' });
    expect(seen[0]).toMatchObject({ method: 'POST', path: `https://api.example.test/api/device-rental/payments/${PAY}/confirm`, body: { txHash: TX } });
    expect(await client.confirmPayment(PAY, TX)).toMatchObject({ ok: true, value: { status: 'paid' } });
    expect(await client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 4, input: 'Summarise.', paymentRef: PAY })).toEqual({ ok: false, failure: 'payment_not_usable' });
    expect(seen[2].body).toEqual({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 4, input: 'Summarise.', paymentRef: PAY });
    expect(await client.cancelPayment(PAY)).toMatchObject({ ok: true, value: { status: 'cancelled' } });
    expect(await client.confirmPayment(PAY, 'not-a-hash')).toEqual({ ok: false, failure: 'invalid' });
    expect(await client.order({ offerRef: OFFER, buyerAgentAccountId: AGENT, maxUnits: 1, input: 'x', paymentRef: 'drp_x' })).toEqual({ ok: false, failure: 'invalid' });
    expect(seen).toHaveLength(4);
    expect(rentalFailureOf(409, { code: 'DEVICE_RENTAL_PAYMENT_TX_MISMATCH' })).toBe('tx_mismatch');
    expect(rentalFailureOf(409, { code: 'DEVICE_RENTAL_PAYMENT_TX_USED' })).toBe('tx_used');
    expect(rentalFailureOf(409, { code: 'DEVICE_RENTAL_PAYMENT_SELLER_NOT_READY' })).toBe('seller_not_ready');
    expect(rentalFailureOf(503, { code: 'DEVICE_RENTAL_PAYMENT_UNAVAILABLE' })).toBe('payment_unavailable');
    expect(rentalFailureOf(402, { code: 'DEVICE_RENTAL_PAYMENT_REQUIRED' })).toBe('payment_required');
    expect(rentalFailureOf(400, { code: 'DEVICE_RENTAL_PAYMENT_INVALID', field: 'amount_below_minimum' })).toBe('below_minimum');
  });

  it('payout address: read, set, clear; a bad address is not sent', async () => {
    const { client, seen } = deps([res(200, { network: 'bsc_testnet', address: null }), res(200, { network: 'bsc_testnet', address: ADDR }), res(200, { network: 'bsc_testnet', address: null })]);
    expect(await client.payoutAddress()).toEqual({ ok: true, value: null });
    expect(await client.setPayoutAddress(ADDR)).toEqual({ ok: true, value: ADDR });
    expect(seen[1]).toMatchObject({ method: 'PUT', path: 'https://api.example.test/api/device-rental/payout-address', body: { network: 'bsc_testnet', address: ADDR } });
    expect(await client.setPayoutAddress(null)).toEqual({ ok: true, value: null });
    expect(await client.setPayoutAddress('0x123')).toEqual({ ok: false, failure: 'invalid' });
    expect(seen).toHaveLength(3);
  });

  it('words: legs, the card currency, statuses; the Chinese has no English words', () => {
    const settled = view({ status: 'released', release: { amountCents: 60, state: 'sent', ref: 'tr_1', waitingFor: null }, refund: { amountCents: 40, state: 'due', ref: null, waitingFor: 'seller_not_ready' } }) as never;
    expect(rentalPaymentLegLine(settled, 'release')).toEqual({ zh: '给卖方 0.60 美元：已转出', en: 'To the seller $0.60: sent' });
    expect(rentalPaymentLegLine(settled, 'refund')?.zh).toBe('退回买方 0.40 美元：等着（对方还没开通收款）');
    expect(rentalChargeLine(view({ method: 'stripe_test_card', chargeCurrency: 'HKD', stablecoin: null }) as never)?.zh).toBe('付款页收 1.00 港币（测试模式，按同样的数字收，没有汇率）');
    expect(rentalChargeLine(view() as never)).toBeNull();
    const zh = [
      ...Object.values(DEVICE_RENTAL_PAYMENT_COPY).map((c) => c.zh),
      ...Object.values(RENTAL_PAYMENT_STATUS_COPY).map((c) => c.zh),
      ...['payment_unavailable', 'seller_not_ready', 'not_paid', 'tx_mismatch', 'tx_used', 'payment_not_usable', 'payment_required', 'not_cancellable', 'below_minimum'].map((k) => DEVICE_RENTAL_FAILURE_COPY[k as keyof typeof DEVICE_RENTAL_FAILURE_COPY].zh),
    ];
    for (const text of zh) expect({ text, english: /[A-Za-z]/.test(text) }).toEqual({ text, english: false });
  });

  it('the screen: the payment choice and the payments block only behind the switch; a payment locks the order fields', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'screens', 'four-zone', 'DeviceRentalScreen.tsx'), 'utf8');
    expect(source).toMatch(/\{DEVICE_RENTAL_PAYMENT_MOBILE_ENABLED \? \(\s*<View testID="device-rental-pay-choice">/);
    expect(source).toContain('{DEVICE_RENTAL_PAYMENT_MOBILE_ENABLED ? <PaymentsSection /> : null}');
    expect(source).toContain('const needsPayment = DEVICE_RENTAL_PAYMENT_MOBILE_ENABLED && choice !== \'test_ledger\';');
    expect(source).toMatch(/editable=\{!locked\}[^\n]*setTask/);
    expect(source).toMatch(/editable=\{!locked\}[^\n]*setMaxUnits/);
  });
});
