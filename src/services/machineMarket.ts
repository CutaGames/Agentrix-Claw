/**
 * Machine economy stage 1, block E (`release-1203/me-design/stage1-design.md` 8, 10): the machine market on the phone.
 * Fill in one month of usage, see every way of running it (pay per token, rent, buy, your own machines) and open a listing
 * on the other side's site after the leaving notice. Agentrix never handles the payment.
 *
 * Off unless the build sets `EXPO_PUBLIC_MACHINE_MARKET_ENABLED=1` (exactly; staging previews only, never the formal
 * release-film build). Off: the two screens are not registered, "My things" has no extra row, the chat card is not drawn
 * and every method of the client answers `off` without a request. The server checks its own switch again: a closed route
 * answers 404 (`closed`).
 *
 * - Every answer is decoded with the shared decoders (`shared/types/machine-market.ts`); a 200 that does not decode is
 *   `unreadable`. A compare body goes through the shared request decoder first and an invalid one is never sent.
 * - "My machines" rows come only from the server, computed with the signed-in owner's own session; the phone never asks
 *   for anyone's devices. One offer's own row is worked out here with the same pure function the server uses
 *   (`machineCompareV1`), so the numbers are the same on every surface.
 * - "Open" always goes to our own redirect on the API origin (`/api/machine-market/go/:offerRef?ch=`), built from the
 *   offer reference; never to an outside link.
 *
 * No React Native import: the transport and the token are injected.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { parseApiErrorBodyV1 } from '../../shared/types/api-error';
import {
  MACHINE_CATALOGS_V1,
  MACHINE_COMPARE_ASSUMPTION_COPY_V1,
  MACHINE_COMPARE_CARD_KIND_V1,
  MACHINE_COMPARE_NOTE_COPY_V1,
  MACHINE_MARKET_ROUTES_V1,
  MACHINE_OFFER_REF_PATTERN_V1,
  decodeMachineCompareCardV1,
  decodeMachineCompareRequestV1,
  decodeMachineCompareResultV1,
  decodeMachineOfferListV1,
  decodeMachineOfferV1,
  machineCompareV1,
  machineMarketOfferPathV1,
  machineMarketOpenPathV1,
  machineMarketOpenUrlV1,
  type MachineCompareCardV1,
  type MachineCompareLaneV1,
  type MachineCompareRequestV1,
  type MachineCompareResultV1,
  type MachineCompareRowV1,
  type MachineMarketChannelV1,
  type MachineOfferListV1,
  type MachineOfferModeV1,
  type MachineOfferV1,
  type MachineUsdRangeV1,
  type MachineWorkloadV1,
} from '../../shared/types/machine-market';
import type { DeviceAssetMoneyV1, DeviceAssetReferenceValueV1 } from '../../shared/types/device-assets';

type Copy = { zh: string; en: string };

/** Every machine market read shares this prefix; the signed-in person is part of each key (own machines differ per person). */
export const MACHINE_MARKET_QUERY_KEY = ['four-zone', 'machine-market'] as const;

/**
 * The compare query's key: the signed-in person (`null` signed out) and the body. The answer carries that person's own
 * machines, so a different person on the same phone never gets the cached answer of the one before (D24).
 */
export function machineCompareQueryKey(userId: string | null, request: MachineCompareRequestV1 | null): readonly unknown[] {
  return [...MACHINE_MARKET_QUERY_KEY, 'compare', userId, request ? JSON.stringify(request) : null];
}

export function machineMarketEnabled(value: unknown): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const MACHINE_MARKET_MOBILE_ENABLED = machineMarketEnabled(process.env.EXPO_PUBLIC_MACHINE_MARKET_ENABLED);

export type MachineMarketMobileFailure =
  | 'off'
  | 'closed'
  | 'invalid_input'
  | 'model_unknown'
  | 'rate_limited'
  | 'unavailable'
  | 'unreadable'
  | 'network'
  | 'failed';

export type MachineMarketMobileResult<T> = { ok: true; value: T } | { ok: false; failure: MachineMarketMobileFailure };

export interface MachineOfferQueryMobile {
  mode?: MachineOfferModeV1;
  model?: string;
  gpu?: string;
  country?: string;
  limit?: number;
}

