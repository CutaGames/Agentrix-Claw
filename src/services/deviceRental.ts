/**
 * T-24 on the phone (R13): rent a device out, let an Agent rent one for a job, and read the device receipt. Off unless the
 * build sets `EXPO_PUBLIC_DEVICE_RENTAL_ENABLED=1` (the web's `NEXT_PUBLIC_DEVICE_RENTAL_ENABLED`); the server routes answer
 * 404 while `DEVICE_MESH_V0_ENABLED` / `DEVICE_RENTAL_V0_ENABLED` / `MACHINE_TASK_V1_ENABLED` are off ("not open yet").
 *
 * Seller: one of the owner's devices that declared `llm.generate.v1` gets a rental rule (`PUT /device-rental/rules`, the
 * same rule the web writes: time windows, minimum price, daily caps) and an offer (`POST /device-rental/offers`).
 * Buyer: an offer from someone else, for one of the owner's Agents (`POST /device-rental/jobs`). Over the Agent's
 * no-approval amount the server answers 409 `DEVICE_RENTAL_APPROVAL_REQUIRED` with the approval card's reference; the
 * owner approves it (事项 → 待我处理) and the same order is sent again with it. Nothing here moves money: the rental's
 * money runs in the test ledger on the server.
 * Receipts: `GET /machine-tasks?role=` and `GET /machine-tasks/:ref/receipt`, decoded with the shared contract; the phone
 * shows what the server's checks say (device signature, platform countersignature) and never claims more.
 * No React Native import: the transport and token are injected.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { parseApiErrorBodyV1 } from '../../shared/types/api-error';
import {
  DEVICE_CAPABILITY_RULE_STORE_SCHEMA_VERSION_V0,
  DEVICE_RENTAL_OFFER_REF_PATTERN_V0,
  decodeDeviceCapabilityDeclarationV0,
  decodeDeviceRentalJobViewV0,
  decodeDeviceRentalOfferV0,
  decodeDeviceRentalOwnOfferListV1,
  decodeDeviceRentalRuleListV1,
  decodeDeviceRentalRuleV1,
  dedupeDeviceRentalOffersV0,
  deviceRentalOfferTitleV0,
  validateDeviceCapabilityRuleV0,
  type DeviceCapabilityDeclarationV0,
  type DeviceCapabilityRuleV0,
  type DeviceRentalJobViewV0,
  type DeviceRentalOfferV0,
  type DeviceRentalOwnOfferViewV1,
  type DeviceRuleAudienceV0,
} from '../../shared/types/device-capability';
import {
  MACHINE_TASK_REF_PATTERN_V1,
  decodeMachineActionReceiptViewV1,
  decodeMachineTaskListV1,
  machineTaskListPathV1,
  machineTaskReceiptPathV1,
  type MachineActionReceiptViewV1,
  type MachineTaskRoleV1,
  type MachineTaskViewV1,
} from '../../shared/types/machine-task';
import { SPEND_APPROVAL_REF_PATTERN_V0 } from '../../shared/types/spend-budget';
import {
  DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1,
  DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1,
  DEVICE_RENTAL_PAYMENT_ROUTES_V1,
  DEVICE_RENTAL_TX_HASH_PATTERN_V1,
  decodeDeviceRentalPaymentListV1,
  decodeDeviceRentalPaymentViewV1,
  decodeDeviceRentalPayoutAddressViewV1,
  type DeviceRentalPaymentMethodV1,
  type DeviceRentalPaymentViewV1,
} from '../../shared/types/device-rental-payment';

type Copy = { zh: string; en: string };

export function deviceRentalMobileEnabled(value: unknown): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const DEVICE_RENTAL_MOBILE_ENABLED = deviceRentalMobileEnabled(process.env.EXPO_PUBLIC_DEVICE_RENTAL_ENABLED);

/** The one capability the rental pilot opens (`DEVICE_RENTAL_DEFAULT_TYPES_V0`). */
export const RENTAL_CAPABILITY_TYPE = 'llm.generate.v1';
const DEVICE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INPUT_MAX = 32 * 1024;

export type DeviceRentalFailureV1 =
  | 'not_open'
  | 'invalid'
  | 'not_rentable'
  | 'rule_denied'
  | 'rule_conflict'
  | 'unavailable_now'
  | 'daily_cap'
  | 'own_offer'
  | 'budget_denied'
  | 'approval_not_usable'
  | 'gates_closed'
  | 'service_unavailable'
  | 'unreadable'
  | 'no_session'
  // R13 rpay: paying with a test card or a testnet stablecoin.
  | 'payment_unavailable'
  | 'seller_not_ready'
  | 'not_paid'
  | 'tx_mismatch'
  | 'tx_used'
  | 'payment_not_usable'
  | 'payment_required'
  | 'not_cancellable'
  | 'below_minimum';

