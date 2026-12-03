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
  | 'no_session';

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
  if (status === 400) return 'invalid';
  if (status === 409) {
    switch (code) {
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
  order(input: { offerRef: string; buyerAgentAccountId: string; maxUnits: number; input: string; approvalRef?: string }): Promise<RentalOrderResult>;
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
        return offers.every((o): o is DeviceRentalOfferV0 => o !== null) ? offers : null;
      }),
    async order(input) {
      if (!DEVICE_RENTAL_OFFER_REF_PATTERN_V0.test(input.offerRef) || !UUID.test(input.buyerAgentAccountId)) return { ok: false, failure: 'invalid' };
      if (!Number.isInteger(input.maxUnits) || input.maxUnits < 1 || input.maxUnits > 1000) return { ok: false, failure: 'invalid' };
      if (typeof input.input !== 'string' || input.input.trim().length === 0 || input.input.length > INPUT_MAX) return { ok: false, failure: 'invalid' };
      if (input.approvalRef !== undefined && !SPEND_APPROVAL_REF_PATTERN_V0.test(input.approvalRef)) return { ok: false, failure: 'invalid' };
      const response = await send('POST', '/device-rental/jobs', {
        offerRef: input.offerRef,
        buyerAgentAccountId: input.buyerAgentAccountId,
        maxUnits: input.maxUnits,
        input: input.input,
        ...(input.approvalRef ? { approvalRef: input.approvalRef } : {}),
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
  };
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
};