export interface MobileMachineMarketClient {
  compare(request: MachineCompareRequestV1): Promise<MachineMarketMobileResult<MachineCompareResultV1>>;
  listOffers(query?: MachineOfferQueryMobile): Promise<MachineMarketMobileResult<MachineOfferListV1>>;
  getOffer(offerRef: string): Promise<MachineMarketMobileResult<MachineOfferV1>>;
}

/** Which failure a non-200 answer is: the server's code first, then the status alone. */
export function machineMarketMobileFailureOf(status: number, body: unknown): MachineMarketMobileFailure {
  const code = parseApiErrorBodyV1(body).code;
  if (status === 400 && code === 'model_unknown') return 'model_unknown';
  if (status === 404) return 'closed';
  if (status === 400) return 'invalid_input';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'unavailable';
  return 'failed';
}

function value<T>(decoded: { ok: true; value: T } | { ok: false; field: string }): T | null {
  return decoded.ok === true ? decoded.value : null;
}

export function createMobileMachineMarketClient(deps: {
  transport: HttpTransportV1;
  baseUrl: string;
  /** Signing in is optional: with a person's own token the server adds their own machines to a compare. */
  token: () => string | null | undefined;
  /** Tests only; the build switch otherwise. */
  enabled?: boolean;
}): MobileMachineMarketClient {
  const enabled = deps.enabled ?? MACHINE_MARKET_MOBILE_ENABLED;
  const base = deps.baseUrl.replace(/\/+$/, '');
  const off = { ok: false as const, failure: 'off' as const };
  const fail = (failure: MachineMarketMobileFailure) => ({ ok: false as const, failure });

  async function call<T>(method: 'GET' | 'POST', path: string, decode: (body: unknown) => T | null, body?: unknown): Promise<MachineMarketMobileResult<T>> {
    if (!enabled) return off;
    const token = deps.token();
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Agentrix-Surface': 'mobile' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({ method, path: `${base}${path}`, headers, ...(body === undefined ? {} : { body }) });
    } catch {
      return fail('network');
    }
    if (response.status !== 200) return fail(machineMarketMobileFailureOf(response.status, response.body));
    const decoded = decode(response.body);
    return decoded === null ? fail('unreadable') : { ok: true, value: decoded };
  }

  return {
    compare: async (request) => {
      if (!enabled) return off;
      const checked = decodeMachineCompareRequestV1(request);
      if (checked.ok === false) return fail('invalid_input');
      return call('POST', MACHINE_MARKET_ROUTES_V1.compare, (body) => value(decodeMachineCompareResultV1(body)), request);
    },
    listOffers: (query = {}) => {
      const params: string[] = [];
      for (const key of ['mode', 'model', 'gpu', 'country'] as const) {
        const raw = query[key];
        if (typeof raw === 'string' && raw.length > 0) params.push(`${key}=${encodeURIComponent(raw)}`);
      }
      if (query.limit !== undefined) params.push(`limit=${encodeURIComponent(String(query.limit))}`);
      return call('GET', `${MACHINE_MARKET_ROUTES_V1.offers}${params.length ? `?${params.join('&')}` : ''}`, (body) => value(decodeMachineOfferListV1(body)));
    },
    getOffer: async (offerRef) => {
      if (!enabled) return off;
      if (typeof offerRef !== 'string' || !MACHINE_OFFER_REF_PATTERN_V1.test(offerRef)) return fail('closed');
      return call('GET', machineMarketOfferPathV1(offerRef), (body) => {
        const offer = value(decodeMachineOfferV1(body));
        // The answer is the offer that was asked for, or nothing.
        return offer && offer.offerRef === offerRef ? offer : null;
      });
    },
  };
}

// ── where "open" leads ──────────────────────────────────────────────────────────────────────────

/**
 * Our own redirect for an offer on the API origin, with the channel: `https://<api host>/api/machine-market/go/mof_…?ch=mobile`.
 * Built from the offer reference alone (never a link the answer carried); `null` for a reference that is not one, or an API
 * base that is not `https://` on one of `MACHINE_MARKET_OPEN_HOSTS`. `apiBase` is the app's API base (`https://api.agentrix.top/api`); its `/api` is dropped
 * because the redirect path carries it.
 */
/** The only API hosts "open" may lead to: production and staging (`src/config/env.ts`, `STAGING_HOST`). */
export const MACHINE_MARKET_OPEN_HOSTS: readonly string[] = ['api.agentrix.top', 'stg.agentrix.top'];