export type RentalResult<T> = { ok: true; value: T } | { ok: false; failure: DeviceRentalFailureV1 };
export type RentalOrderResult =
  | { ok: true; job: DeviceRentalJobViewV0 }
  /** The owner has to approve the card first; send the same order again with `approvalRef`. */
  | { ok: false; failure: 'approval_required'; approvalRef: string | null }
  | { ok: false; failure: DeviceRentalFailureV1 };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const payloadOf = (body: unknown): unknown => (isObject(body) && 'data' in body && (isObject(body.data) || Array.isArray(body.data)) && !('items' in body) ? body.data : body);

export function rentalFailureOf(status: number, body: unknown): DeviceRentalFailureV1 {
  const { code } = parseApiErrorBodyV1(body);
  if (status === 404) return 'not_open';
  if (status === 402) return 'payment_required';
  if (status === 400) return isObject(body) && body.field === 'amount_below_minimum' ? 'below_minimum' : 'invalid';
  if (status === 503 && code === 'DEVICE_RENTAL_PAYMENT_UNAVAILABLE') return 'payment_unavailable';
  if (status === 409) {
    switch (code) {
      case 'DEVICE_RENTAL_PAYMENT_SELLER_NOT_READY':
        return 'seller_not_ready';
      case 'DEVICE_RENTAL_PAYMENT_NOT_PAID':
        return 'not_paid';
      case 'DEVICE_RENTAL_PAYMENT_TX_MISMATCH':
        return 'tx_mismatch';
      case 'DEVICE_RENTAL_PAYMENT_TX_USED':
        return 'tx_used';
      case 'DEVICE_RENTAL_PAYMENT_NOT_USABLE':
        return 'payment_not_usable';
      case 'DEVICE_RENTAL_PAYMENT_NOT_CANCELLABLE':
        return 'not_cancellable';
      case 'DEVICE_RENTAL_NOT_RENTABLE':
      case 'DEVICE_RENTAL_NOT_DECLARED':
        return 'not_rentable';
      case 'DEVICE_RENTAL_RULE_DENIED':
        return 'rule_denied';
      case 'DEVICE_RENTAL_RULE_REVISION_CONFLICT':
        return 'rule_conflict';
      case 'DEVICE_RENTAL_UNAVAILABLE':
        return 'unavailable_now';
      case 'DEVICE_RENTAL_DAILY_CAP':
        return 'daily_cap';
      case 'DEVICE_RENTAL_OWN_OFFER':
        return 'own_offer';
      case 'DEVICE_RENTAL_BUDGET_DENIED':
        return 'budget_denied';
      case 'DEVICE_RENTAL_APPROVAL_NOT_USABLE':
        return 'approval_not_usable';
      default:
        return 'invalid';
    }
  }
  if (status === 503 && code === 'DEVICE_RENTAL_GATES_NOT_PASSED') return 'gates_closed';
  return 'service_unavailable';
}

/** The approval card's reference a 409 `DEVICE_RENTAL_APPROVAL_REQUIRED` names (`current.approvalRef`), when it has one. */
export function approvalRefOf(body: unknown): string | null {
  const candidates = [isObject(body) ? body.current : undefined, isObject(body) && isObject(body.data) ? body.data.current : undefined];
  for (const c of candidates) {
    if (isObject(c) && typeof c.approvalRef === 'string' && SPEND_APPROVAL_REF_PATTERN_V0.test(c.approvalRef)) return c.approvalRef;
  }
  return null;
}

export interface MobileDeviceRentalClientV1 {
  rentableDevices(): Promise<RentalResult<string[]>>;
  myOffers(): Promise<RentalResult<DeviceRentalOwnOfferViewV1[]>>;
  rules(deviceId: string): Promise<RentalResult<DeviceCapabilityRuleV0[]>>;
  putRule(rule: DeviceCapabilityRuleV0): Promise<RentalResult<DeviceCapabilityRuleV0>>;
  publishOffer(input: { deviceId: string; priceCentsPerUnit: number; maxJobsPerDay: number }): Promise<RentalResult<DeviceRentalOfferV0>>;
  offers(): Promise<RentalResult<DeviceRentalOfferV0[]>>;
  order(input: { offerRef: string; buyerAgentAccountId: string; maxUnits: number; input: string; approvalRef?: string; paymentRef?: string }): Promise<RentalOrderResult>;
  /** R13 rpay: a test-card or testnet-stablecoin payment for exactly this order (the same fields as `order`). */
  openPayment(input: { offerRef: string; buyerAgentAccountId: string; maxUnits: number; input: string; method: DeviceRentalPaymentMethodV1 }): Promise<RentalResult<DeviceRentalPaymentViewV1>>;
  payment(paymentRef: string): Promise<RentalResult<DeviceRentalPaymentViewV1>>;
  payments(role: 'buyer' | 'seller'): Promise<RentalResult<DeviceRentalPaymentViewV1[]>>;
  confirmPayment(paymentRef: string, txHash?: string): Promise<RentalResult<DeviceRentalPaymentViewV1>>;
  cancelPayment(paymentRef: string): Promise<RentalResult<DeviceRentalPaymentViewV1>>;
  payoutAddress(): Promise<RentalResult<string | null>>;
  setPayoutAddress(address: string | null): Promise<RentalResult<string | null>>;
  tasks(role: MachineTaskRoleV1): Promise<RentalResult<MachineTaskViewV1[]>>;
  receipt(taskRef: string): Promise<RentalResult<MachineActionReceiptViewV1>>;
}

