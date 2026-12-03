/**
 * R13 rpay (12-03): paying for a rented device with a Stripe **test** card or a **testnet** stablecoin, and paying the
 * seller out the same way. Backend, phone and web read this file.
 *
 * - Off unless `DEVICE_RENTAL_PAYMENT_V1_ENABLED` is exactly `1` (the routes answer 404). Off, the rental is exactly the
 *   test ledger it always was.
 * - A payment is made for one rental order (the same body `POST /device-rental/jobs` takes; the server keeps only its
 *   digest), paid, then used by exactly one job (`paymentRef` on the order). It cannot pay a second job, another order,
 *   or another buyer's order.
 * - The job's money then follows the escrow: released to the seller (what the job used; the rest of the hold goes back to
 *   the buyer), or refunded to the buyer (timeout, failure, dispute). A paid payment that no job used is refunded.
 * - `stripe_test_card`: a Stripe Checkout in test mode, test key only; the seller is paid by a transfer to its Connect
 *   **test** account. `stablecoin_testnet`: a transfer of a test stablecoin on a testnet (v1: BSC testnet, chain 97, test
 *   USDT) to the platform's test address, of an exact amount; the seller is paid to the testnet address it registered.
 *   No main network and no live key anywhere on these paths.
 */

export const DEVICE_RENTAL_PAYMENT_V1_FLAG = 'DEVICE_RENTAL_PAYMENT_V1_ENABLED';
/** With this also `1`, an order without `paymentRef` is refused (402). Off: paying is optional (staging keeps the plain test ledger). */
export const DEVICE_RENTAL_PAYMENT_REQUIRED_FLAG = 'DEVICE_RENTAL_PAYMENT_REQUIRED';

export const DEVICE_RENTAL_PAYMENT_METHODS_V1 = ['stripe_test_card', 'stablecoin_testnet'] as const;
export type DeviceRentalPaymentMethodV1 = (typeof DEVICE_RENTAL_PAYMENT_METHODS_V1)[number];

/** v1 opens one test chain. Base Sepolia (84532, test USDC) is the next one; it is not accepted yet. */
export const DEVICE_RENTAL_STABLECOIN_NETWORKS_V1 = ['bsc_testnet'] as const;
export type DeviceRentalStablecoinNetworkV1 = (typeof DEVICE_RENTAL_STABLECOIN_NETWORKS_V1)[number];

/** A test card is charged in one of these (default USD; E312: staging's Hong Kong sandbox uses HKD). */
export const DEVICE_RENTAL_CHARGE_CURRENCIES_V1 = ['USD', 'HKD', 'SGD'] as const;
export type DeviceRentalChargeCurrencyV1 = (typeof DEVICE_RENTAL_CHARGE_CURRENCIES_V1)[number];
export function isChargeCurrencyV1(value: unknown): value is DeviceRentalChargeCurrencyV1 {
  return (DEVICE_RENTAL_CHARGE_CURRENCIES_V1 as readonly unknown[]).includes(value);
}

export const DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1 = /^drp_[0-9a-f]{32}$/;
export const DEVICE_RENTAL_TX_HASH_PATTERN_V1 = /^0x[0-9a-fA-F]{64}$/;
export const DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1 = /^0x[0-9a-fA-F]{40}$/;

export const DEVICE_RENTAL_PAYMENT_STATUSES_V1 = [
  'awaiting_payment',
  'paid',
  'used',
  'settling',
  'released',
  'refunded',
  'expired',
  'cancelled',
] as const;
export type DeviceRentalPaymentStatusV1 = (typeof DEVICE_RENTAL_PAYMENT_STATUSES_V1)[number];

/** One money leg after the job: to the seller (`release`) or back to the buyer (`refund`). */
export const DEVICE_RENTAL_PAYMENT_LEG_STATES_V1 = ['due', 'claimed', 'sending', 'sent'] as const;
export type DeviceRentalPaymentLegStateV1 = (typeof DEVICE_RENTAL_PAYMENT_LEG_STATES_V1)[number];