export function machineMarketOpenUrl(apiBase: string, offerRef: string | null, channel: MachineMarketChannelV1): string | null {
  if (typeof offerRef !== 'string' || !MACHINE_OFFER_REF_PATTERN_V1.test(offerRef)) return null;
  const origin = String(apiBase ?? '').replace(/\/+$/, '').replace(/\/api$/, '');
  const host = /^https:\/\/([a-z0-9.-]+)$/.exec(origin)?.[1];
  if (!host || !MACHINE_MARKET_OPEN_HOSTS.includes(host)) return null;
  return `${origin}${machineMarketOpenUrlV1(machineMarketOpenPathV1(offerRef), channel)}`;
}

/** The leaving notice shown before "open" (design 8). `sourceName` when the offer is known, else "the other side". */
export function machineMarketLeaveNotice(sourceName: string | null): { title: Copy; body: Copy; go: Copy; stay: Copy } {
  const zhName = sourceName ? `「${sourceName}」` : '对方';
  const enName = sourceName ? `"${sourceName}"` : 'the other side';
  return {
    title: { zh: '你将离开 Agentrix', en: 'You are leaving Agentrix' },
    body: {
      zh: `你将离开 Agentrix，到${zhName}的网站下单。价格和条款以对方为准，Agentrix 不经手付款，也不收对方的钱。`,
      en: `You are leaving Agentrix for ${enName}'s site to order there. Prices and terms are theirs; Agentrix does not handle the payment and takes no money from them.`,
    },
    go: { zh: '去对方网站', en: 'Go to their site' },
    stay: { zh: '先不去', en: 'Not now' },
  };
}

// ── the workload form ───────────────────────────────────────────────────────────────────────────

/** The usage a new form starts with (the same default as the "My things" reference value). */
export const MACHINE_MARKET_DEFAULT_WORKLOAD: Readonly<MachineWorkloadV1> = Object.freeze({
  modelId: 'llama-3.1-8b-instruct',
  monthlyInputMTok: 10,
  monthlyOutputMTok: 3,
});

/** Regions the form offers (ISO code → name); `null` is "anywhere". */
export const MACHINE_MARKET_REGIONS: ReadonlyArray<{ code: string | null; label: Copy }> = [
  { code: null, label: { zh: '不限', en: 'Anywhere' } },
  { code: 'SG', label: { zh: '新加坡', en: 'Singapore' } },
  { code: 'HK', label: { zh: '香港', en: 'Hong Kong' } },
  { code: 'JP', label: { zh: '日本', en: 'Japan' } },
  { code: 'US', label: { zh: '美国', en: 'United States' } },
  { code: 'DE', label: { zh: '德国', en: 'Germany' } },
];

/** "10" or "2.5" million tokens → a number; empty, negative, letters or more than 100000 → `null`. */
export function parseMachineMTok(text: string): number | null {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n <= 100_000 ? n : null;
}

/** The compare body for the form, or `null` when it would not pass the shared request decoder (nothing is sent then). */
export function machineMarketRequestOf(form: { modelId: string; input: string; output: string; country: string | null }): MachineCompareRequestV1 | null {
  const input = parseMachineMTok(form.input);
  const output = parseMachineMTok(form.output);
  if (input === null || output === null) return null;
  const request: MachineCompareRequestV1 = { modelId: form.modelId, monthlyInputMTok: input, monthlyOutputMTok: output };
  if (form.country) request.country = form.country;
  return decodeMachineCompareRequestV1(request).ok ? request : null;
}

/**
 * The usage the listing page gets from a compare body: the workload fields only. `country` and `lanes` only filter the
 * compare and `decodeMachineWorkloadV1` refuses them, so passing them would drop the "for your usage" block.
 */
export function machineOfferWorkloadOf(request: MachineCompareRequestV1 | null): MachineWorkloadV1 | null {
  if (!request) return null;
  const { country: _country, lanes: _lanes, ...workload } = request;
  return workload;
}

/** The lane an offer's own row is in. */
export function machineLaneOfMode(mode: MachineOfferModeV1): MachineCompareLaneV1 {
  return mode === 'sale' ? 'buy' : mode;
}

/**
 * One offer's row for a usage, worked out on the phone with the shared pure function (same numbers as the server's
 * compare); `null` when the usage or the offer does not decode, the offer is stale, or it is for another model.
 */