export function createMobileDeviceRentalClient(deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined; now?: () => number }): MobileDeviceRentalClientV1 {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const now = deps.now ?? (() => Date.now());
  async function send(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<HttpResponseV1 | 'no_session' | 'network'> {
    const token = deps.token();
    if (!token) return 'no_session';
    try {
      return await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(body === undefined ? {} : { body }),
      });
    } catch {
      return 'network';
    }
  }
  async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, decode: (body: unknown) => T | null, body?: unknown): Promise<RentalResult<T>> {
    const response = await send(method, path, body);
    if (response === 'no_session') return { ok: false, failure: 'no_session' };
    if (response === 'network') return { ok: false, failure: 'service_unavailable' };
    if (response.status !== 200 && response.status !== 201) return { ok: false, failure: rentalFailureOf(response.status, payloadOf(response.body)) };
    const value = decode(payloadOf(response.body));
    return value === null ? { ok: false, failure: 'unreadable' } : { ok: true, value };
  }
  const itemsOf = (body: unknown): unknown[] | null => (isObject(body) && Array.isArray(body.items) ? body.items : null);
  return {
    rentableDevices: () =>
      call('GET', '/device-mesh/devices', (body) => {
        const items = itemsOf(body);
        if (!items) return null;
        const at = new Date(now());
        const ids: string[] = [];
        for (const item of items) {
          const decoded = decodeDeviceCapabilityDeclarationV0(item, at);
          if (decoded.ok === false) continue;
          const declaration = (decoded as { ok: true; value: DeviceCapabilityDeclarationV0 }).value;
          if (declaration.items.some((entry) => entry.type === RENTAL_CAPABILITY_TYPE) && !ids.includes(declaration.deviceId)) ids.push(declaration.deviceId);
        }
        return ids;
      }),
    myOffers: () => call('GET', '/device-rental/my-offers', (body) => decodeDeviceRentalOwnOfferListV1(body)?.items ?? null),
    rules: (deviceId) =>
      DEVICE_ID.test(deviceId)
        ? call('GET', `/device-rental/rules?deviceId=${encodeURIComponent(deviceId)}`, (body) => decodeDeviceRentalRuleListV1(body)?.items ?? null)
        : Promise.resolve({ ok: false, failure: 'invalid' }),
    putRule: (rule) => call('PUT', '/device-rental/rules', decodeDeviceRentalRuleV1, { schemaVersion: DEVICE_CAPABILITY_RULE_STORE_SCHEMA_VERSION_V0, rule }),
    publishOffer: ({ deviceId, priceCentsPerUnit, maxJobsPerDay }) =>
      DEVICE_ID.test(deviceId) && Number.isInteger(priceCentsPerUnit) && priceCentsPerUnit >= 1 && Number.isInteger(maxJobsPerDay) && maxJobsPerDay >= 1
        ? call('POST', '/device-rental/offers', decodeDeviceRentalOfferV0, { deviceId, capabilityType: RENTAL_CAPABILITY_TYPE, unit: 'job', priceCentsPerUnit, maxJobsPerDay })
        : Promise.resolve({ ok: false, failure: 'invalid' }),
    offers: () =>
      call('GET', `/device-rental/offers?capabilityType=${encodeURIComponent(RENTAL_CAPABILITY_TYPE)}`, (body) => {
        const items = itemsOf(body);
        if (!items) return null;
        const offers = items.map(decodeDeviceRentalOfferV0);
        // fix8 N-3: an older server may still send one seller's identical offers more than once.
        return offers.every((o): o is DeviceRentalOfferV0 => o !== null) ? dedupeDeviceRentalOffersV0(offers) : null;
      }),
    async order(input) {
      if (!DEVICE_RENTAL_OFFER_REF_PATTERN_V0.test(input.offerRef) || !UUID.test(input.buyerAgentAccountId)) return { ok: false, failure: 'invalid' };
      if (!Number.isInteger(input.maxUnits) || input.maxUnits < 1 || input.maxUnits > 1000) return { ok: false, failure: 'invalid' };
      if (typeof input.input !== 'string' || input.input.trim().length === 0 || input.input.length > INPUT_MAX) return { ok: false, failure: 'invalid' };
      if (input.approvalRef !== undefined && !SPEND_APPROVAL_REF_PATTERN_V0.test(input.approvalRef)) return { ok: false, failure: 'invalid' };
      if (input.paymentRef !== undefined && !DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1.test(input.paymentRef)) return { ok: false, failure: 'invalid' };
      const response = await send('POST', '/device-rental/jobs', {
        offerRef: input.offerRef,
        buyerAgentAccountId: input.buyerAgentAccountId,
        maxUnits: input.maxUnits,
        input: input.input,
        ...(input.approvalRef ? { approvalRef: input.approvalRef } : {}),
        ...(input.paymentRef ? { paymentRef: input.paymentRef } : {}),
      });
      if (response === 'no_session') return { ok: false, failure: 'no_session' };
      if (response === 'network') return { ok: false, failure: 'service_unavailable' };
      const body = payloadOf(response.body);
      if (response.status === 409 && parseApiErrorBodyV1(body).code === 'DEVICE_RENTAL_APPROVAL_REQUIRED') return { ok: false, failure: 'approval_required', approvalRef: approvalRefOf(response.body) ?? approvalRefOf(body) };
      if (response.status !== 200 && response.status !== 201) return { ok: false, failure: rentalFailureOf(response.status, body) };
      const job = decodeDeviceRentalJobViewV0(body);
      return job && job.role === 'buyer' ? { ok: true, job } : { ok: false, failure: 'unreadable' };
    },
    tasks: (role) => call('GET', machineTaskListPathV1(role), (body) => decodeMachineTaskListV1(body)?.items.filter((item) => item.role === role) ?? null),
    receipt: (taskRef) =>
      MACHINE_TASK_REF_PATTERN_V1.test(taskRef)
        ? call('GET', machineTaskReceiptPathV1(taskRef), (body) => {
            const view = decodeMachineActionReceiptViewV1(body);
            return view && view.taskRef === taskRef ? view : null;
          })
        : Promise.resolve({ ok: false, failure: 'invalid' }),
    openPayment: (input) => {
      const units = Number.isInteger(input.maxUnits) && input.maxUnits >= 1 && input.maxUnits <= 1000;
      if (!DEVICE_RENTAL_OFFER_REF_PATTERN_V0.test(input.offerRef) || !UUID.test(input.buyerAgentAccountId) || !units) return Promise.resolve({ ok: false, failure: 'invalid' });
      if (typeof input.input !== 'string' || input.input.trim().length === 0 || input.input.length > INPUT_MAX) return Promise.resolve({ ok: false, failure: 'invalid' });
      if (input.method !== 'stripe_test_card' && input.method !== 'stablecoin_testnet') return Promise.resolve({ ok: false, failure: 'invalid' });
      return call('POST', DEVICE_RENTAL_PAYMENT_ROUTES_V1.create, buyerPayment, {
        offerRef: input.offerRef,
        buyerAgentAccountId: input.buyerAgentAccountId,
        maxUnits: input.maxUnits,
        input: input.input,
        method: input.method,
        ...(input.method === 'stablecoin_testnet' ? { network: 'bsc_testnet' } : {}),
      });
    },
    payment: (ref) => (DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1.test(ref) ? call('GET', DEVICE_RENTAL_PAYMENT_ROUTES_V1.read(ref), decodeDeviceRentalPaymentViewV1) : Promise.resolve({ ok: false, failure: 'invalid' })),
    payments: (role) => call('GET', `${DEVICE_RENTAL_PAYMENT_ROUTES_V1.list}?role=${role}`, (body) => decodeDeviceRentalPaymentListV1(body)?.items.filter((item) => item.role === role) ?? null),
    confirmPayment: (ref, txHash) =>
      DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1.test(ref) && (txHash === undefined || DEVICE_RENTAL_TX_HASH_PATTERN_V1.test(txHash.trim()))
        ? call('POST', DEVICE_RENTAL_PAYMENT_ROUTES_V1.confirm(ref), buyerPayment, txHash === undefined ? {} : { txHash: txHash.trim() })
        : Promise.resolve({ ok: false, failure: 'invalid' }),
    cancelPayment: (ref) => (DEVICE_RENTAL_PAYMENT_REF_PATTERN_V1.test(ref) ? call('POST', DEVICE_RENTAL_PAYMENT_ROUTES_V1.cancel(ref), buyerPayment, {}) : Promise.resolve({ ok: false, failure: 'invalid' })),
    payoutAddress: async () => {
      const read = await call('GET', `${DEVICE_RENTAL_PAYMENT_ROUTES_V1.payoutAddress}?network=bsc_testnet`, decodeDeviceRentalPayoutAddressViewV1);
      return read.ok === true ? { ok: true, value: read.value.address } : read;
    },
    setPayoutAddress: async (address) => {
      if (address !== null && !DEVICE_RENTAL_EVM_ADDRESS_PATTERN_V1.test(address.trim())) return { ok: false, failure: 'invalid' };
      const saved = await call('PUT', DEVICE_RENTAL_PAYMENT_ROUTES_V1.payoutAddress, decodeDeviceRentalPayoutAddressViewV1, { network: 'bsc_testnet', address: address === null ? null : address.trim() });
      return saved.ok === true ? { ok: true, value: saved.value.address } : saved;
    },
  };
}