export interface DeviceRentalPaymentLegViewV1 {
  /** Cents for a card payment; for a stablecoin, cents of the stablecoin (the refund also carries the tiny tag amount). */
  amountCents: number;
  state: DeviceRentalPaymentLegStateV1;
  /** Stripe transfer / refund id, or the testnet transaction hash, once there is one. */
  ref: string | null;
  /** Why it is waiting (a reason code: `seller_not_ready`, `insufficient_test_token`…), or null. */
  waitingFor: string | null;
}

export interface DeviceRentalStablecoinInstructionsV1 {
  network: DeviceRentalStablecoinNetworkV1;
  chainId: number;
  tokenSymbol: string;
  tokenAddress: string;
  decimals: number;
  /** The platform's test address; pay exactly `amountBase` of `tokenAddress` to it. */
  receiveAddress: string;
  /** The exact amount in the token's smallest unit (a decimal string). It carries a small tag, so it names this payment only. */
  amountBase: string;
  /** The same amount in whole tokens, for people (`0.250000000000001234`). */
  amountDisplay: string;
  minConfirmations: number;
  /** The transaction the buyer handed in, once there is one. */
  txHash: string | null;
  explorerTxPrefix: string;
}

export interface DeviceRentalPaymentViewV1 {
  schemaVersion: 1;
  paymentRef: string;
  role: 'buyer' | 'seller';
  method: DeviceRentalPaymentMethodV1;
  status: DeviceRentalPaymentStatusV1;
  environment: 'test';
  /** The order's price, in US cents (the rental's prices are in USD). */
  amountCents: number;
  currency: 'USD';
  /**
   * A card payment's charge currency (`DEVICE_RENTAL_STRIPE_TEST_CURRENCY`; staging's Hong Kong sandbox charges HKD). The card
   * is charged `amountCents` minor units of it: test mode only, no exchange rate. Null for a stablecoin.
   */
  chargeCurrency: DeviceRentalChargeCurrencyV1 | null;
  offerRef: string;
  jobRef: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  /** Buyer only, while the checkout is open. */
  checkoutUrl: string | null;
  /** Buyer only, for a stablecoin payment. */
  stablecoin: DeviceRentalStablecoinInstructionsV1 | null;
  release: DeviceRentalPaymentLegViewV1 | null;
  refund: DeviceRentalPaymentLegViewV1 | null;
}

export interface DeviceRentalPaymentListV1 {
  items: DeviceRentalPaymentViewV1[];
}

export interface DeviceRentalPayoutAddressViewV1 {
  network: DeviceRentalStablecoinNetworkV1;
  address: string | null;
}

export const DEVICE_RENTAL_PAYMENT_ROUTES_V1 = {
  create: '/device-rental/payments',
  list: '/device-rental/payments',
  read: (paymentRef: string) => `/device-rental/payments/${paymentRef}`,
  confirm: (paymentRef: string) => `/device-rental/payments/${paymentRef}/confirm`,
  cancel: (paymentRef: string) => `/device-rental/payments/${paymentRef}/cancel`,
  payoutAddress: '/device-rental/payout-address',
} as const;