export function machineOfferRowFor(offer: MachineOfferV1, workload: MachineWorkloadV1, now: Date = new Date()): MachineCompareRowV1 | null {
  const outcome = machineCompareV1(workload, [offer], [], MACHINE_CATALOGS_V1, { lanes: [machineLaneOfMode(offer.mode)], buyNewFromCatalog: false, now });
  if (outcome.ok === false) return null;
  return outcome.value.rows.find((row) => row.offerRef === offer.offerRef) ?? null;
}

// ── showing the numbers ─────────────────────────────────────────────────────────────────────────

/** Cents → "$1,234" from $100 up, "$12.34" below. */
export function formatUsdCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  if (abs >= 10_000) return `${sign}$${Math.round(abs / 100).toLocaleString('en-US')}`;
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

/** Micro-USD → dollars with up to four decimals ("$0.15", "$0.0042"). */
export function formatUsdMicros(micros: number): string {
  const dollars = micros / 1_000_000;
  if (dollars >= 100) return `$${Math.round(dollars).toLocaleString('en-US')}`;
  if (dollars >= 1) return `$${dollars.toFixed(2)}`;
  return `$${Number(dollars.toFixed(4)).toString()}`;
}

function rangeText(range: MachineUsdRangeV1, one: (n: number) => string, zh: boolean): string {
  if (range.low === range.high) return one(range.low);
  return zh ? `${one(range.low)} 到 ${one(range.high)}` : `${one(range.low)}–${one(range.high)}`;
}

export const MACHINE_LANE_COPY: Readonly<Record<MachineCompareLaneV1, Copy>> = {
  per_token: { zh: '按量调用', en: 'Pay per token' },
  rent: { zh: '租机器', en: 'Rent a machine' },
  buy: { zh: '买卡自己跑', en: 'Buy a card' },
  mine: { zh: '我自己的机器', en: 'My own machine' },
};

export const MACHINE_CONFIDENCE_COPY: Readonly<Record<MachineCompareRowV1['confidence'], Copy>> = {
  measured: { zh: '实测', en: 'Measured' },
  published: { zh: '对方公开的价', en: 'Published price' },
  estimated: { zh: '估算', en: 'Estimate' },
};

export const MACHINE_SPEED_COPY: Readonly<Record<MachineCompareRowV1['speed'], Copy | null>> = {
  meets: { zh: '够快', en: 'Fast enough' },
  below: { zh: '可能不够快', en: 'May be too slow' },
  unknown: null,
};

/** The lines one row shows, in one language (`zh` true for Chinese). Only the row's own fields; nothing else is read. */
export function machineRowLines(row: MachineCompareRowV1, zh: boolean): { lane: string; monthly: string; perMTok: string | null; fit: string | null; facts: string } {
  const pick = (copy: Copy) => (zh ? copy.zh : copy.en);
  const lane = pick(MACHINE_LANE_COPY[row.lane]);
  let monthly: string;
  if (row.monthlyUsdCents) {
    const text = rangeText(row.monthlyUsdCents, formatUsdCents, zh);
    monthly = zh ? `按你这份用量，每月大约 ${text}` : `About ${text} a month for this usage`;
  } else if (row.fits === 'no') {
    monthly = zh ? '装不下或跑不完，不给价' : 'Does not fit or cannot keep up, so no price';
  } else {
    monthly = zh ? '算不出费用' : 'No cost can be worked out';
  }
  const perMTok = row.usdMicrosPerMTok ? (zh ? `每百万词元 ${rangeText(row.usdMicrosPerMTok, formatUsdMicros, zh)}` : `${rangeText(row.usdMicrosPerMTok, formatUsdMicros, zh)} per million tokens`) : null;
  let fit: string | null = null;
  if (row.vramNeededGb !== null && row.vramAvailableGb !== null) {
    fit = zh
      ? `显存要 ${row.vramNeededGb} GB，有 ${row.vramAvailableGb} GB${row.fits === 'no' ? '，装不下' : ''}`
      : `Needs ${row.vramNeededGb} GB of memory, has ${row.vramAvailableGb} GB${row.fits === 'no' ? ', does not fit' : ''}`;
  }
  const facts = [
    pick(MACHINE_CONFIDENCE_COPY[row.confidence]),
    MACHINE_SPEED_COPY[row.speed] ? pick(MACHINE_SPEED_COPY[row.speed] as Copy) : null,
    row.privacy === 'own_machine' ? (zh ? '数据留在自己的机器上' : 'Data stays on your machine') : zh ? '数据交给对方处理' : 'Data goes to the other side',
    row.lane === 'mine' ? (zh ? '只有你自己看得到' : 'Only you can see this') : null,
  ]
    .filter((part): part is string => !!part)
    .join(' · ');
  return { lane, monthly, perMTok, fit, facts };
}