/** A payment view only as its buyer sees it (anything else is unreadable). */
function buyerPayment(body: unknown): DeviceRentalPaymentViewV1 | null {
  const view = decodeDeviceRentalPaymentViewV1(body);
  return view && view.role === 'buyer' ? view : null;
}

/** What the owner fills in to rent one device out. */
export interface RentalOfferDraftV1 {
  /** `00:00-00:00` is all day; one window per line. */
  windows: string;
  priceDollars: string;
  maxJobsPerDay: string;
}

export function dollarsToCents(text: string): number | null {
  const match = /^\s*\$?(\d{1,7})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + (match[2] === undefined ? 0 : Number(match[2].padEnd(2, '0')));
  return cents >= 1 ? cents : null;
}

/**
 * The rule to save: the device keeps ONE rule per capability, also used for the owner's own Agents and family, so whoever
 * the read rule already lets in stays in and renting (`other_agents`) is added; the revision read is sent back. A new
 * rule asks the owner the first time (`first_time`); a stricter approval already set is kept. The contract's own
 * validator decides; a rule it refuses is not sent.
 */
export function rentalRuleFromDraft(existing: DeviceCapabilityRuleV0 | null, deviceId: string, draft: RentalOfferDraftV1, timezone: string): { ok: true; rule: DeviceCapabilityRuleV0; priceCents: number; maxJobs: number } | { ok: false } {
  const priceCents = dollarsToCents(draft.priceDollars);
  const maxJobs = /^\s*\d{1,5}\s*$/.test(draft.maxJobsPerDay) ? Number(draft.maxJobsPerDay) : NaN;
  const windows = draft.windows.split(/[\s;]+/).map((w) => w.trim()).filter((w) => w.length > 0);
  if (priceCents === null || !Number.isInteger(maxJobs) || maxJobs < 1 || windows.length === 0) return { ok: false };
  const audience: DeviceRuleAudienceV0[] = existing ? [...existing.audience] : [];
  if (!audience.includes('other_agents')) audience.push('other_agents');
  const rule: DeviceCapabilityRuleV0 = {
    deviceId,
    capabilityType: RENTAL_CAPABILITY_TYPE,
    audience,
    ...(existing?.familyUserIds && audience.includes('family') ? { familyUserIds: [...existing.familyUserIds] } : {}),
    windows,
    timezone: /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2})$/.test(timezone) ? timezone : 'UTC',
    requireIdle: existing?.requireIdle ?? false,
    requireOnPower: existing?.requireOnPower ?? false,
    approval: existing && existing.approval !== 'never' ? existing.approval : 'first_time',
    minPriceCentsPerJob: priceCents,
    maxJobsPerDay: maxJobs,
    maxMinutesPerDay: existing?.maxMinutesPerDay ?? Math.min(24 * 60, maxJobs * 15),
    revision: existing ? existing.revision : 0,
  };
  return validateDeviceCapabilityRuleV0(rule, 'compute').valid ? { ok: true, rule, priceCents, maxJobs } : { ok: false };
}

