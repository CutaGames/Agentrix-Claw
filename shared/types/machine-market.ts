/**
 * Machine economy stage 1, block A (`release-1203/me-design/stage1-design.md`): the contract the backend, web, mobile and
 * desktop share for "list, search and compare machines, no money".
 *
 * - `MachineOfferV1`: one public listing (pay per token, rent, or buy). Only three origins exist: an external public price
 *   list, the platform itself, a verified company or data centre. A person's own machine is never a public offer (D24); the
 *   owner's own rows (`lane: 'mine'`) are computed per request from `MachineMineInputV1` and never stored.
 * - `MachineWorkloadV1` → `machineCompareV1(...)` → `MachineCompareRowV1[]`: every way of running the same monthly usage,
 *   priced as "USD per million tokens" and "USD per month". It first checks whether the model fits in the memory (4.3); a
 *   row that does not fit carries no price.
 * - `isAllowedOfferUrlV1`: the only rule for where "open on their site" may lead (section 8).
 *
 * There is no payment, escrow, wallet, budget, order or referral field anywhere in this file: stage 1 does not touch money.
 * Every decoder takes exactly the listed keys; one unknown key, a value out of range or a wrong combination makes the whole
 * value unreadable (same approach as `decodeUnifiedMarketListV1` and `decodeResaleDiscoveryItemV1`).
 *
 * Switches (server reads them per call, exactly `'1'` is on, default off): see `MACHINE_MARKET_FLAGS_V1`.
 */
import { DEVICE_ASSET_CONDITIONS_V1, deviceAssetsShapeV1, isIsoDateV1, type DeviceAssetConditionV1 } from './device-assets';

export const MACHINE_MARKET_SCHEMA_VERSION_V1 = 1 as const;

// ── switches ──────────────────────────────────────────────────────────────────────────────────

export const MACHINE_MARKET_FLAGS_V1 = {
  /** Backend master switch: off, every `/api/machine-market/*` route is the 404 of a route that does not exist. */
  market: 'MACHINE_MARKET_V1_ENABLED',
  /** In-chat tool and MCP tool (also needs `market`). */
  tools: 'MACHINE_MARKET_TOOLS_V1_ENABLED',
  /** Company and data-centre self listing (also needs `market`). */
  suppliers: 'MACHINE_SUPPLIERS_V1_ENABLED',
  /** "My things" reference value (also needs `DEVICE_ASSETS_LEDGER_V1_ENABLED`). */
  assetReference: 'MACHINE_ASSET_REFERENCE_V1_ENABLED',
  /** Runs the erasure hook even while `market` is off (an environment that had the market on once). */
  erasureHook: 'MACHINE_MARKET_ERASURE_HOOK_ENABLED',
  web: 'NEXT_PUBLIC_MACHINE_MARKET_ENABLED',
  mobile: 'EXPO_PUBLIC_MACHINE_MARKET_ENABLED',
  desktop: 'VITE_MACHINE_MARKET_ENABLED',
} as const;

// ── sources ───────────────────────────────────────────────────────────────────────────────────

/**
 * The only sources stage 1 takes (3.2). Every other candidate's terms forbid comparison, competing use, scraping or public
 * display, or could not be read; adding one needs written permission first, and a new key here.
 */
export const MACHINE_SOURCE_KEYS_V1 = ['agentrix_api', 'azure_retail', 'business'] as const;
export type MachineSourceKeyV1 = (typeof MACHINE_SOURCE_KEYS_V1)[number];

export const MACHINE_OFFER_ORIGINS_V1 = ['external', 'platform', 'business'] as const;
export type MachineOfferOriginV1 = (typeof MACHINE_OFFER_ORIGINS_V1)[number];

/** Which origin each source writes. A listing whose source and origin disagree is unreadable. */
export const MACHINE_SOURCE_ORIGIN_V1: Readonly<Record<MachineSourceKeyV1, MachineOfferOriginV1>> = {
  agentrix_api: 'platform',
  azure_retail: 'external',
  business: 'business',
};

/** `MACHINE_SOURCE_<KEY>_ENABLED`, e.g. `MACHINE_SOURCE_AZURE_RETAIL_ENABLED`. `business` is governed by `suppliers`. */
export function machineSourceFlagV1(sourceKey: MachineSourceKeyV1): string {
  return `MACHINE_SOURCE_${sourceKey.toUpperCase()}_ENABLED`;
}

// ── vocabulary ────────────────────────────────────────────────────────────────────────────────

export const MACHINE_OFFER_MODES_V1 = ['per_token', 'rent', 'sale'] as const;
export type MachineOfferModeV1 = (typeof MACHINE_OFFER_MODES_V1)[number];
/**
 * `published`: the source's own public price, with source and time. `domain_verified`: a company that proved it controls
 * its domain. `device_signed`: a machine's own signed declaration; only ever on the owner's own rows, never on an offer.
 */
export const MACHINE_OFFER_ASSURANCE_V1 = ['published', 'domain_verified', 'device_signed'] as const;
export type MachineOfferAssuranceV1 = (typeof MACHINE_OFFER_ASSURANCE_V1)[number];
export const MACHINE_RENT_PERIODS_V1 = ['hour', 'day', 'month'] as const;
export type MachineRentPeriodV1 = (typeof MACHINE_RENT_PERIODS_V1)[number];
export const MACHINE_RENT_PERIOD_HOURS_V1: Readonly<Record<MachineRentPeriodV1, number>> = { hour: 1, day: 24, month: 730 };
export const MACHINE_OFFER_AVAILABILITY_V1 = ['available', 'limited', 'unknown'] as const;
export type MachineOfferAvailabilityV1 = (typeof MACHINE_OFFER_AVAILABILITY_V1)[number];
/** Same list as the "My things" ledger. */
export const MACHINE_SALE_CONDITIONS_V1 = DEVICE_ASSET_CONDITIONS_V1;
export type MachineSaleConditionV1 = DeviceAssetConditionV1;
/**
 * Model vendors: the same list as `shared/types/model-vendor.ts` on the pool line (`MODEL_VENDORS_V1`), which is not on this
 * branch yet. Once it is merged the backend fills `modelVendor` with `modelVendorOfV1(modelId)`; the list here must stay equal.
 */
export const MACHINE_MODEL_VENDORS_V1 = ['anthropic', 'openai', 'gemini', 'grok', 'deepseek', 'kimi', 'zhipu', 'qwen', 'minimax', 'doubao', 'other'] as const;
export type MachineModelVendorV1 = (typeof MACHINE_MODEL_VENDORS_V1)[number];
/** Export-control class of a GPU model; the rule table of gate 8 (`gate8-design.md` 3.4) overrides it, default `unknown`. */
export const MACHINE_GPU_EXPORT_CLASSES_V1 = ['advanced', 'not_controlled', 'unknown'] as const;
export type MachineGpuExportClassV1 = (typeof MACHINE_GPU_EXPORT_CLASSES_V1)[number];
/** Where a click on "open" came from (`?ch=`), counted per day only. */
export const MACHINE_MARKET_CHANNELS_V1 = ['web', 'mobile', 'desktop', 'chat', 'mcp'] as const;
export type MachineMarketChannelV1 = (typeof MACHINE_MARKET_CHANNELS_V1)[number];

export const MACHINE_COMPARE_LANES_V1 = ['per_token', 'rent', 'buy', 'mine'] as const;
export type MachineCompareLaneV1 = (typeof MACHINE_COMPARE_LANES_V1)[number];
export const MACHINE_COMPARE_FITS_V1 = ['yes', 'no', 'unknown'] as const;
export type MachineCompareFitsV1 = (typeof MACHINE_COMPARE_FITS_V1)[number];
export const MACHINE_COMPARE_SPEEDS_V1 = ['meets', 'below', 'unknown'] as const;
export type MachineCompareSpeedV1 = (typeof MACHINE_COMPARE_SPEEDS_V1)[number];
export const MACHINE_COMPARE_PRIVACY_V1 = ['own_machine', 'third_party'] as const;
export type MachineComparePrivacyV1 = (typeof MACHINE_COMPARE_PRIVACY_V1)[number];
export const MACHINE_COMPARE_CONFIDENCE_V1 = ['measured', 'published', 'estimated'] as const;
export type MachineCompareConfidenceV1 = (typeof MACHINE_COMPARE_CONFIDENCE_V1)[number];
export const MACHINE_QUANT_BITS_V1 = [4, 8, 16] as const;
export type MachineQuantBitsV1 = (typeof MACHINE_QUANT_BITS_V1)[number];

// ── limits ────────────────────────────────────────────────────────────────────────────────────

export const MACHINE_MARKET_LIMITS_V1 = {
  titleMax: 80,
  sourceNameMax: 40,
  regionLabelMax: 40,
  onlineWindowsMax: 7,
  gpuCountMin: 1,
  gpuCountMax: 64,
  vramGbMin: 1,
  vramGbMax: 512,
  modelIdMax: 128,
  /** Micro-USD per million tokens: $0.10 = 100000. */
  perMTokMicrosMax: 100_000_000_000,
  rentUsdCentsMax: 100_000_000,
  saleUsdCentsMax: 1_000_000_000,
  minRentPeriodsMax: 366,
  monthlyMTokMax: 100_000,
  /** Input plus output must be at least this many million tokens a month. */
  monthlyMTokTotalMin: 0.001,
  minOutputTokPerSecMax: 10_000,
  horizonMonthsMin: 1,
  horizonMonthsMax: 60,
  electricityUsdPerKwhMax: 5,
  contextTokensMin: 256,
  contextTokensMax: 1_048_576,
  extraMachineUsdMax: 1_000_000,
  offersPageMax: 20,
  cursorMax: 200,
  compareRowsMax: 100,
  toolRowsDefault: 6,
  toolRowsMax: 10,
  supplierOffersMax: 50,
  /** `machine_offers.external_url` (stored, never sent to clients). */
  externalUrlMax: 500,
  assumptionsMax: 24,
  /**
   * Monthly cents and micro-USD per million tokens in a compare row. `microsPerMTokMax` stays below
   * `Number.MAX_SAFE_INTEGER` and is high enough that a $20,000-a-month machine at the smallest usage still decodes;
   * `machineCompareV1` leaves out any row that would go past these.
   */
  centsMax: 10_000_000_000_000,
  microsPerMTokMax: 9_000_000_000_000_000,
  /** `staleAt` at most this long after `fetchedAt`. */
  offerWindowMsMax: 7 * 86_400_000,
  /** The compare leaves out offers fetched more than this far in the future. */
  offerFetchedAtSkewMs: 5 * 60_000,
  vramNeededGbMax: 100_000,
} as const;

export const MACHINE_MARKET_RATE_LIMITS_V1 = {
  /** `GET /go/:offerRef`, not signed in: per source IP (memory only, never stored or logged) and per process. */
  goPerIpPerMinute: 20,
  goPerProcessPerMinute: 1200,
  /** Public lists, compare and the MCP tool: same as the resale search. */
  searchPerSourcePerMinute: 30,
  searchPerProcessPerMinute: 600,
} as const;

/** Outbound fetches of a supplier's token file and offers feed (always through `guardedFetch`, `followRedirects: false`). */
export const MACHINE_SUPPLIER_FETCH_LIMITS_V1 = {
  tokenFileMaxBytes: 1024,
  feedMaxBytes: 256 * 1024,
  timeoutMs: 10_000,
  maxRedirects: 2,
  feedRefreshHours: 6,
} as const;
export const MACHINE_SUPPLIER_TOKEN_FILE_PATH_V1 = '/.well-known/agentrix-supplier.txt';
export const MACHINE_SUPPLIER_FEED_PATH_V1 = '/.well-known/agentrix-offers.json';
export const MACHINE_SUPPLIER_DNS_TXT_PREFIX_V1 = 'agentrix-supplier=';