/** The "with depreciation" line of a `mine` row, or `null`. */
export function machineDepreciationLine(row: MachineCompareRowV1, zh: boolean): string | null {
  if (!row.monthlyWithDepreciationUsdCents) return null;
  const text = rangeText(row.monthlyWithDepreciationUsdCents, formatUsdCents, zh);
  return zh ? `算上折旧每月大约 ${text}` : `About ${text} a month with depreciation`;
}

export function machineAssumptionTexts(row: MachineCompareRowV1, zh: boolean): string[] {
  return row.assumptions.map((key) => (zh ? MACHINE_COMPARE_ASSUMPTION_COPY_V1[key].zh : MACHINE_COMPARE_ASSUMPTION_COPY_V1[key].en));
}

export function machineNoteTexts(notes: MachineCompareResultV1['notes'], zh: boolean): string[] {
  return notes.map((key) => (zh ? MACHINE_COMPARE_NOTE_COPY_V1[key].zh : MACHINE_COMPARE_NOTE_COPY_V1[key].en));
}

/** A catalog model's display name (model names stay as they are). */
export function machineModelName(modelId: string): string {
  return MACHINE_CATALOGS_V1.models.find((model) => model.id === modelId)?.displayName ?? modelId;
}

export function machineGpuName(gpuId: string | null): string | null {
  if (!gpuId) return null;
  return MACHINE_CATALOGS_V1.gpus.find((gpu) => gpu.id === gpuId)?.displayName ?? gpuId;
}

// ── the chat card (`meta` / `machine_compare`, design 5.1) ──────────────────────────────────────

/** A structured stream meta that may be the compare card (read by kind; the decoder still decides what shows). */
export function isMachineCompareMetaKind(meta: unknown): boolean {
  return (meta as { kind?: unknown } | null)?.kind === MACHINE_COMPARE_CARD_KIND_V1;
}

/**
 * The card in one stream meta: exactly `type`, `kind` and `machineCompare`, and a card the shared decoder takes (the same
 * rule as the server's `decodeMachineCompareMetaEventV1`); anything else, or the phone switch off, is `null`.
 */
export function readMachineCompareMeta(meta: unknown, enabled: boolean = MACHINE_MARKET_MOBILE_ENABLED): MachineCompareCardV1 | null {
  if (!enabled) return null;
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return null;
  const record = meta as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 3 || keys[0] !== 'kind' || keys[1] !== 'machineCompare' || keys[2] !== 'type') return null;
  if (record.type !== 'meta' || record.kind !== MACHINE_COMPARE_CARD_KIND_V1) return null;
  return value(decodeMachineCompareCardV1(record.machineCompare));
}

/**
 * Puts the card on this turn's assistant bubble (`turnId`) only, never on an earlier turn; a later card of the same turn
 * replaces the earlier one. `attached` is false when that bubble is not in the list (nothing changes then).
 */
export function withMachineCompareCard<M extends { id: string; role: string; machineCompare?: MachineCompareCardV1 }>(
  messages: readonly M[],
  turnId: string | null,
  card: MachineCompareCardV1,
): { messages: M[]; attached: boolean } {
  const index = turnId ? messages.findIndex((message) => message.id === turnId && message.role === 'assistant') : -1;
  if (index < 0) return { messages: messages as M[], attached: false };
  const next = [...messages];
  next[index] = { ...messages[index], machineCompare: card };
  return { messages: next, attached: true };
}

/** "Open" on a card row: only rows with an offer and our own link have it (mine and new-card rows do not). */
export function machineCardRowOpens(row: MachineCompareRowV1): boolean {
  return row.offerRef !== null && row.openPath !== null && row.openPath === machineMarketOpenPathV1(row.offerRef);
}

export const MACHINE_COMPARE_CARD_COPY = {
  title: { zh: '跑模型的几种做法', en: 'Ways to run the model' },
  model: { zh: '模型', en: 'Model' },
} as const;