/** Review L7: the most an order can cost (jobs at most × price per job), said above the order button; null for a bad count. */
export function rentalOrderMaxLine(maxUnitsText: string, priceCentsPerUnit: number): Copy | null {
  const units = /^\s*\d{1,4}\s*$/.test(maxUnitsText) ? Number(maxUnitsText) : 0;
  if (units < 1 || !Number.isInteger(priceCentsPerUnit) || priceCentsPerUnit < 0) return null;
  const cents = units * priceCentsPerUnit;
  const usd = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  return { zh: `这一单最多 ${usd} 美元`, en: `This order costs at most $${usd}` };
}

/** The device receipt as the phone shows it. */
export interface RentalReceiptLinesV1 {
  who: Copy;
  what: Copy;
  howLong: Copy;
  howMuch: Copy;
  signature: Copy;
  signatureOk: boolean;
}

export function rentalReceiptLines(view: MachineActionReceiptViewV1): RentalReceiptLinesV1 {
  const c = view.claims;
  const ms = Date.parse(c.deviceFinishedAt) - Date.parse(c.startedAt);
  const seconds = Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 1000) : null;
  const cents = Math.min(c.unitsUsed * c.priceCentsPerUnit, c.maxAmountCents);
  const usd = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  const deviceOk = view.checks.deviceSignature === 'valid';
  const platform = view.checks.platformSignature;
  return {
    who:
      view.role === 'buyer'
        ? { zh: `你的 Agent 租了 ${c.sellerAgentId} 的设备`, en: `Your Agent rented a device of ${c.sellerAgentId}` }
        : { zh: '别人的 Agent 租了你的设备', en: "Someone else's Agent rented your device" },
    what: { zh: `${rentalCapabilityLabel(c.capabilityType).zh} · ${c.outcome === 'completed' ? '完成' : '没有完成'} · 用量 ${c.unitsUsed}`, en: `${rentalCapabilityLabel(c.capabilityType).en} · ${c.outcome} · ${c.unitsUsed} used` },
    howLong: seconds === null ? { zh: '时长读不到', en: 'Duration not available' } : { zh: `${c.startedAt.slice(0, 16).replace('T', ' ')} 起，跑了 ${seconds} 秒`, en: `From ${c.startedAt.slice(0, 16).replace('T', ' ')}, ran ${seconds} s` },
    // Review L8: "test ledger" comes from the receipt's own environment, not from the phone.
    howMuch: (c.environment as string) === 'test' ? { zh: `${usd} 美元 · 测试账，不是真钱`, en: `$${usd} · test ledger, not real money` } : { zh: `${usd} 美元`, en: `$${usd}` },
    signature: deviceOk
      ? platform === 'valid'
        ? { zh: '设备签名对得上，平台副签对得上', en: 'Device signature checks out; platform countersignature checks out' }
        : platform === 'unsigned'
          ? { zh: '设备签名对得上，平台没有副签', en: 'Device signature checks out; no platform countersignature' }
          : { zh: '设备签名对得上，平台副签对不上，先别用', en: 'Device signature checks out; the platform countersignature does not' }
      : { zh: '设备签名对不上，先别用这张回执', en: 'The device signature does not check out; do not rely on this receipt' },
    signatureOk: deviceOk && (platform === 'valid' || platform === 'unsigned'),
  };
}