export const DEVICE_RENTAL_PAYMENT_ERROR_CODES_V1 = {
  notFound: 'DEVICE_RENTAL_PAYMENT_NOT_FOUND',
  invalid: 'DEVICE_RENTAL_PAYMENT_INVALID',
  /** A sign-in is needed (not an app or client token): payments and payout addresses move money. */
  signInRequired: 'DEVICE_RENTAL_PAYMENT_SIGN_IN_REQUIRED',
  /** The method is not configured here (no Stripe test key, no testnet RPC or test payer key). */
  unavailable: 'DEVICE_RENTAL_PAYMENT_UNAVAILABLE',
  /** The seller cannot be paid this way yet (no verified Connect test account, no testnet address). */
  sellerNotReady: 'DEVICE_RENTAL_PAYMENT_SELLER_NOT_READY',
  /** Not paid yet (checkout open, transfer not found or not confirmed enough). `current.confirmations` when known. */
  notPaid: 'DEVICE_RENTAL_PAYMENT_NOT_PAID',
  /** The transaction does not pay this payment: another token, address or amount, failed, too old, or another chain. */
  txMismatch: 'DEVICE_RENTAL_PAYMENT_TX_MISMATCH',
  /** The transaction already paid another payment. */
  txUsed: 'DEVICE_RENTAL_PAYMENT_TX_USED',
  /** The order sent with `paymentRef` cannot use it: not paid, used, another order, refunded or expired. */
  notUsable: 'DEVICE_RENTAL_PAYMENT_NOT_USABLE',
  /** `DEVICE_RENTAL_PAYMENT_REQUIRED` is on and the order came without `paymentRef`. */
  required: 'DEVICE_RENTAL_PAYMENT_REQUIRED',
  /** Cancel after the payment was used by a job: the job's escrow decides now. */
  notCancellable: 'DEVICE_RENTAL_PAYMENT_NOT_CANCELLABLE',
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const isIso = (v: unknown): v is string => typeof v === 'string' && ISO.test(v);
const isIsoOrNull = (v: unknown): v is string | null => v === null || isIso(v);
const isCents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000_000;

function decodeLeg(raw: unknown): DeviceRentalPaymentLegViewV1 | null | undefined {
  if (raw === null) return null;
  if (!isObject(raw)) return undefined;
  if (!isCents(raw.amountCents)) return undefined;
  if (!(DEVICE_RENTAL_PAYMENT_LEG_STATES_V1 as readonly unknown[]).includes(raw.state)) return undefined;
  if (raw.ref !== null && (typeof raw.ref !== 'string' || raw.ref.length > 80)) return undefined;
  if (raw.waitingFor !== null && (typeof raw.waitingFor !== 'string' || !/^[a-z0-9_]{1,40}$/.test(raw.waitingFor))) return undefined;
  return { amountCents: raw.amountCents, state: raw.state as DeviceRentalPaymentLegStateV1, ref: raw.ref as string | null, waitingFor: raw.waitingFor as string | null };
}

function decodeStablecoin(raw: unknown): DeviceRentalStablecoinInstructionsV1 | null | undefined {
  if (raw === null) return null;
  if (!isObject(raw)) return undefined;
  if (!(DEVICE_RENTAL_STABLECOIN_NETWORKS_V1 as readonly unknown[]).includes(raw.network)) return undefined;
  if (!Number.isInteger(raw.chainId) || typeof raw.tokenSymbol !== 'string' || !/^[A-Za-z0-9.]{1,12}$/.test(raw.tokenSymbol)) return undefined;
  if (typeof raw.tokenAddress !== 'string' || !DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1.test(raw.tokenAddress)) return undefined;
  if (typeof raw.receiveAddress !== 'string' || !DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1.test(raw.receiveAddress)) return undefined;
  if (!Number.isInteger(raw.decimals) || (raw.decimals as number) < 2 || (raw.decimals as number) > 30) return undefined;
  if (typeof raw.amountBase !== 'string' || !/^[1-9][0-9]{0,40}$/.test(raw.amountBase)) return undefined;
  if (typeof raw.amountDisplay !== 'string' || !/^[0-9]+(\.[0-9]+)?$/.test(raw.amountDisplay)) return undefined;
  if (!Number.isInteger(raw.minConfirmations) || (raw.minConfirmations as number) < 1) return undefined;
  if (raw.txHash !== null && (typeof raw.txHash !== 'string' || !DEVICE_RENTAL_TX_HASH_PATTERN_V1.test(raw.txHash))) return undefined;
  if (typeof raw.explorerTxPrefix !== 'string' || !/^https:\/\//.test(raw.explorerTxPrefix)) return undefined;
  return {
    network: raw.network as DeviceRentalStablecoinNetworkV1,
    chainId: raw.chainId as number,
    tokenSymbol: raw.tokenSymbol,
    tokenAddress: raw.tokenAddress,
    decimals: raw.decimals as number,
    receiveAddress: raw.receiveAddress,
    amountBase: raw.amountBase,
    amountDisplay: raw.amountDisplay,
    minConfirmations: raw.minConfirmations as number,
    txHash: raw.txHash as string | null,
    explorerTxPrefix: raw.explorerTxPrefix,
  };
}

/** Strict: anything off-shape is null (the client says it could not read the answer). */
export function decodeDeviceRentalPaymentViewV1(raw: unknown): DeviceRentalPaymentViewV1 | null {
  if (!isObject(raw) || raw.schemaVersion !== 1) return null;
  if (typeof raw.paymentRef !== 'string' || !DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1.test(raw.paymentRef)) return null;
  if (raw.role !== 'buyer' && raw.role !== 'seller') return null;
  if (!(DEVICE_RENTAL_PAYMENT_METHODS_V1 as readonly unknown[]).includes(raw.method)) return null;
  if (!(DEVICE_RENTAL_PAYMENT_STATUSES_V1 as readonly unknown[]).includes(raw.status)) return null;
  if (raw.environment !== 'test' || raw.currency !== 'USD' || !isCents(raw.amountCents) || raw.amountCents < 1) return null;
  if (raw.chargeCurrency !== null && !isChargeCurrencyV1(raw.chargeCurrency)) return null;
  if (typeof raw.offerRef !== 'string' || !/^dro_[0-9a-f]{32}$/.test(raw.offerRef)) return null;
  if (raw.jobRef !== null && (typeof raw.jobRef !== 'string' || !/^drj_[0-9a-f]{32}$/.test(raw.jobRef))) return null;
  if (!isIso(raw.createdAt) || !isIso(raw.expiresAt) || !isIsoOrNull(raw.paidAt)) return null;
  if (raw.checkoutUrl !== null && (typeof raw.checkoutUrl !== 'string' || !/^https:\/\/checkout\.stripe\.com\//.test(raw.checkoutUrl))) return null;
  const stablecoin = decodeStablecoin(raw.stablecoin);
  const release = decodeLeg(raw.release);
  const refund = decodeLeg(raw.refund);
  if (stablecoin === undefined || release === undefined || refund === undefined) return null;
  return {
    schemaVersion: 1,
    paymentRef: raw.paymentRef,
    role: raw.role,
    method: raw.method as DeviceRentalPaymentMethodV1,
    status: raw.status as DeviceRentalPaymentStatusV1,
    environment: 'test',
    amountCents: raw.amountCents,
    currency: 'USD',
    chargeCurrency: raw.chargeCurrency as DeviceRentalChargeCurrencyV1 | null,
    offerRef: raw.offerRef,
    jobRef: raw.jobRef as string | null,
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
    paidAt: raw.paidAt as string | null,
    checkoutUrl: raw.checkoutUrl as string | null,
    stablecoin,
    release,
    refund,
  };
}

export function decodeDeviceRentalPaymentListV1(raw: unknown): DeviceRentalPaymentListV1 | null {
  if (!isObject(raw) || !Array.isArray(raw.items)) return null;
  const items = raw.items.map(decodeDeviceRentalPaymentViewV1);
  return items.every((item): item is DeviceRentalPaymentViewV1 => item !== null) ? { items } : null;
}

export function decodeDeviceRentalPayoutAddressViewV1(raw: unknown): DeviceRentalPayoutAddressViewV1 | null {
  if (!isObject(raw) || !(DEVICE_RENTAL_STABLECOIN_NETWORKS_V1 as readonly unknown[]).includes(raw.network)) return null;
  if (raw.address !== null && (typeof raw.address !== 'string' || !DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1.test(raw.address))) return null;
  return { network: raw.network as DeviceRentalStablecoinNetworkV1, address: raw.address as string | null };
}

/** Whole tokens from the smallest unit, without rounding (`250000000000001234`, 18 → `0.250000000000001234`). */
export function stablecoinAmountDisplayV1(amountBase: string, decimals: number): string {
  if (!/^[0-9]+$/.test(amountBase) || !Number.isInteger(decimals) || decimals < 0) return '0';
  const padded = amountBase.padStart(decimals + 1, '0');
  const whole = padded.slice(0, padded.length - decimals).replace(/^0+(?=\d)/, '');
  const fraction = decimals === 0 ? '' : padded.slice(padded.length - decimals).replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole;
}