// ── "My things" ─────────────────────────────────────────────────────────────────────────────────

/** The one row "My things" gains with the switch on; `null` (nothing extra at all) with it off. */
export function myThingsMachineMarketEntry(enabled: boolean = MACHINE_MARKET_MOBILE_ENABLED): { route: 'MachineMarket'; label: Copy; hint: Copy } | null {
  if (!enabled) return null;
  return {
    route: 'MachineMarket',
    label: { zh: '看看跑模型怎么最划算', en: 'See the cheapest way to run a model' },
    hint: { zh: '按量调用、租机器、买卡、用自己的机器，放在一张表里比', en: 'Pay per token, rent, buy a card or use your own machine, side by side' },
  };
}

// ── the reference value card on a thing's detail page (design 6) ────────────────────────────────

/**
 * The reference value to draw, or `null`: the phone switch off, the key absent (server switch off) or `null` (the thing
 * matches no card in the GPU catalog). With `null` the detail page is exactly what it was.
 */
export function machineReferenceOf(view: { referenceValue?: DeviceAssetReferenceValueV1 | null }, enabled: boolean = MACHINE_MARKET_MOBILE_ENABLED): DeviceAssetReferenceValueV1 | null {
  if (!enabled) return null;
  return view.referenceValue ?? null;
}

function moneyText(money: DeviceAssetMoneyV1, zh: boolean): string {
  const amount = (money.amountMinor / 100).toFixed(money.amountMinor % 100 === 0 ? 0 : 2);
  // Chinese lines carry no Latin letters: "1800 新元" rather than "S$1800".
  if (money.currency === 'SGD') return zh ? `${amount} 新元` : `S$${amount}`;
  return `$${amount}`;
}

/** The card's lines in one language (GPU and model names stay as they are). */
export function machineReferenceLines(reference: DeviceAssetReferenceValueV1, zh: boolean): { gpu: string; resale: string; savings: string | null } {
  const gpu = machineGpuName(reference.gpuModel) ?? reference.gpuModel;
  const { basis, amount, sampleCount } = reference.resale;
  let resale: string;
  if (basis === 'platform_resale' && amount) {
    resale = zh ? `平台二手同型号的中间价 ${moneyText(amount, true)}（${sampleCount} 条）` : `Middle price of the same card on the platform's second-hand market: ${moneyText(amount, false)} (${sampleCount})`;
  } else if (basis === 'depreciation' && amount) {
    resale = zh ? `按首发建议零售价折旧估算 ${moneyText(amount, true)}` : `Estimated from the launch price with depreciation: ${moneyText(amount, false)}`;
  } else {
    resale = zh ? `平台二手的数据不够（${sampleCount} 条），先不给数` : `Not enough second-hand data yet (${sampleCount}), so no figure`;
  }
  let savings: string | null = null;
  if (reference.savings) {
    const s = reference.savings;
    const { low, high } = s.monthlyUsdCents;
    const model = machineModelName(s.modelId);
    const usage = zh ? `每月输入 ${s.monthlyInputMTok}、输出 ${s.monthlyOutputMTok} 百万词元` : `${s.monthlyInputMTok} million input and ${s.monthlyOutputMTok} million output tokens a month`;
    if (low >= 0) {
      const text = rangeText({ low, high }, formatUsdCents, zh);
      savings = zh ? `用这张卡跑 ${model}（${usage}），比按量调用每月省大约 ${text}` : `Running ${model} on this card (${usage}) saves about ${text} a month against paying per token`;
    } else if (high <= 0) {
      const text = rangeText({ low: -high, high: -low }, formatUsdCents, zh);
      savings = zh ? `用这张卡跑 ${model}（${usage}），比按量调用每月多花大约 ${text}` : `Running ${model} on this card (${usage}) costs about ${text} a month more than paying per token`;
    } else {
      const text = rangeText({ low, high }, formatUsdCents, zh);
      savings = zh ? `用这张卡跑 ${model}（${usage}），和按量调用差不多（每月相差 ${text}）` : `Running ${model} on this card (${usage}) is about the same as paying per token (${text} a month)`;
    }
  }
  return { gpu, resale, savings };
}