export const DEVICE_RENTAL_COPY = {
  entry: { zh: '设备出租和机器任务', en: 'Device rental and machine tasks' },
  entryHint: { zh: '把设备租给别人的 Agent，让你的 Agent 租一台干活，看设备回执', en: "Rent a device to other people's Agents, let your Agent rent one, read device receipts" },
  title: { zh: '设备出租', en: 'Device rental' },
  testMode: { zh: '测试账，不碰真钱。', en: 'Test ledger; no real money.' },
  mine: { zh: '我挂出去的', en: 'What I rent out' },
  noDevice: { zh: '还没有能出租的设备。先在电脑端打开「本地模型推理」并让它上报能力。', en: 'No device can be rented out yet. Turn on local model inference on the desktop app first.' },
  windows: { zh: '时段（每行一段，00:00-00:00 是全天）', en: 'Hours (one per line; 00:00-00:00 is all day)' },
  price: { zh: '每单价格（美元）', en: 'Price per job (USD)' },
  maxJobs: { zh: '每天最多几单', en: 'Jobs per day at most' },
  publish: { zh: '挂出去', en: 'Rent it out' },
  published: { zh: '挂好了。', en: 'Listed.' },
  draftInvalid: { zh: '价格、时段或每天单数填得不对。', en: 'The price, hours or jobs per day are not valid.' },
  rent: { zh: '租一台干活', en: 'Rent one for a job' },
  noOffers: { zh: '现在没有别人挂出来的设备。', en: 'Nobody else is renting out a device right now.' },
  task: { zh: '要它做的事', en: 'What it should do' },
  maxUnits: { zh: '最多几单', en: 'Jobs at most' },
  order: { zh: '租这台', en: 'Rent this one' },
  ordered: { zh: '下好单了，等设备领走。', en: 'Ordered; waiting for the device to take it.' },
  approvalRequired: { zh: '这一单超过了免批准额度，要你先批准。去「事项 → 待我处理」批准后，回来点「批准好了，再下单」。', en: 'This order is above the no-approval amount. Approve it under Matters → Needs you, then come back and tap Approved, order again.' },
  orderAgain: { zh: '批准好了，再下单', en: 'Approved, order again' },
  inputGoesOut: { zh: '「要它做的事」这段文字会发给对方主人的设备。', en: "The text in What it should do is sent to the other owner's device." },
  noAgent: { zh: '先选一个 Agent，才能替它租设备。', en: 'Pick an Agent first to rent a device for it.' },
  tasks: { zh: '机器任务', en: 'Machine tasks' },
  bought: { zh: '我的 Agent 租的', en: 'Rented by my Agent' },
  sold: { zh: '租我设备的', en: 'Rented from me' },
  noTasks: { zh: '还没有。', en: 'None yet.' },
  receipt: { zh: '看设备回执', en: 'Device receipt' },
  noReceipt: { zh: '这一单还没有设备回执。', en: 'This job has no device receipt yet.' },
  priceLine: { zh: '每单（美元）', en: 'per job (USD)' },
  reputation: { zh: '完成过', en: 'done' },
  paused: { zh: '暂停中', en: 'paused' },
  amount: { zh: '金额（美元）', en: 'amount (USD)' },
} satisfies Record<string, Copy>;

export const RENTAL_TASK_STATUS_COPY: Readonly<Record<string, Copy>> = {
  pending: { zh: '等设备领走', en: 'Waiting for the device' },
  running: { zh: '在跑', en: 'Running' },
  completed: { zh: '完成', en: 'Done' },
  failed: { zh: '没有完成', en: 'Failed' },
  cancelled: { zh: '取消了', en: 'Cancelled' },
};

/** The rentable capability in words; anything else keeps its type name. */
export function rentalCapabilityLabel(type: string): Copy {
  return type === RENTAL_CAPABILITY_TYPE ? { zh: '本地模型推理', en: 'Local model inference' } : { zh: type, en: type };
}

/** fix8 N-3: an offer's title (the seller Agent's name and the kind of device), shared with the web. */
export const rentalOfferTitle = deviceRentalOfferTitleV0;