export const MACHINE_OFFER_REF_PATTERN_V1 = /^mof_[0-9a-f]{32}$/;
export const MACHINE_SUPPLIER_REF_PATTERN_V1 = /^msp_[0-9a-f]{32}$/;
/** GPU catalog ids: `nvidia-h100-sxm-80g`, `nvidia-rtx-4090`. */
export const MACHINE_GPU_ID_PATTERN_V1 = /^[a-z0-9][a-z0-9-]{1,47}$/;
/** Open-model catalog ids or a vendor's model id on the platform price table. */
export const MACHINE_MODEL_ID_PATTERN_V1 = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,127}$/;
export const MACHINE_COUNTRY_PATTERN_V1 = /^[A-Z]{2}$/;
const CURSOR_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;
/** Same as the device rule windows (`deviceRuleWindowContainsV0`): `HH:MM-HH:MM` or `1,2,3/HH:MM-HH:MM` (ISO weekdays). */
const WINDOW_PATTERN = /^(?:([1-7](?:,[1-7]){0,6})\/)?(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d$/;

// ── routes (under `/api`) ─────────────────────────────────────────────────────────────────────

export const MACHINE_MARKET_PATH_V1 = '/machine-market';
export const MACHINE_MARKET_ROUTES_V1 = {
  offers: '/machine-market/offers',
  compare: '/machine-market/compare',
  catalog: '/machine-market/catalog',
  suppliers: '/machine-market/suppliers',
  supplierMe: '/machine-market/suppliers/me',
  supplierDomainCheck: '/machine-market/suppliers/me/domain-check',
  supplierOffers: '/machine-market/suppliers/me/offers',
  adminSuppliers: '/machine-market/admin/suppliers',
  adminSources: '/machine-market/admin/sources',
} as const;
export function machineMarketOfferPathV1(offerRef: string): string {
  return `${MACHINE_MARKET_ROUTES_V1.offers}/${encodeURIComponent(offerRef)}`;
}
export function machineMarketGoPathV1(offerRef: string): string {
  return `${MACHINE_MARKET_PATH_V1}/go/${encodeURIComponent(offerRef)}`;
}
/**
 * `MachineOfferV1.openPath`: our redirect on the API origin, never the outside link itself. Clients add `?ch=` with
 * `machineMarketOpenUrlV1`.
 */
export function machineMarketOpenPathV1(offerRef: string): string {
  return `/api${machineMarketGoPathV1(offerRef)}`;
}
export function machineMarketOpenUrlV1(openPath: string, channel: MachineMarketChannelV1): string {
  return `${openPath}?ch=${channel}`;
}
export function machineMarketAdminSupplierDecisionPathV1(supplierRef: string): string {
  return `${MACHINE_MARKET_ROUTES_V1.adminSuppliers}/${encodeURIComponent(supplierRef)}/decision`;
}

/** Tool names. The in-chat tool is the same on `/openclaw/proxy/:id/stream` and signed-in `/claude/chat`. */
export const MACHINE_MARKET_COMPARE_TOOL_NAME_V1 = 'machine_market_compare' as const;
export const MACHINE_MARKET_MCP_TOOL_NAME_V1 = 'machine_market_search' as const;
/** `kind` of the card payload both chat paths send after the tool result (`MachineCompareCardV1`). */
export const MACHINE_COMPARE_CARD_KIND_V1 = 'machine_compare' as const;

// ── errors ────────────────────────────────────────────────────────────────────────────────────

export const MACHINE_MARKET_ERROR_CODES_V1 = [
  'not_found',
  'invalid_input',
  'model_unknown',
  'rate_limited',
  'supplier_exists',
  'supplier_not_found',
  'supplier_not_approved',
  'domain_not_allowed',
  'domain_not_verified',
  'offer_url_not_allowed',
  'offers_limit',
  'machine_market_unavailable',
  'supplier_changed',
] as const;
export type MachineMarketErrorCodeV1 = (typeof MACHINE_MARKET_ERROR_CODES_V1)[number];
export const MACHINE_MARKET_ERROR_MESSAGES_V1: Record<MachineMarketErrorCodeV1, string> = {
  not_found: '没有找到。 Not found.',
  invalid_input: '有一项填得不对。 One of the fields is not valid.',
  model_unknown: '没有认出这个模型，请从列表里选一个开源模型。 This model is not recognised. Please pick an open model from the list.',
  rate_limited: '请求太频繁，请稍后再试。 Too many requests. Please try again later.',
  supplier_exists: '你已经申请过供给方了。 You have already applied as a supplier.',
  supplier_not_found: '还没有申请成为供给方。 You have not applied as a supplier yet.',
  supplier_not_approved: '审核通过以后才能公开挂牌。 Listings go public once the review is approved.',
  domain_not_allowed: '这个域名不能用来核验，请填你们自己的官网域名。 This domain cannot be verified. Please use your own website domain.',
  domain_not_verified: '没有在你们的域名上找到核验口令。 The verification token was not found on your domain.',
  offer_url_not_allowed: '跳转链接必须是核过的域名下的安全链接。 The link must be a secure link on your verified domain.',
  offers_limit: '一次最多 50 条挂牌。 Up to 50 listings at a time.',
  machine_market_unavailable: '机器市场暂时用不了，请稍后再试。 The machine market is unavailable right now. Please try again later.',
  /** A check, a decision or an edit met a supplier row that changed after it was read; nothing was written. */
  supplier_changed: '供给方资料刚刚有变动，请刷新后再试。 The supplier profile just changed. Please refresh and try again.',
};

// ── shapes ────────────────────────────────────────────────────────────────────────────────────

export interface MachineSpecV1 {
  /** A GPU catalog id; `null` when not recognised. */
  gpuModel: string | null;
  /** 1–64. */
  gpuCount: number | null;
  /** Several cards in one machine whose memory adds up (NVLink or the same machine); `null` = the catalog default. */
  multiGpuPooled: boolean | null;
  /**
   * The catalog default unless the listing says otherwise (e.g. a 48 GB modified card), 1–512. For a catalog card the
   * compare counts at most twice the catalog figure.
   */
  vramGbPerGpu: number | null;
  /** ISO 3166-1 alpha-2, upper case; `null` when not known. */
  regionCountry: string | null;
  /** E.g. 「新加坡」, ≤ 40 characters; never a street or a site address. */
  regionLabel: string | null;
  /** Online windows in the device-rule form, at most 7. */
  onlineWindows: string[] | null;
}

/** Integers only, USD only in stage 1. Exactly the keys of the offer's mode are present. */
export interface MachinePriceV1 {
  /** per_token: micro-USD per million input tokens ($0.10 = 100000). */
  inputUsdMicrosPerMTok?: number;
  /** per_token: micro-USD per million output tokens. */
  outputUsdMicrosPerMTok?: number;
  /** rent: cents for one period. */
  rentUsdCents?: number;
  rentPeriod?: MachineRentPeriodV1;
  /** rent: the shortest rental the source states. */
  minRentPeriods?: number;
  /** sale: the asking price, cents. */
  saleUsdCents?: number;
  saleCondition?: MachineSaleConditionV1;
}

export interface MachineOfferV1 {
  /** `mof_` + 32 hex. */
  offerRef: string;
  origin: MachineOfferOriginV1;
  sourceKey: MachineSourceKeyV1;
  /** What the interface shows as the source, e.g. 「Azure 公开价目」. */
  sourceName: string;
  mode: MachineOfferModeV1;
  /** Required for per_token: an open-model catalog id, or a vendor's model id (platform). */
  modelId: string | null;
  /** `other` when there is no model. */
  modelVendor: MachineModelVendorV1;
  title: string;
  spec: MachineSpecV1;
  price: MachinePriceV1;
  availability: MachineOfferAvailabilityV1;
  /** `published` for external and platform, `domain_verified` for business. */
  assurance: MachineOfferAssuranceV1;
  /** When we last got it from the source. */
  fetchedAt: string;
  /** Not shown after this (twice the source's refresh period). */
  staleAt: string;
  /** Always `machineMarketOpenPathV1(offerRef)`. */
  openPath: string;
}

/** `GET /machine-market/offers`. */
export interface MachineOfferListV1 {
  schemaVersion: 1;
  items: MachineOfferV1[];
  nextCursor: string | null;
}

/** One month of usage to price (4.1). Million tokens a month, input plus output at least 0.001. */
export interface MachineWorkloadV1 {
  /** An open-model id or a common spelling of it; the server maps it to the catalog (`machineOpenModelIdOfV1`). */
  modelId: string;
  monthlyInputMTok: number;
  monthlyOutputMTok: number;
  /** Speed each request needs, output tokens per second (marks `speed`). */
  minOutputTokPerSec?: number;
  /** Buying: months to spread the price over, default 24, 1–60. */
  horizonMonths?: number;
  /** Default `MACHINE_COMPARE_DEFAULTS_V1.electricityUsdPerKwh`. */
  electricityUsdPerKwh?: number;
  /** Weight precision; default the model's common release precision. */
  quantBits?: MachineQuantBitsV1;
  /** Default min(4096, the model's limit). */
  contextTokens?: number;
  /** Buying: what the rest of the machine costs (host, power supply, cooling), whole USD, default 0. */
  extraMachineUsd?: number;
}

/** `POST /machine-market/compare` body. `mine` rows only for a signed-in caller and only that caller's machines. */
export interface MachineCompareRequestV1 extends MachineWorkloadV1 {
  lanes?: MachineCompareLaneV1[];
  /** Only supply in this country or region. */
  country?: string;
}

export interface MachineUsdRangeV1 {
  low: number;
  high: number;
}

export interface MachineCompareRowV1 {
  /** `null` for the owner's own machines and the "buy a new card" rows (not stored). */
  offerRef: string | null;
  lane: MachineCompareLaneV1;
  title: string;
  /** Cents a month; `low < high` when the throughput is uncertain; `null` when it does not fit. */
  monthlyUsdCents: MachineUsdRangeV1 | null;
  /** Micro-USD per million tokens at this usage's input/output mix; `null` when it does not fit. */
  usdMicrosPerMTok: MachineUsdRangeV1 | null;
  /** `mine` only: the electricity plus the card's depreciation, when the purchase price is known; otherwise `null`. */
  monthlyWithDepreciationUsdCents: MachineUsdRangeV1 | null;
  /** First the memory (4.3), then whether one machine gets through the month's usage. `no` ⇒ both prices `null`. */
  fits: MachineCompareFitsV1;
  /** What the model needs (GB, rounded up to 0.1); `null` for per_token. */
  vramNeededGb: number | null;
  /** What this machine has for one copy of the model (GB); `null` for per_token or when unknown. */
  vramAvailableGb: number | null;
  speed: MachineCompareSpeedV1;
  privacy: MachineComparePrivacyV1;
  regionCountry: string | null;
  confidence: MachineCompareConfidenceV1;
  /** Copy keys from `MACHINE_COMPARE_ASSUMPTIONS_V1`, shown as they are. */
  assumptions: MachineCompareAssumptionV1[];
  /** The offer's `openPath`; `null` without an offer. */
  openPath: string | null;
}

export interface MachineCompareResultV1 {
  schemaVersion: 1;
  /** The catalog id the request's model was mapped to. */
  modelId: string;
  rows: MachineCompareRowV1[];
  notes: MachineCompareNoteV1[];
}

/** The card both chat paths send after `machine_market_compare` (rendered as a compare table with "open" buttons). */
export interface MachineCompareCardV1 {
  kind: typeof MACHINE_COMPARE_CARD_KIND_V1;
  schemaVersion: 1;
  modelId: string;
  rows: MachineCompareRowV1[];
  notes: MachineCompareNoteV1[];
}

/**
 * The owner's own machine, read in the request with the owner's session (device capability declaration and "My things").
 * Never stored, never in a public answer, never logged.
 */
export interface MachineMineInputV1 {
  title: string;
  spec: MachineSpecV1;
  /** What the card cost, USD cents; `null` when unknown or not in USD (stage 1 does not convert currencies). */
  purchaseUsdCents: number | null;
  /** `YYYY-MM-DD`. */
  purchasedOn: string | null;
}

// ── catalogs (2.2; code tables, changed through code review) ──────────────────────────────────

export interface MachineGpuCatalogEntryV1 {
  id: string;
  displayName: string;
  vendor: 'nvidia' | 'amd' | 'apple';
  kind: 'datacenter' | 'workstation' | 'consumer' | 'apple_silicon';
  /** GB per card (Apple: unified memory of the base configuration; the device's own figure replaces it). */
  vramGb: number;
  /** Rated board power, W. */
  tdpW: number;
  memoryBandwidthGBps: number;
  /** How many times faster prefill is than decoding; `null` = no source yet (the compare uses 10× to 50×). */
  prefillMultiplier: MachineUsdRangeV1 | null;
  /** Whether several cards' memory adds up by default (SXM / NVLink yes, consumer cards no). */
  multiGpuPooled: boolean;
  /** Launch suggested retail price, whole USD, with its source and date; `null` when the maker does not publish one. */
  msrp: { usd: number; sourceUrl: string; asOf: string } | null;
  exportClass: MachineGpuExportClassV1;
  /** Other spellings, already in `machineCatalogKeyV1` form. */
  aliases: readonly string[];
}

export interface MachineOpenModelCatalogEntryV1 {
  id: string;
  displayName: string;
  /** Billions of parameters (all experts for a mixture of experts). */
  paramsB: number;
  /** Mixture of experts: billions active per token; `null` for a dense model. */
  activeParamsB: number | null;
  contextTokens: number;
  layers: number;
  /** Key/value heads and their size; for latent attention (DeepSeek) one "head" of the cached latent size ÷ 2. */
  kvHeads: number;
  headDim: number;
  /** The common release precision. */
  releaseBits: MachineQuantBitsV1;
  /** Commercial terms need the lawyer (ME-Q11). */
  license: { name: string; url: string };
  aliases: readonly string[];
}

export interface MachineThroughputEntryV1 {
  modelId: string;
  gpuModel: string;
  gpuCount: number;
  quantBits: MachineQuantBitsV1;
  /** Whole machine, all requests together. */
  outputTokPerSec: MachineUsdRangeV1;
  inputTokPerSec: MachineUsdRangeV1;
  /** One request on its own, output tokens per second. */
  singleStreamOutputTokPerSec: number | null;
  kind: MachineCompareConfidenceV1;
  sourceUrl: string | null;
  asOf: string;
}

export interface MachineCatalogsV1 {
  gpus: readonly MachineGpuCatalogEntryV1[];
  models: readonly MachineOpenModelCatalogEntryV1[];
  throughput: readonly MachineThroughputEntryV1[];
}

/** `GET /machine-market/catalog` (for the clients' pickers). */
export interface MachineMarketCatalogViewV1 {
  schemaVersion: 1;
  gpus: MachineGpuCatalogEntryV1[];
  models: MachineOpenModelCatalogEntryV1[];
}

const APACHE_2 = { name: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' } as const;
const LLAMA_31 = { name: 'Llama 3.1 Community License', url: 'https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE' } as const;
const LLAMA_33 = { name: 'Llama 3.3 Community License', url: 'https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/LICENSE' } as const;
const GEMMA = { name: 'Gemma Terms of Use', url: 'https://ai.google.dev/gemma/terms' } as const;

/**
 * GPU catalog. Memory, rated power and memory bandwidth are the makers' published figures; Apple chips are only used for an
 * owner's own Mac, with the base configuration's unified memory and an estimated package power (the device's own figures
 * replace them). Suggested retail prices only where the maker announced one (launch day). `prefillMultiplier` stays `null`
 * until there is a measurement or a published source.
 */
export const MACHINE_GPU_CATALOG_V1: readonly MachineGpuCatalogEntryV1[] = [
  { id: 'nvidia-h200-sxm-141g', displayName: 'NVIDIA H200 SXM 141GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 141, tdpW: 700, memoryBandwidthGBps: 4800, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['h200', 'h200-sxm', 'h200-141gb', 'h200-sxm-141gb', 'h200-141gb-hbm3e'] },
  { id: 'nvidia-h100-sxm-80g', displayName: 'NVIDIA H100 SXM 80GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 80, tdpW: 700, memoryBandwidthGBps: 3350, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['h100-sxm', 'h100-sxm5', 'h100-80gb-hbm3', 'h100-sxm-80gb', 'h100-sxm5-80gb'] },
  { id: 'nvidia-h100-pcie-80g', displayName: 'NVIDIA H100 PCIe 80GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 80, tdpW: 350, memoryBandwidthGBps: 2000, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['h100-pcie', 'h100-pcie-80gb'] },
  { id: 'nvidia-h100-nvl-94g', displayName: 'NVIDIA H100 NVL 94GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 94, tdpW: 400, memoryBandwidthGBps: 3900, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['h100-nvl', 'h100-nvl-94gb'] },
  { id: 'nvidia-a100-sxm-80g', displayName: 'NVIDIA A100 SXM 80GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 80, tdpW: 400, memoryBandwidthGBps: 2039, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['a100-sxm-80gb', 'a100-sxm4-80gb', 'a100-80gb-sxm'] },
  { id: 'nvidia-a100-sxm-40g', displayName: 'NVIDIA A100 SXM 40GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 40, tdpW: 400, memoryBandwidthGBps: 1555, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['a100-sxm-40gb', 'a100-sxm4-40gb', 'a100-40gb-sxm'] },
  { id: 'nvidia-a100-pcie-80g', displayName: 'NVIDIA A100 PCIe 80GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 80, tdpW: 300, memoryBandwidthGBps: 1935, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['a100-pcie-80gb', 'a100-80gb-pcie'] },
  { id: 'nvidia-l40s-48g', displayName: 'NVIDIA L40S 48GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 48, tdpW: 350, memoryBandwidthGBps: 864, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['l40s', 'l40s-48gb'] },
  { id: 'nvidia-l4-24g', displayName: 'NVIDIA L4 24GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 24, tdpW: 72, memoryBandwidthGBps: 300, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['l4', 'l4-24gb'] },
  { id: 'nvidia-a10-24g', displayName: 'NVIDIA A10 24GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 24, tdpW: 150, memoryBandwidthGBps: 600, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['a10', 'a10-24gb'] },
  { id: 'nvidia-t4-16g', displayName: 'NVIDIA T4 16GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 16, tdpW: 70, memoryBandwidthGBps: 320, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['t4', 'tesla-t4', 't4-16gb'] },
  { id: 'nvidia-v100-16g', displayName: 'NVIDIA V100 16GB', vendor: 'nvidia', kind: 'datacenter', vramGb: 16, tdpW: 300, memoryBandwidthGBps: 900, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['v100', 'tesla-v100', 'v100-16gb'] },
  { id: 'amd-mi300x-192g', displayName: 'AMD Instinct MI300X 192GB', vendor: 'amd', kind: 'datacenter', vramGb: 192, tdpW: 750, memoryBandwidthGBps: 5300, prefillMultiplier: null, multiGpuPooled: true, msrp: null, exportClass: 'unknown', aliases: ['mi300x', 'instinct-mi300x', 'mi300x-192gb'] },
  { id: 'nvidia-rtx-6000-ada-48g', displayName: 'NVIDIA RTX 6000 Ada 48GB', vendor: 'nvidia', kind: 'workstation', vramGb: 48, tdpW: 300, memoryBandwidthGBps: 960, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['rtx-6000-ada', 'rtx-6000-ada-generation'] },
  { id: 'nvidia-rtx-5090', displayName: 'NVIDIA GeForce RTX 5090', vendor: 'nvidia', kind: 'consumer', vramGb: 32, tdpW: 575, memoryBandwidthGBps: 1792, prefillMultiplier: null, multiGpuPooled: false, msrp: { usd: 1999, sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/', asOf: '2025-01-06' }, exportClass: 'unknown', aliases: ['rtx-5090', 'geforce-rtx-5090', '5090'] },
  { id: 'nvidia-rtx-5080', displayName: 'NVIDIA GeForce RTX 5080', vendor: 'nvidia', kind: 'consumer', vramGb: 16, tdpW: 360, memoryBandwidthGBps: 960, prefillMultiplier: null, multiGpuPooled: false, msrp: { usd: 999, sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5080/', asOf: '2025-01-06' }, exportClass: 'unknown', aliases: ['rtx-5080', 'geforce-rtx-5080', '5080'] },
  { id: 'nvidia-rtx-4090', displayName: 'NVIDIA GeForce RTX 4090', vendor: 'nvidia', kind: 'consumer', vramGb: 24, tdpW: 450, memoryBandwidthGBps: 1008, prefillMultiplier: null, multiGpuPooled: false, msrp: { usd: 1599, sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/', asOf: '2022-09-20' }, exportClass: 'unknown', aliases: ['rtx-4090', 'geforce-rtx-4090', '4090'] },
  { id: 'nvidia-rtx-4080-super', displayName: 'NVIDIA GeForce RTX 4080 SUPER', vendor: 'nvidia', kind: 'consumer', vramGb: 16, tdpW: 320, memoryBandwidthGBps: 736, prefillMultiplier: null, multiGpuPooled: false, msrp: { usd: 999, sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4080-family/', asOf: '2024-01-08' }, exportClass: 'unknown', aliases: ['rtx-4080-super', 'geforce-rtx-4080-super'] },
  { id: 'nvidia-rtx-3090', displayName: 'NVIDIA GeForce RTX 3090', vendor: 'nvidia', kind: 'consumer', vramGb: 24, tdpW: 350, memoryBandwidthGBps: 936, prefillMultiplier: null, multiGpuPooled: false, msrp: { usd: 1499, sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/30-series/rtx-3090-3090ti/', asOf: '2020-09-01' }, exportClass: 'unknown', aliases: ['rtx-3090', 'geforce-rtx-3090', '3090'] },
  { id: 'apple-m3-max', displayName: 'Apple M3 Max', vendor: 'apple', kind: 'apple_silicon', vramGb: 36, tdpW: 90, memoryBandwidthGBps: 300, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['m3-max'] },
  { id: 'apple-m4-max', displayName: 'Apple M4 Max', vendor: 'apple', kind: 'apple_silicon', vramGb: 36, tdpW: 90, memoryBandwidthGBps: 410, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['m4-max'] },
  { id: 'apple-m2-ultra', displayName: 'Apple M2 Ultra', vendor: 'apple', kind: 'apple_silicon', vramGb: 64, tdpW: 150, memoryBandwidthGBps: 800, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['m2-ultra'] },
  { id: 'apple-m3-ultra', displayName: 'Apple M3 Ultra', vendor: 'apple', kind: 'apple_silicon', vramGb: 96, tdpW: 200, memoryBandwidthGBps: 819, prefillMultiplier: null, multiGpuPooled: false, msrp: null, exportClass: 'unknown', aliases: ['m3-ultra'] },
];

/**
 * Open-weight models only (vendors' closed models are not here; they appear only on the platform's own price list).
 * Architecture figures from each model's published configuration. DeepSeek V3 / R1 cache a 576-wide latent per layer,
 * written as one "head" of 288 so that the usual `2 × layers × heads × headDim` formula holds.
 */
export const MACHINE_OPEN_MODEL_CATALOG_V1: readonly MachineOpenModelCatalogEntryV1[] = [
  { id: 'llama-3.1-8b-instruct', displayName: 'Llama 3.1 8B Instruct', paramsB: 8.03, activeParamsB: null, contextTokens: 131072, layers: 32, kvHeads: 8, headDim: 128, releaseBits: 16, license: LLAMA_31, aliases: ['meta-llama-3.1-8b-instruct', 'llama-3.1-8b', 'llama3.1-8b', 'llama3.1-8b-instruct'] },
  { id: 'llama-3.1-70b-instruct', displayName: 'Llama 3.1 70B Instruct', paramsB: 70.6, activeParamsB: null, contextTokens: 131072, layers: 80, kvHeads: 8, headDim: 128, releaseBits: 16, license: LLAMA_31, aliases: ['meta-llama-3.1-70b-instruct', 'llama-3.1-70b', 'llama3.1-70b', 'llama3.1-70b-instruct'] },
  { id: 'llama-3.1-405b-instruct', displayName: 'Llama 3.1 405B Instruct', paramsB: 405.9, activeParamsB: null, contextTokens: 131072, layers: 126, kvHeads: 8, headDim: 128, releaseBits: 16, license: LLAMA_31, aliases: ['meta-llama-3.1-405b-instruct', 'llama-3.1-405b', 'llama3.1-405b', 'llama3.1-405b-instruct'] },
  { id: 'llama-3.3-70b-instruct', displayName: 'Llama 3.3 70B Instruct', paramsB: 70.6, activeParamsB: null, contextTokens: 131072, layers: 80, kvHeads: 8, headDim: 128, releaseBits: 16, license: LLAMA_33, aliases: ['meta-llama-3.3-70b-instruct', 'llama-3.3-70b', 'llama3.3-70b', 'llama3.3-70b-instruct'] },
  { id: 'qwen2.5-7b-instruct', displayName: 'Qwen2.5 7B Instruct', paramsB: 7.62, activeParamsB: null, contextTokens: 32768, layers: 28, kvHeads: 4, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['qwen2.5-7b', 'qwen-2.5-7b-instruct'] },
  { id: 'qwen2.5-32b-instruct', displayName: 'Qwen2.5 32B Instruct', paramsB: 32.8, activeParamsB: null, contextTokens: 32768, layers: 64, kvHeads: 8, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['qwen2.5-32b', 'qwen-2.5-32b-instruct'] },
  { id: 'qwen2.5-72b-instruct', displayName: 'Qwen2.5 72B Instruct', paramsB: 72.7, activeParamsB: null, contextTokens: 32768, layers: 80, kvHeads: 8, headDim: 128, releaseBits: 16, license: { name: 'Qwen License', url: 'https://huggingface.co/Qwen/Qwen2.5-72B-Instruct/blob/main/LICENSE' }, aliases: ['qwen2.5-72b', 'qwen-2.5-72b-instruct'] },
  { id: 'qwen3-8b', displayName: 'Qwen3 8B', paramsB: 8.2, activeParamsB: null, contextTokens: 32768, layers: 36, kvHeads: 8, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['qwen-3-8b'] },
  { id: 'qwen3-32b', displayName: 'Qwen3 32B', paramsB: 32.8, activeParamsB: null, contextTokens: 32768, layers: 64, kvHeads: 8, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['qwen-3-32b'] },
  { id: 'qwen3-235b-a22b', displayName: 'Qwen3 235B A22B', paramsB: 235, activeParamsB: 22, contextTokens: 32768, layers: 94, kvHeads: 4, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['qwen-3-235b-a22b', 'qwen3-235b'] },
  { id: 'mistral-7b-instruct-v0.3', displayName: 'Mistral 7B Instruct v0.3', paramsB: 7.25, activeParamsB: null, contextTokens: 32768, layers: 32, kvHeads: 8, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['mistral-7b-instruct', 'mistral-7b'] },
  { id: 'mixtral-8x7b-instruct-v0.1', displayName: 'Mixtral 8x7B Instruct v0.1', paramsB: 46.7, activeParamsB: 12.9, contextTokens: 32768, layers: 32, kvHeads: 8, headDim: 128, releaseBits: 16, license: APACHE_2, aliases: ['mixtral-8x7b-instruct', 'mixtral-8x7b'] },
  { id: 'gemma-2-9b-it', displayName: 'Gemma 2 9B', paramsB: 9.24, activeParamsB: null, contextTokens: 8192, layers: 42, kvHeads: 8, headDim: 256, releaseBits: 16, license: GEMMA, aliases: ['gemma-2-9b', 'gemma2-9b-it', 'gemma2-9b'] },
  { id: 'gemma-2-27b-it', displayName: 'Gemma 2 27B', paramsB: 27.2, activeParamsB: null, contextTokens: 8192, layers: 46, kvHeads: 16, headDim: 128, releaseBits: 16, license: GEMMA, aliases: ['gemma-2-27b', 'gemma2-27b-it', 'gemma2-27b'] },
  { id: 'deepseek-v3', displayName: 'DeepSeek V3', paramsB: 671, activeParamsB: 37, contextTokens: 131072, layers: 61, kvHeads: 1, headDim: 288, releaseBits: 8, license: { name: 'DeepSeek Model License', url: 'https://github.com/deepseek-ai/DeepSeek-V3/blob/main/LICENSE-MODEL' }, aliases: ['deepseek-v3-0324', 'deepseek-chat-v3'] },
  { id: 'deepseek-r1', displayName: 'DeepSeek R1', paramsB: 671, activeParamsB: 37, contextTokens: 131072, layers: 61, kvHeads: 1, headDim: 288, releaseBits: 8, license: { name: 'MIT', url: 'https://github.com/deepseek-ai/DeepSeek-R1/blob/main/LICENSE' }, aliases: ['deepseek-r1-0528', 'deepseek-reasoner'] },
];

/** Measured or published throughput (model, GPU, card count, precision). Empty until we measure; the compare estimates. */
export const MACHINE_THROUGHPUT_V1: readonly MachineThroughputEntryV1[] = [];

export const MACHINE_CATALOGS_V1: MachineCatalogsV1 = {
  gpus: MACHINE_GPU_CATALOG_V1,
  models: MACHINE_OPEN_MODEL_CATALOG_V1,
  throughput: MACHINE_THROUGHPUT_V1,
};

/** Lower case, the part after the last `/`, every run of other characters than `a-z 0-9 .` becomes one `-`. */
export function machineCatalogKeyV1(raw: string): string {
  const text = String(raw ?? '').trim().toLowerCase();
  return text
    .slice(text.lastIndexOf('/') + 1)
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The open-model catalog id for an id or a common spelling (`meta-llama/Llama-3.3-70B-Instruct`), or `null`. */
export function machineOpenModelIdOfV1(raw: string, catalogs: MachineCatalogsV1 = MACHINE_CATALOGS_V1): string | null {
  const key = machineCatalogKeyV1(raw);
  if (!key) return null;
  const found = catalogs.models.find((model) => model.id === key || model.aliases.includes(key));
  return found ? found.id : null;
}

/** The GPU catalog id for an id or a known spelling (`H100 80GB HBM3`), or `null`. Exact matches only, never a substring. */
export function machineGpuIdOfV1(raw: string, catalogs: MachineCatalogsV1 = MACHINE_CATALOGS_V1): string | null {
  const key = machineCatalogKeyV1(raw);
  if (!key) return null;
  const found = catalogs.gpus.find((gpu) => gpu.id === key || gpu.aliases.includes(key));
  return found ? found.id : null;
}

/** Up to `max` catalog ids sharing the most name parts with `raw` (for `model_unknown`). */
export function machineModelSuggestionsV1(raw: string, catalogs: MachineCatalogsV1 = MACHINE_CATALOGS_V1, max = 3): string[] {
  const parts = new Set(machineCatalogKeyV1(raw).split(/[-.]/).filter((part) => part.length > 0));
  return catalogs.models
    .map((model) => ({ id: model.id, score: model.id.split(/[-.]/).filter((part) => parts.has(part)).length }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, Math.max(0, max))
    .map((item) => item.id);
}

// ── compare copy ──────────────────────────────────────────────────────────────────────────────

/** What a row's numbers assume. Copy keys, shown as they are; the numbers behind them come from the config. */
export const MACHINE_COMPARE_ASSUMPTIONS_V1 = [
  'per_token_published_price',
  'throughput_measured',
  'throughput_published',
  'throughput_estimated',
  'batch_factor',
  'utilization',
  'prefill_multiplier_default',
  'kv_cache_context',
  'multi_gpu_not_pooled',
  'vram_insufficient',
  'gpu_unknown',
  'capacity_exceeded',
  'capacity_maybe_exceeded',
  'rent_min_periods',
  'rent_min_commitment',
  'buy_msrp',
  'buy_listed_price',
  'buy_excludes_whole_machine',
  'buy_extra_machine_added',
  'residual_value',
  'horizon_months',
  'electricity_price',
  'electricity_gpu_only',
  'hosting_zero',
  'mine_electricity_only',
  'depreciation_from_purchase',
  'estimate_wide',
] as const;
export type MachineCompareAssumptionV1 = (typeof MACHINE_COMPARE_ASSUMPTIONS_V1)[number];
export const MACHINE_COMPARE_ASSUMPTION_COPY_V1: Record<MachineCompareAssumptionV1, { zh: string; en: string }> = {
  per_token_published_price: { zh: '按对方公开的按量价格算。', en: "Priced at the source's published per-token rates." },
  throughput_measured: { zh: '速度是在这种机器上实际量的。', en: 'The speed was measured on this kind of machine.' },
  throughput_published: { zh: '速度来自厂家或公开的测试。', en: 'The speed comes from the maker or a public benchmark.' },
  throughput_estimated: { zh: '速度是按显存带宽估的，只给量级。', en: 'The speed is estimated from memory bandwidth and only gives the order of magnitude.' },
  batch_factor: { zh: '多个请求一起跑时的加速按批量系数估。', en: 'The speed-up of serving several requests at once is estimated with a batch factor.' },
  utilization: { zh: '按利用率估机器真正在干活的时间。', en: 'The time the machine actually works is estimated with a utilisation rate.' },
  prefill_multiplier_default: { zh: '读入比生成快多少倍还没有数据，按 10 到 50 倍算。', en: 'There is no figure yet for how much faster reading input is than writing output; 10 to 50 times is used.' },
  kv_cache_context: { zh: '显存按模型本身加上下文缓存，再留一成余量算。', en: 'Memory counts the model, its context cache and a 10% margin.' },
  multi_gpu_not_pooled: { zh: '几张卡之间没有互联，显存不能相加，按单卡算。', en: 'The cards are not linked, so their memory does not add up; one card is counted.' },
  vram_insufficient: { zh: '显存不够，装不下这个模型。', en: 'Not enough memory to hold this model.' },
  gpu_unknown: { zh: '没有认出这台机器的显卡，算不出速度和费用。', en: "This machine's graphics card is not recognised, so speed and cost cannot be worked out." },
  capacity_exceeded: { zh: '一台机器一个月跑不完这份用量，要多台。', en: 'One machine cannot get through this usage in a month; it would take several.' },
  capacity_maybe_exceeded: { zh: '按慢的估法一台机器一个月可能跑不完，费用按跑满一个月算。', en: 'At the slow estimate one machine may not get through this usage in a month; the cost assumes a full month.' },
  rent_min_periods: { zh: '按对方要求的最短租期算。', en: "The source's shortest rental is applied." },
  rent_min_commitment: { zh: '对方要求至少租几个月，这里只算一个月。', en: 'The source asks for several months at least; one month is shown.' },
  buy_msrp: { zh: '买价按首发建议零售价算。', en: 'The price is the launch suggested retail price.' },
  buy_listed_price: { zh: '买价按挂牌价算。', en: 'The price is the listed price.' },
  buy_excludes_whole_machine: { zh: '未含整机成本（主机、电源、散热）。', en: 'Excludes the rest of the machine (host, power supply, cooling).' },
  buy_extra_machine_added: { zh: '已加上你填的整机花费。', en: 'Includes what you entered for the rest of the machine.' },
  residual_value: { zh: '按每年折旧估算到时还值多少。', en: 'What it is still worth at the end is estimated with yearly depreciation.' },
  horizon_months: { zh: '买价按你选的月数摊开。', en: 'The price is spread over the months you chose.' },
  electricity_price: { zh: '电费按你填的电价或默认电价算。', en: 'Electricity uses the price you entered or the default price.' },
  electricity_gpu_only: { zh: '电费只算显卡的标称功耗。', en: "Electricity counts only the card's rated power." },
  hosting_zero: { zh: '没有算托管费（放在自己那里）。', en: 'No hosting fee (kept at your place).' },
  mine_electricity_only: { zh: '卡已经买了，只算电费。', en: 'The card is already bought; only electricity is counted.' },
  depreciation_from_purchase: { zh: '折旧按你记的购买价和购买日期算。', en: 'Depreciation uses the purchase price and date you recorded.' },
  estimate_wide: { zh: '估算，误差大。', en: 'Estimate with a wide margin.' },
};

export const MACHINE_COMPARE_NOTES_V1 = ['estimates_not_quotes', 'prices_at_source', 'no_payment_on_platform'] as const;
export type MachineCompareNoteV1 = (typeof MACHINE_COMPARE_NOTES_V1)[number];
export const MACHINE_COMPARE_NOTE_COPY_V1: Record<MachineCompareNoteV1, { zh: string; en: string }> = {
  estimates_not_quotes: { zh: '这些都是按你这份用量的估算，不是报价。', en: 'These are estimates for your usage, not quotes.' },
  prices_at_source: { zh: '价格和条款以对方页面为准。', en: "Prices and terms are the source's own." },
  no_payment_on_platform: { zh: 'Agentrix 不经手付款，也不收对方的钱。', en: 'Agentrix does not handle the payment and takes no money from the source.' },
};

// ── compare (4.3) ─────────────────────────────────────────────────────────────────────────────

export interface MachineCompareConfigV1 {
  /** Hours in a month. */
  hoursPerMonth: number;
  /** Share of the rented or owned hours that are real work. */
  utilization: number;
  /** Estimate: how many times faster several requests together are than one alone. */
  batchFactor: number;
  /** Estimate when the GPU catalog has no `prefillMultiplier`. */
  prefillMultiplierDefault: MachineUsdRangeV1;
  /** Memory margin for activations and the runtime. */
  vramOverhead: number;
  /** Bytes per element of the context cache (FP16). */
  kvCacheBytes: number;
  /** Value left after one year. */
  residualPerYear: number;
  horizonMonths: number;
  /**
   * Default electricity price, USD per kWh. A placeholder until the SP Group public tariff is entered with its date
   * (design 4.1); the workload's own price replaces it.
   */
  electricityUsdPerKwh: number;
  contextTokensDefault: number;
  /** A range wider than this ratio is marked `estimate_wide`. */
  wideRangeRatio: number;
  /** Estimate: several linked cards running one copy get their summed bandwidth times this (0–1); one card is not reduced. */
  interconnectEfficiency: number;
}
export const MACHINE_COMPARE_DEFAULTS_V1: Readonly<MachineCompareConfigV1> = Object.freeze({
  hoursPerMonth: 730,
  utilization: 0.6,
  batchFactor: 8,
  prefillMultiplierDefault: Object.freeze({ low: 10, high: 50 }),
  vramOverhead: 1.1,
  kvCacheBytes: 2,
  residualPerYear: 0.7,
  horizonMonths: 24,
  electricityUsdPerKwh: 0.25,
  contextTokensDefault: 4096,
  wideRangeRatio: 2,
  interconnectEfficiency: 0.7,
});

/** Memory (GB = 10^9 bytes) one copy of the model needs: (weights + context cache) × margin. */
export function machineVramNeededGbV1(model: MachineOpenModelCatalogEntryV1, quantBits: MachineQuantBitsV1, contextTokens: number, config: MachineCompareConfigV1 = MACHINE_COMPARE_DEFAULTS_V1): number {
  const weights = model.paramsB * 1e9 * (quantBits / 8);
  const cache = 2 * model.layers * model.kvHeads * model.headDim * contextTokens * config.kvCacheBytes;
  return ((weights + cache) * config.vramOverhead) / 1e9;
}

export interface MachineThroughputEstimateV1 {
  /** Million tokens an hour, the whole machine. */
  outputMTokPerHour: MachineUsdRangeV1;
  inputMTokPerHour: MachineUsdRangeV1;
  singleStreamTokPerSec: number | null;
  kind: MachineCompareConfidenceV1;
  /** The prefill multiplier the estimate used; `null` when it came from the throughput catalog. */
  prefillMultiplier: MachineUsdRangeV1 | null;
  prefillDefaulted: boolean;
}

/**
 * Throughput of a machine running a model: the throughput catalog when it has the exact (model, GPU, cards, precision),
 * otherwise an estimate. Decoding one request reads every active weight once per token, so its speed is memory bandwidth ÷
 * active weight bytes (the low value); the high value multiplies by the batch factor. Prefill is compute bound: decoding
 * speed × the GPU's `prefillMultiplier`, or 10× to 50× without one. Linked cards add their bandwidth for one copy, times
 * `interconnectEfficiency`; unlinked cards each run their own copy. `null` when the GPU is not in the catalog and nothing was measured.
 */
export function machineThroughputV1(
  model: MachineOpenModelCatalogEntryV1,
  gpuModel: string | null,
  gpuCount: number,
  pooled: boolean,
  quantBits: MachineQuantBitsV1,
  catalogs: MachineCatalogsV1 = MACHINE_CATALOGS_V1,
  config: MachineCompareConfigV1 = MACHINE_COMPARE_DEFAULTS_V1,
): MachineThroughputEstimateV1 | null {
  const perHour = (tokPerSec: number) => (tokPerSec * 3600) / 1e6;
  const entry = gpuModel === null ? undefined : catalogs.throughput.find((item) => item.modelId === model.id && item.gpuModel === gpuModel && item.gpuCount === gpuCount && item.quantBits === quantBits);
  if (entry) {
    return {
      outputMTokPerHour: { low: perHour(entry.outputTokPerSec.low), high: perHour(entry.outputTokPerSec.high) },
      inputMTokPerHour: { low: perHour(entry.inputTokPerSec.low), high: perHour(entry.inputTokPerSec.high) },
      singleStreamTokPerSec: entry.singleStreamOutputTokPerSec,
      kind: entry.kind,
      prefillMultiplier: null,
      prefillDefaulted: false,
    };
  }
  const gpu = gpuModel === null ? undefined : catalogs.gpus.find((item) => item.id === gpuModel);
  if (!gpu) return null;
  const activeBytes = (model.activeParamsB ?? model.paramsB) * 1e9 * (quantBits / 8);
  const linked = pooled && gpuCount > 1 ? gpuCount * config.interconnectEfficiency : 1;
  const single = (gpu.memoryBandwidthGBps * 1e9 * linked) / activeBytes;
  const copies = pooled ? 1 : gpuCount;
  const multiplier = gpu.prefillMultiplier ?? config.prefillMultiplierDefault;
  return {
    outputMTokPerHour: { low: perHour(single * copies), high: perHour(single * config.batchFactor * copies) },
    inputMTokPerHour: { low: perHour(single * multiplier.low * copies), high: perHour(single * multiplier.high * copies) },
    singleStreamTokPerSec: single,
    kind: 'estimated',
    prefillMultiplier: { low: multiplier.low, high: multiplier.high },
    prefillDefaulted: gpu.prefillMultiplier === null,
  };
}

export interface MachineCompareOptionsV1 {
  /** Default all four. */
  lanes?: readonly MachineCompareLaneV1[];
  /** Only offers in this country (ISO alpha-2); buy and mine rows are not filtered. */
  country?: string;
  /** Offers whose `staleAt` is not after this are left out. Default now. */
  now?: Date;
  /** Default `MACHINE_MARKET_LIMITS_V1.compareRowsMax`. */
  maxRows?: number;
  /** "Buy a new card" rows from the GPU catalog's suggested retail prices. Default true. */
  buyNewFromCatalog?: boolean;
  config?: Partial<MachineCompareConfigV1>;
}

export type MachineCompareOutcomeV1 =
  | { ok: true; value: MachineCompareResultV1 }
  | { ok: false; code: 'invalid_input'; field: string }
  | { ok: false; code: 'model_unknown'; suggestions: string[] };

interface SelfHostedV1 {
  fits: MachineCompareFitsV1;
  vramNeededGb: number;
  vramAvailableGb: number | null;
  /** Hours of work a month (low, high); `null` when there is no price. */
  hours: MachineUsdRangeV1 | null;
  speed: MachineCompareSpeedV1;
  confidence: MachineCompareConfidenceV1;
  assumptions: MachineCompareAssumptionV1[];
  gpu: MachineGpuCatalogEntryV1 | null;
  gpuCount: number;
}

interface CompareContextV1 {
  workload: MachineWorkloadV1;
  model: MachineOpenModelCatalogEntryV1;
  quantBits: MachineQuantBitsV1;
  contextTokens: number;
  catalogs: MachineCatalogsV1;
  config: MachineCompareConfigV1;
  totalMTok: number;
  horizonMonths: number;
  electricityUsdPerKwh: number;
  now: Date;
}

function evaluateSelfHosted(ctx: CompareContextV1, spec: MachineSpecV1): SelfHostedV1 {
  const gpu = spec.gpuModel === null ? null : ctx.catalogs.gpus.find((item) => item.id === spec.gpuModel) ?? null;
  const gpuCount = spec.gpuCount ?? 1;
  // A listing may state more memory than the catalog (a modified card), but at most twice the catalog figure.
  const vramPerGpu = spec.vramGbPerGpu === null ? (gpu ? gpu.vramGb : null) : gpu ? Math.min(spec.vramGbPerGpu, 2 * gpu.vramGb) : spec.vramGbPerGpu;
  const pooled = gpuCount > 1 && (spec.multiGpuPooled ?? (gpu ? gpu.multiGpuPooled : false));
  const vramAvailableGb = vramPerGpu === null ? null : pooled ? vramPerGpu * gpuCount : vramPerGpu;
  const needed = machineVramNeededGbV1(ctx.model, ctx.quantBits, ctx.contextTokens, ctx.config);
  const vramNeededGb = Math.ceil(needed * 10) / 10;
  const assumptions: MachineCompareAssumptionV1[] = ['kv_cache_context'];
  if (gpuCount > 1 && !pooled) assumptions.push('multi_gpu_not_pooled');
  const base = { vramNeededGb, vramAvailableGb, gpu, gpuCount };
  const unpriced = (fits: MachineCompareFitsV1, key: MachineCompareAssumptionV1): SelfHostedV1 => ({ ...base, fits, hours: null, speed: 'unknown', confidence: 'estimated', assumptions: [...assumptions, key] });
  const measured = spec.gpuModel !== null && ctx.catalogs.throughput.some((item) => item.kind === 'measured' && item.modelId === ctx.model.id && item.gpuModel === spec.gpuModel && item.gpuCount === gpuCount && item.quantBits === ctx.quantBits);
  // A measured record means the model ran there; otherwise the memory decides first.
  if (!measured) {
    if (vramAvailableGb === null) return unpriced('unknown', 'gpu_unknown');
    if (needed > vramAvailableGb) return unpriced('no', 'vram_insufficient');
  }
  const throughput = machineThroughputV1(ctx.model, spec.gpuModel, gpuCount, pooled, ctx.quantBits, ctx.catalogs, ctx.config);
  if (!throughput) return unpriced('unknown', 'gpu_unknown');
  assumptions.push(throughput.kind === 'measured' ? 'throughput_measured' : throughput.kind === 'published' ? 'throughput_published' : 'throughput_estimated');
  if (throughput.kind === 'estimated') assumptions.push('batch_factor');
  if (throughput.prefillDefaulted) assumptions.push('prefill_multiplier_default');
  assumptions.push('utilization');
  const { monthlyInputMTok: input, monthlyOutputMTok: output } = ctx.workload;
  const work = (inRate: number, outRate: number) => ((input > 0 ? input / inRate : 0) + (output > 0 ? output / outRate : 0)) / ctx.config.utilization;
  const low = work(throughput.inputMTokPerHour.high, throughput.outputMTokPerHour.high);
  const high = work(throughput.inputMTokPerHour.low, throughput.outputMTokPerHour.low);
  const speed: MachineCompareSpeedV1 =
    ctx.workload.minOutputTokPerSec === undefined || throughput.singleStreamTokPerSec === null ? 'unknown' : throughput.singleStreamTokPerSec >= ctx.workload.minOutputTokPerSec ? 'meets' : 'below';
  const capacity = ctx.config.hoursPerMonth;
  if (low > capacity) return { ...base, fits: 'no', hours: null, speed, confidence: throughput.kind, assumptions: [...assumptions, 'capacity_exceeded'] };
  if (high > capacity) return { ...base, fits: 'unknown', hours: { low, high: capacity }, speed, confidence: throughput.kind, assumptions: [...assumptions, 'capacity_maybe_exceeded'] };
  return { ...base, fits: 'yes', hours: { low, high }, speed, confidence: throughput.kind, assumptions };
}

function centsRange(low: number, high: number): MachineUsdRangeV1 {
  const a = Math.max(0, Math.floor(low));
  return { low: a, high: Math.max(a, Math.ceil(high)) };
}
function perMTok(monthly: MachineUsdRangeV1, totalMTok: number): MachineUsdRangeV1 {
  // 1 cent = 10,000 micro-USD.
  const a = Math.floor((monthly.low * 10_000) / totalMTok);
  return { low: a, high: Math.max(a, Math.ceil((monthly.high * 10_000) / totalMTok)) };
}
function electricityCents(gpu: MachineGpuCatalogEntryV1, gpuCount: number, hours: number, usdPerKwh: number): number {
  return ((gpu.tdpW * gpuCount) / 1000) * hours * usdPerKwh * 100;
}
/** Cents a month a card loses over `horizonMonths`, starting from `valueCents`. */
function depreciationCents(valueCents: number, horizonMonths: number, residualPerYear: number): number {
  return (valueCents * (1 - Math.pow(residualPerYear, horizonMonths / 12))) / horizonMonths;
}
function isWide(range: MachineUsdRangeV1, ratio: number): boolean {
  return range.low === 0 ? range.high > 0 : range.high > ratio * range.low;
}

function selfHostedRow(
  ctx: CompareContextV1,
  lane: 'rent' | 'buy' | 'mine',
  head: { offerRef: string | null; title: string; regionCountry: string | null; openPath: string | null },
  evaluation: SelfHostedV1,
  cost: ((hours: number) => number) | null,
  extra: MachineCompareAssumptionV1[],
  withDepreciation: ((hours: number) => number) | null = null,
): MachineCompareRowV1 {
  const priced = evaluation.fits !== 'no' && evaluation.hours !== null && cost !== null;
  const monthly = priced ? centsRange(cost!(evaluation.hours!.low), cost!(evaluation.hours!.high)) : null;
  const assumptions = [...evaluation.assumptions, ...(priced ? extra : [])];
  if (monthly && isWide(monthly, ctx.config.wideRangeRatio)) assumptions.push('estimate_wide');
  return {
    offerRef: head.offerRef,
    lane,
    title: head.title,
    monthlyUsdCents: monthly,
    usdMicrosPerMTok: monthly ? perMTok(monthly, ctx.totalMTok) : null,
    monthlyWithDepreciationUsdCents: priced && withDepreciation ? centsRange(withDepreciation(evaluation.hours!.low), withDepreciation(evaluation.hours!.high)) : null,
    fits: evaluation.fits,
    vramNeededGb: evaluation.vramNeededGb,
    vramAvailableGb: evaluation.vramAvailableGb,
    speed: evaluation.speed,
    privacy: lane === 'rent' ? 'third_party' : 'own_machine',
    regionCountry: head.regionCountry,
    confidence: evaluation.confidence,
    assumptions: Array.from(new Set(assumptions)).slice(0, MACHINE_MARKET_LIMITS_V1.assumptionsMax),
    openPath: head.openPath,
  };
}

function perTokenRow(ctx: CompareContextV1, offer: MachineOfferV1): MachineCompareRowV1 {
  const micros = ctx.workload.monthlyInputMTok * (offer.price.inputUsdMicrosPerMTok as number) + ctx.workload.monthlyOutputMTok * (offer.price.outputUsdMicrosPerMTok as number);
  const cents = Math.round(micros / 10_000);
  const perM = Math.round(micros / ctx.totalMTok);
  return {
    offerRef: offer.offerRef,
    lane: 'per_token',
    title: offer.title,
    monthlyUsdCents: { low: cents, high: cents },
    usdMicrosPerMTok: { low: perM, high: perM },
    monthlyWithDepreciationUsdCents: null,
    fits: 'yes',
    vramNeededGb: null,
    vramAvailableGb: null,
    speed: 'unknown',
    privacy: 'third_party',
    regionCountry: offer.spec.regionCountry,
    confidence: 'published',
    assumptions: ['per_token_published_price'],
    openPath: offer.openPath,
  };
}

function rentRow(ctx: CompareContextV1, offer: MachineOfferV1): MachineCompareRowV1 {
  const evaluation = evaluateSelfHosted(ctx, offer.spec);
  const price = offer.price.rentUsdCents as number;
  const period = offer.price.rentPeriod as MachineRentPeriodV1;
  const minPeriods = offer.price.minRentPeriods ?? 1;
  const extra: MachineCompareAssumptionV1[] = [];
  if (minPeriods > 1) extra.push(period === 'month' ? 'rent_min_commitment' : 'rent_min_periods');
  const cost = (hours: number) => {
    if (period === 'hour') return Math.max(hours, minPeriods) * price;
    if (period === 'day') return Math.max(Math.ceil(hours / MACHINE_RENT_PERIOD_HOURS_V1.day), minPeriods) * price;
    return price;
  };
  return selfHostedRow(ctx, 'rent', { offerRef: offer.offerRef, title: offer.title, regionCountry: offer.spec.regionCountry, openPath: offer.openPath }, evaluation, cost, extra);
}

function buyRow(ctx: CompareContextV1, head: { offerRef: string | null; title: string; regionCountry: string | null; openPath: string | null }, spec: MachineSpecV1, priceCents: number, fromCatalog: boolean): MachineCompareRowV1 {
  const evaluation = evaluateSelfHosted(ctx, spec);
  const extraUsd = ctx.workload.extraMachineUsd ?? 0;
  const value = priceCents + extraUsd * 100;
  const gpu = evaluation.gpu;
  const cost = gpu
    ? (hours: number) => depreciationCents(value, ctx.horizonMonths, ctx.config.residualPerYear) + electricityCents(gpu, evaluation.gpuCount, hours, ctx.electricityUsdPerKwh)
    : null;
  const extra: MachineCompareAssumptionV1[] = [fromCatalog ? 'buy_msrp' : 'buy_listed_price', 'buy_excludes_whole_machine'];
  if (extraUsd > 0) extra.push('buy_extra_machine_added');
  extra.push('residual_value', 'horizon_months', 'electricity_price', 'electricity_gpu_only', 'hosting_zero');
  const row = selfHostedRow(ctx, 'buy', head, evaluation, cost, extra);
  // "Excludes the rest of the machine" is always on a buy row, priced or not.
  if (!row.assumptions.includes('buy_excludes_whole_machine')) {
    const always: MachineCompareAssumptionV1[] = ['buy_excludes_whole_machine', ...row.assumptions];
    row.assumptions = always.slice(0, MACHINE_MARKET_LIMITS_V1.assumptionsMax);
  }
  return row;
}

function mineRow(ctx: CompareContextV1, mine: MachineMineInputV1): MachineCompareRowV1 {
  const evaluation = evaluateSelfHosted(ctx, mine.spec);
  const gpu = evaluation.gpu;
  const cost = gpu ? (hours: number) => electricityCents(gpu, evaluation.gpuCount, hours, ctx.electricityUsdPerKwh) : null;
  const extra: MachineCompareAssumptionV1[] = ['mine_electricity_only', 'electricity_price', 'electricity_gpu_only'];
  let withDepreciation: ((hours: number) => number) | null = null;
  if (cost && mine.purchaseUsdCents !== null) {
    const purchasedAt = mine.purchasedOn ? Date.parse(`${mine.purchasedOn}T00:00:00Z`) : ctx.now.getTime();
    const ageYears = Math.max(0, (ctx.now.getTime() - purchasedAt) / (365.25 * 86_400_000));
    const valueNow = mine.purchaseUsdCents * Math.pow(ctx.config.residualPerYear, ageYears);
    const monthlyLoss = depreciationCents(valueNow, ctx.horizonMonths, ctx.config.residualPerYear);
    withDepreciation = (hours: number) => cost(hours) + monthlyLoss;
    extra.push('depreciation_from_purchase', 'residual_value', 'horizon_months');
  }
  return selfHostedRow(ctx, 'mine', { offerRef: null, title: mine.title, regionCountry: mine.spec.regionCountry, openPath: null }, evaluation, cost, extra, withDepreciation);
}

const FITS_ORDER: Record<MachineCompareFitsV1, number> = { yes: 0, unknown: 1, no: 2 };
/** Priced rows by the high monthly value; then rows without a price; rows that do not fit last. */
function compareRowOrder(a: MachineCompareRowV1, b: MachineCompareRowV1): number {
  const group = (row: MachineCompareRowV1) => (row.fits === 'no' ? 2 : row.monthlyUsdCents === null ? 1 : 0);
  return (
    group(a) - group(b) ||
    (a.monthlyUsdCents && b.monthlyUsdCents ? a.monthlyUsdCents.high - b.monthlyUsdCents.high || a.monthlyUsdCents.low - b.monthlyUsdCents.low : 0) ||
    FITS_ORDER[a.fits] - FITS_ORDER[b.fits] ||
    (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) ||
    ((a.offerRef ?? '') < (b.offerRef ?? '') ? -1 : (a.offerRef ?? '') > (b.offerRef ?? '') ? 1 : 0)
  );
}

/**
 * Prices one month of `workload` every way there is: pay per token (the offers of that model), rent (rent offers), buy
 * (sale offers and, by default, a new card at the catalog's suggested retail price) and the owner's own machines (`mine`).
 * Each self-hosted row first checks the memory, then whether one machine gets through the month; a row that does not fit
 * has no price. Offers and owner machines that do not decode, are stale, were fetched in the future, repeat an earlier
 * `offerRef` or are outside `country` are left out, and so is any row past the row decoder's limits. The same input gives
 * the same numbers on every surface.
 */
export function machineCompareV1(
  workload: unknown,
  offers: readonly unknown[],
  mine: readonly MachineMineInputV1[],
  catalogs: MachineCatalogsV1 = MACHINE_CATALOGS_V1,
  options: MachineCompareOptionsV1 = {},
): MachineCompareOutcomeV1 {
  const decoded = decodeMachineWorkloadV1(workload);
  if (decoded.ok === false) return { ok: false, code: 'invalid_input', field: decoded.field };
  const request = decoded.value;
  const modelId = machineOpenModelIdOfV1(request.modelId, catalogs);
  const model = modelId === null ? undefined : catalogs.models.find((item) => item.id === modelId);
  if (!model) return { ok: false, code: 'model_unknown', suggestions: machineModelSuggestionsV1(request.modelId, catalogs) };
  if (options.country !== undefined && !MACHINE_COUNTRY_PATTERN_V1.test(options.country)) return { ok: false, code: 'invalid_input', field: 'country' };
  const config: MachineCompareConfigV1 = { ...MACHINE_COMPARE_DEFAULTS_V1, ...(options.config ?? {}) };
  const now = options.now ?? new Date();
  const ctx: CompareContextV1 = {
    workload: request,
    model,
    quantBits: request.quantBits ?? model.releaseBits,
    contextTokens: Math.min(request.contextTokens ?? config.contextTokensDefault, model.contextTokens),
    catalogs,
    config,
    totalMTok: request.monthlyInputMTok + request.monthlyOutputMTok,
    horizonMonths: request.horizonMonths ?? config.horizonMonths,
    electricityUsdPerKwh: request.electricityUsdPerKwh ?? config.electricityUsdPerKwh,
    now,
  };
  const lanes = new Set<MachineCompareLaneV1>(options.lanes ?? MACHINE_COMPARE_LANES_V1);
  const rows: MachineCompareRowV1[] = [];
  // A row whose numbers go past the row decoder's limits (tiny usage at a huge price) is left out, so the answer always
  // decodes on every client.
  const push = (row: MachineCompareRowV1) => {
    if (decodeMachineCompareRowV1(row).ok) rows.push(row);
  };
  const seen = new Set<string>();
  for (const raw of offers) {
    const offer = decodeMachineOfferV1(raw);
    if (offer.ok === false) continue;
    const item = offer.value;
    if (seen.has(item.offerRef)) continue;
    seen.add(item.offerRef);
    if (Date.parse(item.staleAt) <= now.getTime()) continue;
    if (Date.parse(item.fetchedAt) > now.getTime() + MACHINE_MARKET_LIMITS_V1.offerFetchedAtSkewMs) continue;
    if (options.country !== undefined && item.spec.regionCountry !== options.country) continue;
    if (item.mode === 'per_token') {
      if (lanes.has('per_token') && item.modelId !== null && machineOpenModelIdOfV1(item.modelId, catalogs) === model.id) push(perTokenRow(ctx, item));
    } else if (item.mode === 'rent') {
      if (lanes.has('rent')) push(rentRow(ctx, item));
    } else if (lanes.has('buy')) {
      push(buyRow(ctx, { offerRef: item.offerRef, title: item.title, regionCountry: item.spec.regionCountry, openPath: item.openPath }, item.spec, item.price.saleUsdCents as number, false));
    }
  }
  if (lanes.has('buy') && options.buyNewFromCatalog !== false) {
    for (const gpu of catalogs.gpus) {
      if (!gpu.msrp) continue;
      const spec: MachineSpecV1 = { gpuModel: gpu.id, gpuCount: 1, multiGpuPooled: null, vramGbPerGpu: null, regionCountry: null, regionLabel: null, onlineWindows: null };
      push(buyRow(ctx, { offerRef: null, title: gpu.displayName.slice(0, MACHINE_MARKET_LIMITS_V1.titleMax), regionCountry: null, openPath: null }, spec, gpu.msrp.usd * 100, true));
    }
  }
  if (lanes.has('mine')) {
    for (const item of mine) if (isMachineMineInputV1(item)) push(mineRow(ctx, item));
  }
  rows.sort(compareRowOrder);
  const maxRows = Math.max(0, Math.min(options.maxRows ?? MACHINE_MARKET_LIMITS_V1.compareRowsMax, MACHINE_MARKET_LIMITS_V1.compareRowsMax));
  return { ok: true, value: { schemaVersion: 1, modelId: model.id, rows: rows.slice(0, maxRows), notes: [...MACHINE_COMPARE_NOTES_V1] } };
}

// ── decoding (server inputs and client answers) ─────────────────────────────────────────────

export type MachineMarketDecodeResultV1<T> = { ok: true; value: T } | { ok: false; field: string };
type Check = (value: unknown) => boolean;
const S = deviceAssetsShapeV1;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const L = MACHINE_MARKET_LIMITS_V1;

/** One trimmed line of 1..max characters, no control characters. */
const line = (max: number): Check => (v) => typeof v === 'string' && v.length >= 1 && v.length <= max && !CONTROL.test(v) && v.trim() === v;
const isoTime: Check = (v) => typeof v === 'string' && ISO_TIME.test(v) && !Number.isNaN(Date.parse(v));
const finite = (min: number, max: number): Check => (v) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const range = (check: Check): Check => (v) => S.object({ low: check, high: check })(v) && (v as MachineUsdRangeV1).low <= (v as MachineUsdRangeV1).high;
const uniqueOf = (list: readonly string[], max: number, min = 0): Check => (v) =>
  Array.isArray(v) && v.length >= min && v.length <= max && new Set(v).size === v.length && v.every((item) => typeof item === 'string' && list.indexOf(item) >= 0);
const windowCheck: Check = (v) => {
  if (typeof v !== 'string') return false;
  const match = WINDOW_PATTERN.exec(v);
  if (!match) return false;
  const days = match[1] ? match[1].split(',').map(Number) : [];
  return days.every((day, index) => index === 0 || day > days[index - 1]);
};
const SPEC_KEYS: Record<string, Check> = {
  gpuModel: S.nullable(S.pattern(MACHINE_GPU_ID_PATTERN_V1)),
  gpuCount: S.nullable(S.int(L.gpuCountMin, L.gpuCountMax)),
  multiGpuPooled: S.nullable(S.bool),
  vramGbPerGpu: S.nullable(S.int(L.vramGbMin, L.vramGbMax)),
  regionCountry: S.nullable(S.pattern(MACHINE_COUNTRY_PATTERN_V1)),
  regionLabel: S.nullable(line(L.regionLabelMax)),
  onlineWindows: S.nullable(S.arrayOf(windowCheck, L.onlineWindowsMax)),
};
const SPEC: Check = S.object(SPEC_KEYS);
/** Exactly the price keys of each mode. */
const PRICE_KEYS: Record<MachineOfferModeV1, { required: Record<string, Check>; optional: Record<string, Check> }> = {
  per_token: { required: { inputUsdMicrosPerMTok: S.int(0, L.perMTokMicrosMax), outputUsdMicrosPerMTok: S.int(0, L.perMTokMicrosMax) }, optional: {} },
  rent: { required: { rentUsdCents: S.int(1, L.rentUsdCentsMax), rentPeriod: S.oneOf(MACHINE_RENT_PERIODS_V1) }, optional: { minRentPeriods: S.int(1, L.minRentPeriodsMax) } },
  sale: { required: { saleUsdCents: S.int(1, L.saleUsdCentsMax) }, optional: { saleCondition: S.oneOf(MACHINE_SALE_CONDITIONS_V1) } },
};
const OFFER_KEYS: Record<string, Check> = {
  offerRef: S.pattern(MACHINE_OFFER_REF_PATTERN_V1),
  origin: S.oneOf(MACHINE_OFFER_ORIGINS_V1),
  sourceKey: S.oneOf(MACHINE_SOURCE_KEYS_V1),
  sourceName: line(L.sourceNameMax),
  mode: S.oneOf(MACHINE_OFFER_MODES_V1),
  modelId: S.nullable(S.pattern(MACHINE_MODEL_ID_PATTERN_V1)),
  modelVendor: S.oneOf(MACHINE_MODEL_VENDORS_V1),
  title: line(L.titleMax),
  spec: SPEC,
  price: S.isRecord,
  availability: S.oneOf(MACHINE_OFFER_AVAILABILITY_V1),
  assurance: S.oneOf(MACHINE_OFFER_ASSURANCE_V1),
  fetchedAt: isoTime,
  staleAt: isoTime,
  openPath: (v) => typeof v === 'string' && v.length <= 80,
};

function copySpec(spec: MachineSpecV1): MachineSpecV1 {
  return {
    gpuModel: spec.gpuModel,
    gpuCount: spec.gpuCount,
    multiGpuPooled: spec.multiGpuPooled,
    vramGbPerGpu: spec.vramGbPerGpu,
    regionCountry: spec.regionCountry,
    regionLabel: spec.regionLabel,
    onlineWindows: spec.onlineWindows === null ? null : [...spec.onlineWindows],
  };
}

/**
 * One listing. Refused: an unknown or missing key anywhere, a value out of range, price keys that are not exactly the
 * mode's, a source written under another origin, a business listing that is not `domain_verified` (or another listing
 * that is not `published`), `device_signed` (never public), per_token without a model, a vendor without a model,
 * `staleAt` not after `fetchedAt` or more than 7 days after it, and an `openPath` that is not our own redirect for this `offerRef`.
 */
export function decodeMachineOfferV1(body: unknown): MachineMarketDecodeResultV1<MachineOfferV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, OFFER_KEYS);
  if (field !== null) return { ok: false, field };
  const offer = value as unknown as MachineOfferV1;
  if (MACHINE_SOURCE_ORIGIN_V1[offer.sourceKey] !== offer.origin) return { ok: false, field: 'sourceKey' };
  if (offer.assurance !== (offer.origin === 'business' ? 'domain_verified' : 'published')) return { ok: false, field: 'assurance' };
  const priceKeys = PRICE_KEYS[offer.mode];
  const priceField = S.exactKeysFailure(offer.price as Record<string, unknown>, priceKeys.required, priceKeys.optional);
  if (priceField !== null) return { ok: false, field: `price.${priceField}` };
  if (offer.mode === 'per_token' && offer.modelId === null) return { ok: false, field: 'modelId' };
  if (offer.modelId === null && offer.modelVendor !== 'other') return { ok: false, field: 'modelVendor' };
  const liveMs = Date.parse(offer.staleAt) - Date.parse(offer.fetchedAt);
  if (liveMs <= 0 || liveMs > L.offerWindowMsMax) return { ok: false, field: 'staleAt' };
  if (offer.openPath !== machineMarketOpenPathV1(offer.offerRef)) return { ok: false, field: 'openPath' };
  const price: MachinePriceV1 = {};
  for (const key of [...Object.keys(priceKeys.required), ...Object.keys(priceKeys.optional)] as (keyof MachinePriceV1)[]) {
    if (offer.price[key] !== undefined) (price as Record<string, unknown>)[key] = offer.price[key];
  }
  return {
    ok: true,
    value: {
      offerRef: offer.offerRef,
      origin: offer.origin,
      sourceKey: offer.sourceKey,
      sourceName: offer.sourceName,
      mode: offer.mode,
      modelId: offer.modelId,
      modelVendor: offer.modelVendor,
      title: offer.title,
      spec: copySpec(offer.spec),
      price,
      availability: offer.availability,
      assurance: offer.assurance,
      fetchedAt: offer.fetchedAt,
      staleAt: offer.staleAt,
      openPath: offer.openPath,
    },
  };
}

/** `GET /machine-market/offers`: one item that does not decode makes the page unreadable. */
export function decodeMachineOfferListV1(body: unknown): MachineMarketDecodeResultV1<MachineOfferListV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, {
    schemaVersion: S.literal(1),
    items: (v) => Array.isArray(v) && v.length <= L.offersPageMax,
    nextCursor: S.nullable(S.pattern(CURSOR_PATTERN)),
  });
  if (field !== null) return { ok: false, field };
  const items: MachineOfferV1[] = [];
  for (const [index, raw] of (value.items as unknown[]).entries()) {
    const decoded = decodeMachineOfferV1(raw);
    if (decoded.ok === false) return { ok: false, field: `items[${index}].${decoded.field}` };
    items.push(decoded.value);
  }
  return { ok: true, value: { schemaVersion: 1, items, nextCursor: value.nextCursor as string | null } };
}

const WORKLOAD_REQUIRED: Record<string, Check> = {
  modelId: line(L.modelIdMax),
  monthlyInputMTok: finite(0, L.monthlyMTokMax),
  monthlyOutputMTok: finite(0, L.monthlyMTokMax),
};
const WORKLOAD_OPTIONAL: Record<string, Check> = {
  minOutputTokPerSec: (v) => finite(0, L.minOutputTokPerSecMax)(v) && (v as number) > 0,
  horizonMonths: S.int(L.horizonMonthsMin, L.horizonMonthsMax),
  electricityUsdPerKwh: finite(0, L.electricityUsdPerKwhMax),
  quantBits: (v) => (MACHINE_QUANT_BITS_V1 as readonly unknown[]).includes(v),
  contextTokens: S.int(L.contextTokensMin, L.contextTokensMax),
  extraMachineUsd: S.int(0, L.extraMachineUsdMax),
};
const WORKLOAD_OPTIONAL_KEYS = Object.keys(WORKLOAD_OPTIONAL) as (keyof MachineWorkloadV1)[];

function decodeWorkloadWith(body: unknown, extra: Record<string, Check>): MachineMarketDecodeResultV1<{ workload: MachineWorkloadV1; raw: Record<string, unknown> }> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, WORKLOAD_REQUIRED, { ...WORKLOAD_OPTIONAL, ...extra });
  if (field !== null) return { ok: false, field };
  const input = body.monthlyInputMTok as number;
  const output = body.monthlyOutputMTok as number;
  if (input + output < L.monthlyMTokTotalMin) return { ok: false, field: 'monthlyMTok' };
  const workload: MachineWorkloadV1 = { modelId: body.modelId as string, monthlyInputMTok: input, monthlyOutputMTok: output };
  for (const key of WORKLOAD_OPTIONAL_KEYS) if (body[key] !== undefined) (workload as unknown as Record<string, unknown>)[key] = body[key];
  return { ok: true, value: { workload, raw: body } };
}

/** A usage: exactly the listed keys, finite numbers in range, input plus output at least 0.001 million tokens. */
export function decodeMachineWorkloadV1(body: unknown): MachineMarketDecodeResultV1<MachineWorkloadV1> {
  const decoded = decodeWorkloadWith(body, {});
  return decoded.ok === false ? decoded : { ok: true, value: decoded.value.workload };
}

export interface MachineCompareRequestDecodedV1 {
  workload: MachineWorkloadV1;
  lanes: MachineCompareLaneV1[] | null;
  country: string | null;
}
/** `POST /machine-market/compare` body: a usage plus optional `lanes` (1–4, no repeats) and `country`. */
export function decodeMachineCompareRequestV1(body: unknown): MachineMarketDecodeResultV1<MachineCompareRequestDecodedV1> {
  const decoded = decodeWorkloadWith(body, { lanes: uniqueOf(MACHINE_COMPARE_LANES_V1, MACHINE_COMPARE_LANES_V1.length, 1), country: S.pattern(MACHINE_COUNTRY_PATTERN_V1) });
  if (decoded.ok === false) return decoded;
  const { workload, raw } = decoded.value;
  return {
    ok: true,
    value: { workload, lanes: raw.lanes === undefined ? null : [...(raw.lanes as MachineCompareLaneV1[])], country: raw.country === undefined ? null : (raw.country as string) },
  };
}

const CENTS_RANGE = range(S.int(0, L.centsMax));
const ROW_KEYS: Record<string, Check> = {
  offerRef: S.nullable(S.pattern(MACHINE_OFFER_REF_PATTERN_V1)),
  lane: S.oneOf(MACHINE_COMPARE_LANES_V1),
  title: line(L.titleMax),
  monthlyUsdCents: S.nullable(CENTS_RANGE),
  usdMicrosPerMTok: S.nullable(range(S.int(0, L.microsPerMTokMax))),
  monthlyWithDepreciationUsdCents: S.nullable(CENTS_RANGE),
  fits: S.oneOf(MACHINE_COMPARE_FITS_V1),
  vramNeededGb: S.nullable(finite(0, L.vramNeededGbMax)),
  vramAvailableGb: S.nullable(finite(0, L.gpuCountMax * L.vramGbMax)),
  speed: S.oneOf(MACHINE_COMPARE_SPEEDS_V1),
  privacy: S.oneOf(MACHINE_COMPARE_PRIVACY_V1),
  regionCountry: S.nullable(S.pattern(MACHINE_COUNTRY_PATTERN_V1)),
  confidence: S.oneOf(MACHINE_COMPARE_CONFIDENCE_V1),
  assumptions: uniqueOf(MACHINE_COMPARE_ASSUMPTIONS_V1, L.assumptionsMax),
  openPath: S.nullable((v) => typeof v === 'string' && v.length <= 80),
};

/**
 * One compare row, with its combinations: `fits: 'no'` has no price; a monthly price and a per-million price come
 * together; per_token rows have an offer and no memory figures; only `mine` has the depreciation figure; `mine` and the
 * new-card rows have no offer and no link; a link is always our redirect for the row's offer; privacy follows the lane.
 */
export function decodeMachineCompareRowV1(body: unknown): MachineMarketDecodeResultV1<MachineCompareRowV1> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, ROW_KEYS);
  if (field !== null) return { ok: false, field };
  const row = body as unknown as MachineCompareRowV1;
  if (row.fits === 'no' && (row.monthlyUsdCents !== null || row.usdMicrosPerMTok !== null || row.monthlyWithDepreciationUsdCents !== null)) return { ok: false, field: 'monthlyUsdCents' };
  if ((row.monthlyUsdCents === null) !== (row.usdMicrosPerMTok === null)) return { ok: false, field: 'usdMicrosPerMTok' };
  if (row.lane !== 'mine' && row.monthlyWithDepreciationUsdCents !== null) return { ok: false, field: 'monthlyWithDepreciationUsdCents' };
  if (row.monthlyWithDepreciationUsdCents !== null && row.monthlyUsdCents === null) return { ok: false, field: 'monthlyWithDepreciationUsdCents' };
  if (row.lane === 'per_token' && (row.vramNeededGb !== null || row.vramAvailableGb !== null)) return { ok: false, field: 'vramNeededGb' };
  if ((row.lane === 'per_token' || row.lane === 'rent') && row.offerRef === null) return { ok: false, field: 'offerRef' };
  if (row.lane === 'mine' && row.offerRef !== null) return { ok: false, field: 'offerRef' };
  if (row.openPath !== null && (row.offerRef === null || row.openPath !== machineMarketOpenPathV1(row.offerRef))) return { ok: false, field: 'openPath' };
  if (row.privacy !== (row.lane === 'per_token' || row.lane === 'rent' ? 'third_party' : 'own_machine')) return { ok: false, field: 'privacy' };
  const copy = (r: MachineUsdRangeV1 | null) => (r === null ? null : { low: r.low, high: r.high });
  return {
    ok: true,
    value: {
      offerRef: row.offerRef,
      lane: row.lane,
      title: row.title,
      monthlyUsdCents: copy(row.monthlyUsdCents),
      usdMicrosPerMTok: copy(row.usdMicrosPerMTok),
      monthlyWithDepreciationUsdCents: copy(row.monthlyWithDepreciationUsdCents),
      fits: row.fits,
      vramNeededGb: row.vramNeededGb,
      vramAvailableGb: row.vramAvailableGb,
      speed: row.speed,
      privacy: row.privacy,
      regionCountry: row.regionCountry,
      confidence: row.confidence,
      assumptions: [...row.assumptions],
      openPath: row.openPath,
    },
  };
}

function decodeRows(raw: unknown, max: number): MachineMarketDecodeResultV1<MachineCompareRowV1[]> {
  if (!Array.isArray(raw) || raw.length > max) return { ok: false, field: 'rows' };
  const rows: MachineCompareRowV1[] = [];
  for (const [index, item] of raw.entries()) {
    const decoded = decodeMachineCompareRowV1(item);
    if (decoded.ok === false) return { ok: false, field: `rows[${index}].${decoded.field}` };
    rows.push(decoded.value);
  }
  return { ok: true, value: rows };
}

/** `POST /machine-market/compare` answer. */
export function decodeMachineCompareResultV1(body: unknown): MachineMarketDecodeResultV1<MachineCompareResultV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, {
    schemaVersion: S.literal(1),
    modelId: S.pattern(MACHINE_MODEL_ID_PATTERN_V1),
    rows: Array.isArray,
    notes: uniqueOf(MACHINE_COMPARE_NOTES_V1, MACHINE_COMPARE_NOTES_V1.length),
  });
  if (field !== null) return { ok: false, field };
  const rows = decodeRows(value.rows, L.compareRowsMax);
  if (rows.ok === false) return rows;
  return { ok: true, value: { schemaVersion: 1, modelId: value.modelId as string, rows: rows.value, notes: [...(value.notes as MachineCompareNoteV1[])] } };
}

/** The chat card (`kind: 'machine_compare'`), at most `toolRowsMax` rows. */
export function decodeMachineCompareCardV1(body: unknown): MachineMarketDecodeResultV1<MachineCompareCardV1> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, {
    kind: S.literal(MACHINE_COMPARE_CARD_KIND_V1),
    schemaVersion: S.literal(1),
    modelId: S.pattern(MACHINE_MODEL_ID_PATTERN_V1),
    rows: Array.isArray,
    notes: uniqueOf(MACHINE_COMPARE_NOTES_V1, MACHINE_COMPARE_NOTES_V1.length),
  });
  if (field !== null) return { ok: false, field };
  const rows = decodeRows(body.rows, L.toolRowsMax);
  if (rows.ok === false) return rows;
  return { ok: true, value: { kind: MACHINE_COMPARE_CARD_KIND_V1, schemaVersion: 1, modelId: body.modelId as string, rows: rows.value, notes: [...(body.notes as MachineCompareNoteV1[])] } };
}

/** The shape of an owner machine handed to `machineCompareV1` (built by the server from the owner's own records). */
export function isMachineMineInputV1(value: unknown): value is MachineMineInputV1 {
  return S.object({
    title: line(L.titleMax),
    spec: SPEC,
    purchaseUsdCents: S.nullable(S.int(0, L.saleUsdCentsMax)),
    purchasedOn: S.nullable((v) => isIsoDateV1(v)),
  })(value);
}

// ── where "open" may lead (2.5, 8) ────────────────────────────────────────────────────────────

const IPV4_HOST = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const HOST_LABELS = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * Public suffixes and shared hosting domains where anyone can get a subdomain: never a verified host, so a link on
 * `evil.github.io` is not "on the verified domain". The supplier application refuses these too (acceptance 5b).
 */
export const MACHINE_PUBLIC_SUFFIX_DENY_V1: readonly string[] = [
  'github.io',
  'githubusercontent.com',
  'gitlab.io',
  'pages.dev',
  'workers.dev',
  'vercel.app',
  'netlify.app',
  'herokuapp.com',
  'firebaseapp.com',
  'web.app',
  'appspot.com',
  'azurewebsites.net',
  'cloudfront.net',
  'blogspot.com',
  'co.uk',
  'org.uk',
  'com.au',
  'com.cn',
  'com.hk',
  'com.sg',
  'co.jp',
];

/** Lower case without a trailing dot, or `null` when it is not a plain DNS host name (IPs, ports, paths, users refused). */
function normalizeHost(host: string): string | null {
  const text = host.toLowerCase().replace(/\.$/, '');
  if (!HOST_LABELS.test(text) || IPV4_HOST.test(text)) return null;
  return text;
}

/**
 * Whether `url` may be a link target for a source whose allowed (verified) host is `verifiedHost`. Allowed only when:
 * it parses; it is `https:`; there is no user name or password, no `@` or `%` in the authority and no backslash; there is
 * no port other than the default; the host is not an IP address; and the host, in lower case without a trailing dot, is
 * exactly `verifiedHost` or ends with `.` + `verifiedHost` (a subdomain). Never "contains" or "same suffix", so
 * `notexample.com` and `example.com.evil.net` are not `example.com`. Only printable ASCII is taken (no full-width dots or
 * look-alike letters). A `verifiedHost` that is not a plain host name, or is a public suffix
 * (`MACHINE_PUBLIC_SUFFIX_DENY_V1`), allows nothing.
 */
export function isAllowedOfferUrlV1(url: unknown, verifiedHost: unknown): boolean {
  return machineOfferRedirectHrefV1(url, verifiedHost) !== null;
}

/**
 * The same rule, returning the parsed, normalised `href` to put in the redirect's `Location` (never the stored string), or
 * `null` when the link is not allowed. Any error while parsing or reading the parsed parts is `null`.
 */
export function machineOfferRedirectHrefV1(url: unknown, verifiedHost: unknown): string | null {
  if (typeof url !== 'string' || typeof verifiedHost !== 'string') return null;
  if (url.length === 0 || url.length > L.externalUrlMax || /[^\x21-\x7e]/.test(url) || url.includes('\\')) return null;
  const allowed = normalizeHost(verifiedHost.trim());
  if (allowed === null || MACHINE_PUBLIC_SUFFIX_DENY_V1.includes(allowed)) return null;
  if (!/^https:\/\//i.test(url)) return null;
  // What other parsers (redirect followers, browsers) might read differently is refused before parsing: an empty
  // authority (`https:///host`), user info, percent-encoded host characters.
  const authority = url.slice('https://'.length).split(/[/?#]/, 1)[0];
  if (authority === '' || authority.includes('@') || authority.includes('%')) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.port !== '') return null;
    if (parsed.hostname.startsWith('[')) return null;
    const host = normalizeHost(parsed.hostname);
    if (host === null || !(host === allowed || host.endsWith(`.${allowed}`))) return null;
    return parsed.href;
  } catch {
    return null;
  }
}