/** "Use this figure": what goes into the edit box, or `null` when there is no figure. It saves nothing. */
export function machineReferenceEstimateFill(reference: DeviceAssetReferenceValueV1): { text: string; currency: DeviceAssetMoneyV1['currency'] } | null {
  const amount = reference.resale.amount;
  if (!amount) return null;
  return { text: (amount.amountMinor / 100).toFixed(amount.amountMinor % 100 === 0 ? 0 : 2), currency: amount.currency };
}

/**
 * The currency the edit box saves in: what "use this figure" chose, else the owner's current estimate's currency, else
 * Singapore dollars. A typed number never silently changes the currency of the owner's own figure.
 */
export function machineEstimateCurrencyOf(
  chosen: DeviceAssetMoneyV1['currency'] | null,
  current: { currency: DeviceAssetMoneyV1['currency'] } | null | undefined,
): DeviceAssetMoneyV1['currency'] {
  return chosen ?? current?.currency ?? 'SGD';
}

/** The edit box → the estimate to save, or `null` when the text is not an amount ("1200", "1200.50"). */
export function machineEstimateOf(text: string, currency: DeviceAssetMoneyV1['currency']): DeviceAssetMoneyV1 | null {
  const trimmed = typeof text === 'string' ? text.trim().replace(/^(S\$|\$)/i, '') : '';
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, cents = ''] = trimmed.split('.');
  const amountMinor = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  return amountMinor > 0 ? { amountMinor, currency } : null;
}

export const MACHINE_REFERENCE_COPY = {
  title: { zh: '参考估值', en: 'Reference value' },
  explain: {
    zh: '只是参考，不会改你自己填的「现在大概值」。点「用这个数」只把数填进下面的框，按「保存」才算数。',
    en: 'Only a reference; it never changes your own "worth now". "Use this figure" only fills the box below; it counts once you press "Save".',
  },
  card: { zh: '显卡', en: 'Card' },
  use: { zh: '用这个数', en: 'Use this figure' },
  box: { zh: '我觉得现在值', en: 'I think it is worth' },
  save: { zh: '保存', en: 'Save' },
  saved: { zh: '已保存。', en: 'Saved.' },
  invalid: { zh: '请填一个大于 0 的金额。', en: 'Enter an amount above 0.' },
  more: { zh: '看看跑模型怎么最划算', en: 'See the cheapest way to run a model' },
} as const;

// ── copy ────────────────────────────────────────────────────────────────────────────────────────

export const MACHINE_MARKET_MOBILE_FAILURE_COPY: Readonly<Record<MachineMarketMobileFailure, Copy>> = {
  off: { zh: '这个版本还没有机器市场。', en: 'The machine market is not in this version.' },
  closed: { zh: '没有找到，或者还没对你开放。', en: 'Not found, or not open to you yet.' },
  invalid_input: { zh: '有一项填得不对，请检查后再试。', en: 'One of the fields is not valid. Check it and try again.' },
  model_unknown: { zh: '没有认出这个模型，请从列表里选一个。', en: 'This model is not recognised. Pick one from the list.' },
  rate_limited: { zh: '太频繁了，请稍后再试。', en: 'Too many tries. Try again later.' },
  unavailable: { zh: '机器市场暂时用不了，请稍后再试。', en: 'The machine market is unavailable right now. Try again later.' },
  unreadable: { zh: '读不懂服务器的回答，请稍后再试。', en: 'The answer from the server cannot be read. Try again later.' },
  network: { zh: '网络不稳，请稍后再试。', en: 'Network trouble. Please try again.' },
  failed: { zh: '没有处理成功，请重试。', en: 'That did not go through. Try again.' },
};