export function rentalPerDayCopy(n: number): Copy {
  return { zh: `每天最多 ${n} 单`, en: `up to ${n} a day` };
}

export const DEVICE_RENTAL_FAILURE_COPY: Readonly<Record<DeviceRentalFailureV1, Copy>> = {
  not_open: { zh: '设备出租还没有开放。', en: 'Device rental is not open yet.' },
  invalid: { zh: '有一项填得不对，请检查后再试。', en: 'Something is not valid. Check it and try again.' },
  not_rentable: { zh: '这台设备的这项能力现在不能出租。', en: 'This capability of the device cannot be rented out right now.' },
  rule_denied: { zh: '设备主人的规则现在不接这一单（时段、价格或每日上限）。', en: "The owner's rule does not take this job now (hours, price or daily cap)." },
  rule_conflict: { zh: '规则刚在别处改过，已经重新读取，请再改一次。', en: 'The rule was just changed elsewhere; read again and change it once more.' },
  unavailable_now: { zh: '这台设备现在没空。', en: 'This device is not available now.' },
  daily_cap: { zh: '这台设备今天的单已经满了。', en: 'This device has no more jobs today.' },
  own_offer: { zh: '不能租自己挂出去的设备。', en: 'You cannot rent your own device.' },
  budget_denied: { zh: '超过了这只 Agent 的花费预算（单笔、每天或每月上限），没有下单。', en: "Over this Agent's spending budget (per payment, day or month); nothing was ordered." },
  approval_not_usable: { zh: '这张批准卡用不了（被拒、过期、已经用过，或者单子改了）。重新下单。', en: 'That approval cannot be used (rejected, expired, used, or the order changed). Order again.' },
  gates_closed: { zh: '设备出租暂时关着。', en: 'Device rental is closed for now.' },
  service_unavailable: { zh: '没有成功，请稍后再试。', en: 'That did not work. Try again later.' },
  unreadable: { zh: '读不懂服务器的回答，请重新读取。', en: 'The answer could not be read. Read again.' },
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
  payment_unavailable: { zh: '这种付款方式现在用不了。', en: 'This way of paying is not available now.' },
  seller_not_ready: { zh: '对方还没开通这种收款方式，换一种付款方式，或者先用测试账。', en: 'The seller cannot be paid this way yet. Pick another way, or use the test ledger.' },
  not_paid: { zh: '还没有收到这笔钱。付完稍等一会儿再点。', en: 'The money has not arrived yet. Wait a moment after paying, then try again.' },
  tx_mismatch: { zh: '这笔转账对不上（币、收款地址或金额不对，或者在别的链上）。', en: 'That transfer does not match (token, address or amount, or another chain).' },
  tx_used: { zh: '这笔转账已经付过另一笔了。', en: 'That transfer already paid another payment.' },
  payment_not_usable: { zh: '这笔付款用不了（没付完、用过了、退了，或者单子改了）。', en: 'That payment cannot be used (not paid, used, refunded, or the order changed).' },
  payment_required: { zh: '要先付款才能下单。', en: 'Pay first, then order.' },
  not_cancellable: { zh: '这笔付款已经用在一单上了，钱跟着这一单结算。', en: 'This payment is used by a job; its money follows the job.' },
  below_minimum: { zh: '金额太小，测试卡付不了，多租几单再付。', en: 'The amount is below the card minimum; order more jobs.' },
};

// ── R13 rpay: paying for an order with a test card or a testnet stablecoin ────────────────

export function deviceRentalPaymentMobileEnabled(value: unknown): boolean {
  return value === '1';
}

/** `EXPO_PUBLIC_DEVICE_RENTAL_PAYMENT_ENABLED=1` shows the payment choice; anything else keeps the order exactly as before. */
export const DEVICE_RENTAL_PAYMENT_MOBILE_ENABLED = deviceRentalPaymentMobileEnabled(process.env.EXPO_PUBLIC_DEVICE_RENTAL_PAYMENT_ENABLED);

export type RentalPayChoiceV1 = 'test_ledger' | DeviceRentalPaymentMethodV1;
export const RENTAL_PAY_CHOICES_V1: readonly RentalPayChoiceV1[] = ['test_ledger', 'stripe_test_card', 'stablecoin_testnet'];

export const DEVICE_RENTAL_PAYMENT_COPY = {
  payWith: { zh: '怎么付', en: 'How to pay' },
  test_ledger: { zh: '测试账（不付钱）', en: 'Test ledger (no payment)' },
  stripe_test_card: { zh: '测试卡', en: 'Test card' },
  stablecoin_testnet: { zh: '测试网稳定币', en: 'Testnet stablecoin' },
  openPayment: { zh: '先付款', en: 'Pay first' },
  openCheckout: { zh: '打开测试卡付款页', en: 'Open the test card page' },
  cardHint: { zh: '付款页是测试模式，用测试卡号 4242 4242 4242 4242，不会扣真钱。付完回来点「我付好了」。', en: 'Test mode: use card 4242 4242 4242 4242; no real money. Come back and tap I have paid.' },
  coinHint: { zh: '在币安智能链测试网上，把下面这个精确金额的测试泰达币转到收款地址，再把交易哈希贴在这里。金额要一分不差。', en: 'On BSC testnet, send exactly this amount of test USDT to the address below, then paste the transaction hash here.' },
  receiveAddress: { zh: '收款地址', en: 'Pay to' },
  exactAmount: { zh: '精确金额', en: 'Exact amount' },
  tokenContract: { zh: '币的合约地址', en: 'Token contract' },
  txHash: { zh: '交易哈希', en: 'Transaction hash' },
  confirmations: { zh: '要几个确认', en: 'Confirmations needed' },
  paid: { zh: '我付好了', en: 'I have paid' },
  orderWithPayment: { zh: '用这笔付款下单', en: 'Order with this payment' },
  cancel: { zh: '取消这笔付款', en: 'Cancel this payment' },
  payments: { zh: '付款和放款', en: 'Payments and payouts' },
  asBuyer: { zh: '我付的', en: 'I paid' },
  asSeller: { zh: '付给我的', en: 'Paid to me' },
  noPayments: { zh: '还没有。', en: 'None yet.' },
  payoutAddress: { zh: '我的测试网收款地址（币安智能链测试网）', en: 'My testnet payout address (BSC testnet)' },
  payoutHint: { zh: '别人用测试网稳定币租你的设备，结算以后转到这个地址。只填测试网钱包的地址。', en: 'When someone pays with a testnet stablecoin, your share goes here. Testnet wallets only.' },
  savePayout: { zh: '保存收款地址', en: 'Save address' },
  saved: { zh: '保存好了。', en: 'Saved.' },
  incomeHint: { zh: '放款以后收入记在「收入与回执」的「设备出租」一类，提现也在那里。', en: 'Once paid out, the income is under Income and receipts → Device rental; withdraw there too.' },
  testOnly: { zh: '测试模式和测试网，不碰真钱。', en: 'Test mode and testnets only; no real money.' },
} satisfies Record<string, Copy>;

export const RENTAL_PAYMENT_STATUS_COPY: Readonly<Record<DeviceRentalPaymentViewV1['status'], Copy>> = {
  awaiting_payment: { zh: '等付款', en: 'Waiting for payment' },
  paid: { zh: '已付，可以下单', en: 'Paid; ready to order' },
  used: { zh: '已用于这一单，钱在托管里', en: 'Used by the job; held in escrow' },
  settling: { zh: '正在结算', en: 'Settling' },
  released: { zh: '已放款给卖方', en: 'Paid out to the seller' },
  refunded: { zh: '已退回', en: 'Refunded' },
  expired: { zh: '过期了', en: 'Expired' },
  cancelled: { zh: '取消了', en: 'Cancelled' },
};

const LEG_WAIT_COPY: Readonly<Record<string, Copy>> = {
  seller_not_ready: { zh: '对方还没开通收款', en: 'the seller cannot be paid yet' },
};

const CHARGE_CURRENCY_ZH: Readonly<Record<string, string>> = { USD: '美元', HKD: '港币', SGD: '新加坡元' };

/** What the card page charges: the order's number in the payment's currency (test mode, no exchange rate). */
export function rentalChargeLine(view: DeviceRentalPaymentViewV1): Copy | null {
  if (view.method !== 'stripe_test_card' || !view.chargeCurrency) return null;
  const amount = `${Math.floor(view.amountCents / 100)}.${String(view.amountCents % 100).padStart(2, '0')}`;
  return {
    zh: `付款页收 ${amount} ${CHARGE_CURRENCY_ZH[view.chargeCurrency] ?? ''}${view.chargeCurrency === 'USD' ? '' : '（测试模式，按同样的数字收，没有汇率）'}`,
    en: `The card page charges ${view.chargeCurrency} ${amount}${view.chargeCurrency === 'USD' ? '' : ' (test mode, same number, no exchange rate)'}`,
  };
}

/** One money leg in words: who gets how much, and where it stands. */
export function rentalPaymentLegLine(view: DeviceRentalPaymentViewV1, leg: 'release' | 'refund'): Copy | null {
  const part = view[leg];
  if (!part) return null;
  const amount = `${Math.floor(part.amountCents / 100)}.${String(part.amountCents % 100).padStart(2, '0')}`;
  const state =
    part.state === 'sent'
      ? { zh: '已转出', en: 'sent' }
      : part.state === 'due' && part.waitingFor
        ? { zh: `等着（${(LEG_WAIT_COPY[part.waitingFor] ?? { zh: '稍后再试', en: 'retrying' }).zh}）`, en: `waiting (${(LEG_WAIT_COPY[part.waitingFor] ?? { zh: '', en: 'retrying' }).en})` }
        : { zh: '正在转', en: 'on its way' };
  return leg === 'release'
    ? { zh: `给卖方 ${amount} 美元：${state.zh}`, en: `To the seller $${amount}: ${state.en}` }
    : { zh: `退回买方 ${amount} 美元：${state.zh}`, en: `Back to the buyer $${amount}: ${state.en}` };
}