export const MACHINE_MARKET_COPY = {
  marketTitle: { zh: '跑模型怎么最划算', en: 'Cheapest way to run a model' },
  offerTitle: { zh: '一条挂牌', en: 'One listing' },
  intro: {
    zh: '填一份每月的用量，把按量调用、租机器、买卡和你自己的机器放在一张表里比。都是估算，下单在对方网站。',
    en: 'Enter one month of usage and compare paying per token, renting, buying a card and your own machines side by side. These are estimates; you order on the other side’s site.',
  },
  model: { zh: '开源模型', en: 'Open model' },
  input: { zh: '每月输入（百万词元）', en: 'Input a month (million tokens)' },
  output: { zh: '每月输出（百万词元）', en: 'Output a month (million tokens)' },
  region: { zh: '只看这个地区的', en: 'Only this region' },
  compare: { zh: '比一比', en: 'Compare' },
  formInvalid: { zh: '用量要填数字，输入加输出至少 0.001 百万词元。', en: 'Enter numbers; input plus output at least 0.001 million tokens.' },
  empty: { zh: '这份用量下还没有可比的做法。', en: 'Nothing to compare for this usage yet.' },
  mineHint: { zh: '登录以后，表里会加上你自己的机器（只有你看得到）。', en: 'Sign in to add your own machines to the table (only you can see them).' },
  open: { zh: '去看看', en: 'Open' },
  details: { zh: '详情', en: 'Details' },
  assumptions: { zh: '这些数怎么算的', en: 'How these numbers are worked out' },
  howItWorks: {
    zh: '按量调用用对方公开的单价；租和买先看模型装不装得进显存，再按速度估一个月要跑多久。区间宽的标「估算」。',
    en: 'Pay per token uses the published rates; renting and buying first check whether the model fits in memory, then estimate how long the month takes. Wide ranges are marked as estimates.',
  },
  source: { zh: '来源', en: 'Source' },
  fetchedAt: { zh: '取到的时间', en: 'Fetched' },
  spec: { zh: '规格', en: 'Spec' },
  price: { zh: '价格', en: 'Price' },
  assurance: { zh: '核验', en: 'Verification' },
  region2: { zh: '所在地', en: 'Region' },
  yourUsage: { zh: '按你这份用量', en: 'For your usage' },
} as const;

export const MACHINE_ASSURANCE_COPY: Readonly<Record<MachineOfferV1['assurance'], Copy>> = {
  published: { zh: '对方公开的价目', en: 'Published price list' },
  domain_verified: { zh: '域名已核验', en: 'Domain verified' },
  device_signed: { zh: '设备签名', en: 'Signed by the device' },
};

export const MACHINE_RENT_PERIOD_COPY: Readonly<Record<'hour' | 'day' | 'month', Copy>> = {
  hour: { zh: '每小时', en: 'an hour' },
  day: { zh: '每天', en: 'a day' },
  month: { zh: '每月', en: 'a month' },
};

/** An ISO time as `YYYY-MM-DD HH:MM` on this phone's clock, or `null`. */
export function machineLocalMinute(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** An offer's price in one line. */
export function machineOfferPriceText(offer: MachineOfferV1, zh: boolean): string {
  const p = offer.price;
  if (offer.mode === 'per_token') {
    const input = formatUsdMicros(p.inputUsdMicrosPerMTok ?? 0);
    const output = formatUsdMicros(p.outputUsdMicrosPerMTok ?? 0);
    return zh ? `每百万词元：输入 ${input}，输出 ${output}` : `Per million tokens: input ${input}, output ${output}`;
  }
  if (offer.mode === 'rent') {
    const period = MACHINE_RENT_PERIOD_COPY[p.rentPeriod ?? 'hour'];
    const min = p.minRentPeriods ? (zh ? `，最少 ${p.minRentPeriods} 个周期` : `, at least ${p.minRentPeriods} periods`) : '';
    return zh ? `${period.zh} ${formatUsdCents(p.rentUsdCents ?? 0)}${min}` : `${formatUsdCents(p.rentUsdCents ?? 0)} ${period.en}${min}`;
  }
  return zh ? `一口价 ${formatUsdCents(p.saleUsdCents ?? 0)}` : `Price ${formatUsdCents(p.saleUsdCents ?? 0)}`;
}

/** An offer's machine in one line (GPU model names stay as they are). */
export function machineOfferSpecText(offer: MachineOfferV1, zh: boolean): string | null {
  const s = offer.spec;
  const gpu = machineGpuName(s.gpuModel);
  const parts: string[] = [];
  if (gpu) parts.push(s.gpuCount && s.gpuCount > 1 ? `${gpu} × ${s.gpuCount}` : gpu);
  if (s.vramGbPerGpu) parts.push(zh ? `每张 ${s.vramGbPerGpu} GB 显存` : `${s.vramGbPerGpu} GB each`);
  if (s.multiGpuPooled) parts.push(zh ? '卡之间有互联' : 'cards linked');
  if (offer.modelId) parts.push(machineModelName(offer.modelId));
  return parts.length ? parts.join(' · ') : null;
}
