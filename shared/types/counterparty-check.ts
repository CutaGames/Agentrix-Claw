/**
 * G8 G1 (12-05): the eighth gate, counterparty and export control (`release-1203/me-design/gate8-design.md`). Contract
 * and decision only; backend module G2, wiring into trades G3 and screens G4 read this file.
 *
 * - One check in front of every outward trade: `CounterpartyCheckService.check(request)` answers `allow`, `deny` or
 *   `review` (manual check). The decision itself is the pure function {@link evaluateCounterpartyV1}: same request, same
 *   facts, same rule table and same lists give the same answer.
 * - Off unless `COUNTERPARTY_CHECK_V1_ENABLED` is exactly `1`: the check then answers `allow` without reading or writing
 *   anything, and every `/counterparty/*` route is 404.
 * - Rules live in a rule table signed by a person (Ed25519, detached JWS), not in code. No table, a bad signature, outside
 *   its validity window: every enforced trade is `deny / unavailable`. Real money (`money = live`) needs a
 *   `legal_reviewed` table, is always enforced, and has no observe-only mode.
 * - A refusal never names the list, the entry or the rule (`userReason` is a category). Records hold country codes, rule
 *   and list versions, matched entry ids and an HMAC of the screened name, never the name.
 * This is not legal advice: which regions, lists, models and GPUs are listed is for counsel (`lawyer-questions.md`).
 */
export const COUNTERPARTY_CHECK_V1_FLAG = 'COUNTERPARTY_CHECK_V1_ENABLED';

export const COUNTERPARTY_TRADE_KINDS_V1 = [
  'public_api_project',
  'public_api_topup',
  'public_api_call',
  'member_balance_spend',
  'device_rental_offer',
  'device_rental_order',
  'machine_task_order',
  'resale_escrow_hold',
  'order_create',
  'order_live_create',
  'payout_onboarding',
  'withdrawal',
  'stablecoin_charge',
  'stablecoin_payout',
  'onchain_payment',
  'own_wallet_payment',
  'platform_payment',
  'platform_subscription',
  'connect_transfer',
  'connect_charge',
  'machine_supplier_approval',
] as const;
export type CounterpartyTradeKindV1 = (typeof COUNTERPARTY_TRADE_KINDS_V1)[number];
export function isCounterpartyTradeKindV1(value: unknown): value is CounterpartyTradeKindV1 {
  return typeof value === 'string' && (COUNTERPARTY_TRADE_KINDS_V1 as readonly string[]).includes(value);
}

/**
 * Selling the API, renting, selling hardware: a party without any country signal is refused (`needs_country`) whatever
 * the rule table says (gate8-design 3.1). The table's `signals.requireForTrades` adds to this list, never removes.
 */
export const COUNTERPARTY_COUNTRY_REQUIRED_TRADES_V1: readonly CounterpartyTradeKindV1[] = [
  'public_api_project',
  'public_api_topup',
  'public_api_call',
  'member_balance_spend',
  'device_rental_offer',
  'device_rental_order',
  'machine_task_order',
  'resale_escrow_hold',
];
export const COUNTERPARTY_MONEY_V1 = ['none', 'test', 'live'] as const;
export type CounterpartyMoneyV1 = (typeof COUNTERPARTY_MONEY_V1)[number];
export const COUNTERPARTY_OUTCOMES_V1 = ['allow', 'deny', 'review'] as const;
export type CounterpartyOutcomeV1 = (typeof COUNTERPARTY_OUTCOMES_V1)[number];
export const COUNTERPARTY_USER_REASONS_V1 = ['none', 'region', 'model_region', 'export', 'needs_review', 'needs_country', 'unavailable'] as const;
/** What the person is told. A list hit and a confirmed block both read `region`: the list is never named. */
export type CounterpartyUserReasonV1 = (typeof COUNTERPARTY_USER_REASONS_V1)[number];
export const COUNTERPARTY_PARTY_ROLES_V1 = ['buyer', 'seller', 'payee', 'supplier'] as const;
export type CounterpartyPartyRoleV1 = (typeof COUNTERPARTY_PARTY_ROLES_V1)[number];
export const COUNTERPARTY_PARTY_TYPES_V1 = ['person', 'company', 'unknown'] as const;
export type CounterpartyPartyTypeV1 = (typeof COUNTERPARTY_PARTY_TYPES_V1)[number];
export const COUNTERPARTY_ITEM_KINDS_V1 = ['model_call', 'compute_rent', 'compute_per_token', 'hardware_sale', 'service', 'money_out'] as const;
export type CounterpartyItemKindV1 = (typeof COUNTERPARTY_ITEM_KINDS_V1)[number];
export const COUNTERPARTY_LIST_KEYS_V1 = ['un_consolidated', 'ofac_sdn', 'ofac_consolidated', 'us_csl'] as const;
export type CounterpartyListKeyV1 = (typeof COUNTERPARTY_LIST_KEYS_V1)[number];
export const COUNTERPARTY_GPU_EXPORT_CLASSES_V1 = ['advanced', 'not_controlled', 'unknown'] as const;
export type CounterpartyGpuExportClassV1 = (typeof COUNTERPARTY_GPU_EXPORT_CLASSES_V1)[number];

export const COUNTERPARTY_CHECK_REF_PATTERN_V1 = /^cpc_[0-9a-f]{32}$/;
/** A list not refreshed for this long reads as unavailable (gate8-design 3.3, 3.6). */
export const COUNTERPARTY_LIST_STALE_MS_V1 = 3 * 86_400_000;
/** A rule table is valid for at most 45 days after `effectiveFrom` (vendor regions are re-checked monthly, 4.1). */
export const COUNTERPARTY_RULES_MAX_VALIDITY_MS_V1 = 45 * 86_400_000;
export const COUNTERPARTY_REFUSAL_CODE_V1 = 'counterparty_refused' as const;
const COUNTRY = /^[A-Z]{2}$/;
const REGION = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;

export interface CounterpartyWalletAddressV1 {
  chain: string;
  address: string;
}

export interface CounterpartyPartyV1 {
  role: CounterpartyPartyRoleV1;
  /** Platform account; null for an outside address without an account. */
  userId: string | null;
  partyType: CounterpartyPartyTypeV1;
  /** Only passed in to compare with the lists; never stored (the record keeps an HMAC, gate8-design 3.3). */
  screeningName?: string | null;
  /** `YYYY-MM-DD`, from KYC when there is one; only compared, never stored. */
  screeningBirthDate?: string | null;
  walletAddresses?: CounterpartyWalletAddressV1[];
  /** Issuing country of the card paid with (Stripe PaymentMethod `card.country`); set by the server, never by the client. */
  cardCountry?: string | null;
  /** Country of the seller's Stripe Connect account; set by the server. Counts as a high-trust signal like KYC. */
  payoutAccountCountry?: string | null;
}

export interface CounterpartyItemV1 {
  kind: CounterpartyItemKindV1;
  modelId?: string | null;
  /** The model's vendor (`anthropic`, `openai`, ...), resolved by the caller from the model id; vendor regions use only this. */
  modelVendor?: string | null;
  /** GPU catalogue id (export rules). */
  gpuModel?: string | null;
  gpuCount?: number | null;
  /** Hardware sale: where it is handed over. */
  shipToCountry?: string | null;
}
export interface CounterpartyCheckRequestV1 {
  trade: CounterpartyTradeKindV1;
  /** The order, job or project this is about; null when it is not created yet. */
  tradeRef: string | null;
  money: CounterpartyMoneyV1;
  parties: CounterpartyPartyV1[];
  item: CounterpartyItemV1;
  /** The person making this request (gets `needs_country`; `requestCountry` is theirs). */
  actorUserId?: string | null;
  /** The request's country from the server's own trusted source only (GeoLite2 or a named trusted header), never a client header. */
  requestCountry?: string | null;
}

export interface CounterpartyDecisionV1 {
  outcome: CounterpartyOutcomeV1;
  userReason: CounterpartyUserReasonV1;
  /** Internal reason codes; records and logs only. */
  reasons: string[];
  checkRef: string;
  rulesVersion: string | null;
  /** false = observe only: the outcome is computed and recorded, the caller does not stop the trade. */
  enforced: boolean;
}

export type CounterpartySignalSourceV1 = 'kyc' | 'connect' | 'card' | 'declared' | 'hq' | 'ip';
/** `high` = KYC, Stripe Connect, card; `declared` = what the person or company said; `ip` = the request's country. */
export type CounterpartyTrustV1 = 'high' | 'declared' | 'ip';
export interface CounterpartySignalV1 {
  source: CounterpartySignalSourceV1;
  country: string;
  trust: CounterpartyTrustV1;
}

/** What one party's facts are, as the service read them (country codes and flags only). */
export interface CounterpartyPartyFactsV1 {
  /** Country of an approved KYC record. */
  kycCountry?: string | null;
  /** Self-declared residence (person). */
  declaredResidence?: string | null;
  /** Self-declared headquarters (company). */
  declaredHq?: string | null;
  /** The declared country changed more than once in 24 hours, or after a deny / review, and nobody checked it since. */
  declaredChanged?: boolean;
  /** A reviewer confirmed the block: every trade is refused. */
  blocked?: boolean;
  /** A reviewer cleared this party for this trade, under the same rule version and the same list versions. */
  cleared?: boolean;
}

export interface CounterpartyFactsV1 {
  nowMs: number;
  /** `COUNTERPARTY_OBSERVE_TRADES`, parsed (never `*`). Real money ignores it. */
  observeTrades: readonly string[];
  /** Why `rules` is null (`rules_missing`, `rules_signature`, ...), for the record. */
  rulesProblem?: string | null;
  /** Same order as `request.parties`. */
  parties: CounterpartyPartyFactsV1[];
}
// ── rule table (gate8-design 4.1) ───────────────────────────────────────────────────────────

export type CounterpartyRulesStatusV1 = 'provisional' | 'legal_reviewed';
export interface CounterpartyExportRuleV1 {
  itemKind: 'compute_rent' | 'compute_per_token' | 'hardware_sale';
  exportClasses: CounterpartyGpuExportClassV1[];
  /**
   * `hq`: a company's headquarters or KYC (none known: its other non-IP signals, and at least a review; a person: every
   * non-IP signal); `any`: every signal; `ship_to`: the hand-over country (missing: a review).
   */
  party: { role: CounterpartyPartyRoleV1; signal: 'hq' | 'any' | 'ship_to'; countries: string[] };
  action: 'allow' | 'deny' | 'review';
  note?: string;
}
export interface CounterpartyRulesV1 {
  rulesVersion: string;
  /** `provisional` (before counsel answers; test-mode trades only) or `legal_reviewed`. */
  status: CounterpartyRulesStatusV1;
  effectiveFrom: string;
  validUntil: string;
  /** ISO 3166-1 country or ISO 3166-2 subdivision codes. */
  embargoedRegions: { code: string; source?: string; note?: string }[];
  /** Vendor -> the countries it serves, copied by a person from the vendor's official page (never crawled). */
  vendorRegions: Record<string, { allow: string[]; sourceUrl: string; checkedAt: string }>;
  gpuExportClass: Record<string, CounterpartyGpuExportClassV1>;
  exportRules: CounterpartyExportRuleV1[];
  lists: CounterpartyListKeyV1[];
  /** Addresses added by hand (for example a law-enforcement notice), with where they come from. */
  extraAddresses?: { chain: string; address: string; source: string }[];
  match: { reviewThreshold: number };
  signals: {
    ipOnlyHit: 'review' | 'deny';
    onMismatch: 'review' | 'deny' | 'allow';
    /** Test-mode trades in `requireForTrades` need at least this trust. Real money always needs `high` (code, not table). */
    minTrustTest: 'high' | 'declared';
    requireForTrades: CounterpartyTradeKindV1[];
  };
  stage1Display: { hideAdvancedComputeFor: string[] };
  retention: { allowMonths: number; denyOrReviewYears: number };
  signer: string;
  /** Detached JWS (`<header>..<sig>`) over the canonical JSON of the whole table without `signature`. */
  signature: string;
}

export type CounterpartyRulesDecodeV1 = { ok: true; rules: CounterpartyRulesV1 } | { ok: false; problem: string };

const RULES_KEYS = ['rulesVersion', 'status', 'effectiveFrom', 'validUntil', 'embargoedRegions', 'vendorRegions', 'gpuExportClass', 'exportRules', 'lists', 'match', 'signals', 'stage1Display', 'retention', 'signer', 'signature'];
const RULES_OPTIONAL_KEYS = ['extraAddresses'];
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KID = /^[A-Za-z0-9._:-]{1,64}$/;
const SLUG = /^[a-z0-9._-]{1,64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
const hasOnly = (v: Record<string, unknown>, required: string[], optional: string[] = []) =>
  required.every((k) => k in v) && Object.keys(v).every((k) => required.includes(k) || optional.includes(k));
const countryList = (v: unknown, max = 300): v is string[] => Array.isArray(v) && v.length <= max && v.every((c) => typeof c === 'string' && COUNTRY.test(c));
const uniq = (v: unknown[]) => new Set(v).size === v.length;
const oneOf = <T extends string>(v: unknown, values: readonly T[]): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);
/**
 * Structure of a rule table, strictly: a key that is not known, a missing key, a value out of range, a validity window
 * longer than 45 days: not a table. The signature is checked by the backend (crypto) before this; the time window
 * against now is {@link counterpartyRulesTimeProblemV1}.
 */
export function decodeCounterpartyRulesV1(raw: unknown): CounterpartyRulesDecodeV1 {
  const bad = (problem: string): CounterpartyRulesDecodeV1 => ({ ok: false, problem: `rules_shape:${problem}` });
  if (!isObj(raw) || !hasOnly(raw, RULES_KEYS, RULES_OPTIONAL_KEYS)) return bad('keys');
  const r = raw;
  if (typeof r.rulesVersion !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(r.rulesVersion)) return bad('rulesVersion');
  if (!oneOf(r.status, ['provisional', 'legal_reviewed'] as const)) return bad('status');
  if (typeof r.effectiveFrom !== 'string' || !ISO_INSTANT.test(r.effectiveFrom) || typeof r.validUntil !== 'string' || !ISO_INSTANT.test(r.validUntil)) return bad('dates');
  const from = Date.parse(r.effectiveFrom);
  const until = Date.parse(r.validUntil);
  if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from || until - from > COUNTERPARTY_RULES_MAX_VALIDITY_MS_V1) return bad('validity');
  const regions = r.embargoedRegions;
  if (!Array.isArray(regions) || regions.length > 300) return bad('embargoedRegions');
  for (const e of regions) {
    if (!isObj(e) || !hasOnly(e, ['code'], ['source', 'note']) || typeof e.code !== 'string' || !REGION.test(e.code)) return bad('embargoedRegions');
    if ((e.source !== undefined && !isText(e.source, 500)) || (e.note !== undefined && !isText(e.note, 500))) return bad('embargoedRegions');
  }
  if (!isObj(r.vendorRegions) || Object.keys(r.vendorRegions).length > 20) return bad('vendorRegions');
  for (const [vendor, v] of Object.entries(r.vendorRegions)) {
    if (!/^[a-z0-9_-]{1,32}$/.test(vendor) || !isObj(v) || !hasOnly(v, ['allow', 'sourceUrl', 'checkedAt'])) return bad('vendorRegions');
    if (!countryList(v.allow) || !uniq(v.allow as unknown[])) return bad('vendorRegions');
    if (typeof v.sourceUrl !== 'string' || !/^https:\/\/[^\s]{4,500}$/.test(v.sourceUrl) || typeof v.checkedAt !== 'string' || !DAY.test(v.checkedAt)) return bad('vendorRegions');
  }
  if (!isObj(r.gpuExportClass) || Object.keys(r.gpuExportClass).length > 500) return bad('gpuExportClass');
  for (const [gpu, c] of Object.entries(r.gpuExportClass)) if (!SLUG.test(gpu) || !oneOf(c, COUNTERPARTY_GPU_EXPORT_CLASSES_V1)) return bad('gpuExportClass');
  if (!Array.isArray(r.exportRules) || r.exportRules.length > 200) return bad('exportRules');
  for (const e of r.exportRules) {
    if (!isObj(e) || !hasOnly(e, ['itemKind', 'exportClasses', 'party', 'action'], ['note'])) return bad('exportRules');
    if (!oneOf(e.itemKind, ['compute_rent', 'compute_per_token', 'hardware_sale'] as const) || !oneOf(e.action, ['allow', 'deny', 'review'] as const)) return bad('exportRules');
    if (!Array.isArray(e.exportClasses) || e.exportClasses.length === 0 || !uniq(e.exportClasses) || !e.exportClasses.every((c) => oneOf(c, COUNTERPARTY_GPU_EXPORT_CLASSES_V1))) return bad('exportRules');
    const p = e.party;
    if (!isObj(p) || !hasOnly(p, ['role', 'signal', 'countries']) || !oneOf(p.role, COUNTERPARTY_PARTY_ROLES_V1) || !oneOf(p.signal, ['hq', 'any', 'ship_to'] as const)) return bad('exportRules');
    if (!countryList(p.countries) || (p.countries as string[]).length === 0 || (e.note !== undefined && !isText(e.note, 500))) return bad('exportRules');
  }
  if (!Array.isArray(r.lists) || r.lists.length > COUNTERPARTY_LIST_KEYS_V1.length || !uniq(r.lists) || !r.lists.every((k) => oneOf(k, COUNTERPARTY_LIST_KEYS_V1))) return bad('lists');
  // A floor under the signer: a table for real money screens at least OFAC SDN and the UN list and names embargoed regions.
  if (r.status === 'legal_reviewed' && (regions.length === 0 || !r.lists.includes('ofac_sdn') || !r.lists.includes('un_consolidated'))) return bad('legal_reviewed_minimum');
  if (r.extraAddresses !== undefined) {
    if (!Array.isArray(r.extraAddresses) || r.extraAddresses.length > 1000) return bad('extraAddresses');
    for (const a of r.extraAddresses) {
      if (!isObj(a) || !hasOnly(a, ['chain', 'address', 'source']) || typeof a.chain !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(a.chain)) return bad('extraAddresses');
      if (typeof a.address !== 'string' || !/^[A-Za-z0-9]{10,128}$/.test(a.address) || !isText(a.source, 500)) return bad('extraAddresses');
    }
  }
  const m = r.match;
  if (!isObj(m) || !hasOnly(m, ['reviewThreshold']) || typeof m.reviewThreshold !== 'number' || !(m.reviewThreshold >= 0.5 && m.reviewThreshold <= 1)) return bad('match');
  const s = r.signals;
  if (!isObj(s) || !hasOnly(s, ['ipOnlyHit', 'onMismatch', 'minTrustTest', 'requireForTrades'])) return bad('signals');
  if (!oneOf(s.ipOnlyHit, ['review', 'deny'] as const) || !oneOf(s.onMismatch, ['review', 'deny', 'allow'] as const) || !oneOf(s.minTrustTest, ['high', 'declared'] as const)) return bad('signals');
  if (!Array.isArray(s.requireForTrades) || !uniq(s.requireForTrades) || !s.requireForTrades.every(isCounterpartyTradeKindV1)) return bad('signals');
  const d = r.stage1Display;
  if (!isObj(d) || !hasOnly(d, ['hideAdvancedComputeFor']) || !countryList(d.hideAdvancedComputeFor)) return bad('stage1Display');
  const t = r.retention;
  if (!isObj(t) || !hasOnly(t, ['allowMonths', 'denyOrReviewYears'])) return bad('retention');
  if (!Number.isInteger(t.allowMonths) || (t.allowMonths as number) < 1 || (t.allowMonths as number) > 120) return bad('retention');
  if (!Number.isInteger(t.denyOrReviewYears) || (t.denyOrReviewYears as number) < 1 || (t.denyOrReviewYears as number) > 20) return bad('retention');
  if (typeof r.signer !== 'string' || !KID.test(r.signer) || typeof r.signature !== 'string' || r.signature.length > 400) return bad('signer');
  return { ok: true, rules: raw as unknown as CounterpartyRulesV1 };
}

/** Null when `nowMs` is inside the table's window; otherwise why not (the table then counts as missing). */
export function counterpartyRulesTimeProblemV1(rules: Pick<CounterpartyRulesV1, 'effectiveFrom' | 'validUntil'>, nowMs: number): string | null {
  const from = Date.parse(rules.effectiveFrom);
  const until = Date.parse(rules.validUntil);
  if (!Number.isFinite(from) || !Number.isFinite(until)) return 'rules_dates';
  if (nowMs < from) return 'rules_not_yet_effective';
  if (nowMs >= until) return 'rules_expired';
  if (until - from > COUNTERPARTY_RULES_MAX_VALIDITY_MS_V1) return 'rules_validity_too_long';
  return null;
}
// ── sanctions lists (gate8-design 3.3, 3.5) ─────────────────────────────────────────────────

export type CounterpartyListEntryKindV1 = 'person' | 'entity' | 'vessel' | 'aircraft' | 'unknown';
/** One entry of a list, normalised from whichever format the source publishes. Public data. */
export interface CounterpartyListEntryV1 {
  /** The source's own id (OFAC `ent_num`, UN `DATAID`, CSL `id`). */
  id: string;
  kind: CounterpartyListEntryKindV1;
  /** Main name first, then aliases, as published. */
  names: string[];
  countries: string[];
  /** `YYYY-MM-DD`, or `YYYY` when only the year is known. */
  birthDates: string[];
  addresses: CounterpartyWalletAddressV1[];
}
export interface CounterpartyListSnapshotV1 {
  listKey: CounterpartyListKeyV1;
  /** The source's publication date when it gives one, otherwise the SHA-256 of the normalised entries. */
  version: string;
  fetchedAt: string;
  entries: CounterpartyListEntryV1[];
}

/** In-memory index of one snapshot ({@link buildCounterpartyListIndexV1}). */
export interface CounterpartyListIndexV1 {
  listKey: CounterpartyListKeyV1;
  version: string;
  fetchedAtMs: number;
  size: number;
  byName: Map<string, CounterpartyListEntryV1[]>;
  byToken: Map<string, Array<{ entry: CounterpartyListEntryV1; tokens: string[] }>>;
  byAddress: Map<string, CounterpartyListEntryV1[]>;
}

/** Characters that separate words: ASCII punctuation and symbols, Latin-1 punctuation, general and CJK punctuation, full-width forms. */
const NAME_SEPARATORS = /[\u0000-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u00d7\u00f7\u2000-\u206f\u2e00-\u2e7f\u3000-\u303f\uff00-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65]+/g;

/** Lower case, accents removed, punctuation to spaces, spaces merged (3.3). No transliteration. */
export function normalizeCounterpartyNameV1(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name
    .slice(0, 400)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(NAME_SEPARATORS, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** EVM addresses compare in lower case; others (TRON, bitcoin, ...) exactly as written. */
export function normalizeCounterpartyAddressV1(address: unknown): string {
  if (typeof address !== 'string') return '';
  const a = address.trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : a;
}

const tokensOf = (normalized: string) => [...new Set(normalized.split(' ').filter((t) => t.length > 0))];

export function buildCounterpartyListIndexV1(snapshot: CounterpartyListSnapshotV1): CounterpartyListIndexV1 {
  const byName = new Map<string, CounterpartyListEntryV1[]>();
  const byToken = new Map<string, Array<{ entry: CounterpartyListEntryV1; tokens: string[] }>>();
  const byAddress = new Map<string, CounterpartyListEntryV1[]>();
  const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const entry of snapshot.entries) {
    const seen = new Set<string>();
    for (const name of entry.names) {
      const n = normalizeCounterpartyNameV1(name);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      push(byName, n, entry);
      const tokens = tokensOf(n);
      for (const token of tokens) push(byToken, token, { entry, tokens });
    }
    for (const a of entry.addresses) {
      const n = normalizeCounterpartyAddressV1(a.address);
      if (n) push(byAddress, n, entry);
    }
  }
  const fetchedAtMs = Date.parse(snapshot.fetchedAt);
  return { listKey: snapshot.listKey, version: snapshot.version, fetchedAtMs: Number.isFinite(fetchedAtMs) ? fetchedAtMs : 0, size: snapshot.entries.length, byName, byToken, byAddress };
}

/** Jaccard of a token set and a list of distinct tokens. */
function tokenSimilarity(ta: ReadonlySet<string>, tb: readonly string[]): number {
  if (ta.size === 0 || tb.length === 0) return 0;
  let common = 0;
  for (const t of tb) if (ta.has(t)) common += 1;
  return common / (ta.size + tb.length - common);
}

/** Word-set similarity (Jaccard) of two normalised names, 0 to 1. */
export function counterpartyNameSimilarityV1(a: string, b: string): number {
  return tokenSimilarity(new Set(tokensOf(a)), tokensOf(b));
}
/** Only this many words of a screened name are looked up for similar names (a long name must not tie up the process). */
export const COUNTERPARTY_NAME_LOOKUP_TOKENS_V1 = 16;
// ── decision (gate8-design 3, 5.1) ──────────────────────────────────────────────────────────

/** One party as the record keeps it: country codes and trust only, never the name (the service adds `nameHmac`). */
export interface CounterpartyPartyRecordV1 {
  role: CounterpartyPartyRoleV1;
  userId: string | null;
  partyType: CounterpartyPartyTypeV1;
  signals: CounterpartySignalV1[];
  walletAddresses: CounterpartyWalletAddressV1[];
  /** Reason codes of the `deny` / `review` verdicts about this party (what a reviewer clears or confirms). */
  flags: string[];
  nameHmac?: string | null;
}
export interface CounterpartyMatchV1 {
  list: string;
  entryId: string;
  score: number;
}
export interface CounterpartyEvaluationV1 {
  outcome: CounterpartyOutcomeV1;
  userReason: CounterpartyUserReasonV1;
  reasons: string[];
  enforced: boolean;
  trade: string;
  money: CounterpartyMoneyV1;
  rulesVersion: string | null;
  rulesStatus: CounterpartyRulesStatusV1 | null;
  /** Version of every list the table names, as used (missing list: no key). */
  listVersions: Record<string, string>;
  matched: CounterpartyMatchV1[];
  parties: CounterpartyPartyRecordV1[];
  item: {
    kind: string;
    modelId: string | null;
    modelVendor: string | null;
    gpuModel: string | null;
    gpuClass: CounterpartyGpuExportClassV1 | null;
    gpuCount: number | null;
    shipToCountry: string | null;
  };
}

interface Verdict {
  outcome: CounterpartyOutcomeV1;
  userReason: CounterpartyUserReasonV1;
  reason: string;
  /** Index of the party it is about (a manual clear lifts only that party's reviews); -1 for the whole request. */
  party: number;
}
const RANK: Record<CounterpartyOutcomeV1, number> = { allow: 0, review: 1, deny: 2 };
const country = (v: unknown): string | null => (typeof v === 'string' && COUNTRY.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null);
const TRUST_RANK: Record<CounterpartyTrustV1, number> = { ip: 0, declared: 1, high: 2 };

/** The country signals of one party (3.1). A company counts its headquarters, a person their residence. */
export function counterpartySignalsV1(party: CounterpartyPartyV1, facts: CounterpartyPartyFactsV1 | undefined, request: Pick<CounterpartyCheckRequestV1, 'actorUserId' | 'requestCountry'>): CounterpartySignalV1[] {
  const out: CounterpartySignalV1[] = [];
  const add = (source: CounterpartySignalSourceV1, value: unknown, trust: CounterpartyTrustV1) => {
    const c = country(value);
    if (c) out.push({ source, country: c, trust });
  };
  add('kyc', facts?.kycCountry, 'high');
  add('connect', party.payoutAccountCountry, 'high');
  add('card', party.cardCountry, 'high');
  if (party.partyType === 'company') add('hq', facts?.declaredHq, 'declared');
  else add('declared', facts?.declaredResidence, 'declared');
  if (party.userId && request.actorUserId && party.userId === request.actorUserId) add('ip', request.requestCountry, 'ip');
  return out;
}
const MAX_PARTIES = 8;
const validParty = (p: unknown): p is CounterpartyPartyV1 =>
  isObj(p) && oneOf(p.role, COUNTERPARTY_PARTY_ROLES_V1) && oneOf(p.partyType, COUNTERPARTY_PARTY_TYPES_V1) && (p.userId === null || (typeof p.userId === 'string' && p.userId.length > 0 && p.userId.length <= 128));

/** `full`: the country itself is listed; `partial`: a subdivision of it is (we only know the country, so: review). */
function embargoHit(rules: CounterpartyRulesV1, c: string): 'full' | 'partial' | null {
  let partial = false;
  for (const e of rules.embargoedRegions) {
    if (e.code === c) return 'full';
    if (e.code.length > 2 && e.code.slice(0, 2) === c) partial = true;
  }
  return partial ? 'partial' : null;
}

function birthDateHit(entry: CounterpartyListEntryV1, dob: string | null): boolean {
  if (!dob) return false;
  return entry.birthDates.some((b) => b === dob || (b.length === 4 && dob.slice(0, 4) === b));
}

/**
 * The decision (gate8-design 5.1 steps 3 to 5), pure: same inputs, same answer; no clock (`facts.nowMs`), no I/O.
 * Order: request shape → rule table → lists in use → per party (confirmed block, country required and trust, embargoed
 * region, conflicting signals, changed declaration, names, wallet addresses) → vendor regions → export rules. The most
 * severe verdict wins (`deny` > `review` > `allow`); its user reason is the first one at that level. A manual clear lifts
 * only that party's `review`s, never a `deny`.
 */
export function evaluateCounterpartyV1(
  request: CounterpartyCheckRequestV1,
  facts: CounterpartyFactsV1,
  rules: CounterpartyRulesV1 | null,
  lists: Readonly<Partial<Record<string, CounterpartyListIndexV1>>>,
): CounterpartyEvaluationV1 {
  const trade = typeof request?.trade === 'string' ? request.trade : '';
  const money: CounterpartyMoneyV1 = oneOf(request?.money, COUNTERPARTY_MONEY_V1) ? request.money : 'live';
  const known = isCounterpartyTradeKindV1(trade);
  const observe = Array.isArray(facts?.observeTrades) ? facts.observeTrades : [];
  const enforced = !known || money === 'live' || !observe.includes(trade);
  const rawParties: unknown[] = Array.isArray(request?.parties) ? request.parties : [];
  const item: Partial<CounterpartyItemV1> = isObj(request?.item) ? request.item : {};
  const partyFacts = (i: number): CounterpartyPartyFactsV1 => (Array.isArray(facts?.parties) && isObj(facts.parties[i]) ? facts.parties[i] : {});
  const verdicts: Verdict[] = [];
  const matched: CounterpartyMatchV1[] = [];
  const listVersions: Record<string, string> = {};
  const push = (outcome: CounterpartyOutcomeV1, userReason: CounterpartyUserReasonV1, reason: string, party = -1) => verdicts.push({ outcome, userReason, reason, party });
  const shapeOk = rawParties.length > 0 && rawParties.length <= MAX_PARTIES && rawParties.every(validParty) && oneOf(item.kind, COUNTERPARTY_ITEM_KINDS_V1);
  const parties: CounterpartyPartyRecordV1[] = shapeOk
    ? (rawParties as CounterpartyPartyV1[]).map((p, i) => ({
        role: p.role,
        userId: p.userId,
        partyType: p.partyType,
        signals: counterpartySignalsV1(p, partyFacts(i), request),
        walletAddresses: (Array.isArray(p.walletAddresses) ? p.walletAddresses : [])
          .filter((a) => isObj(a) && typeof a.chain === 'string' && typeof a.address === 'string')
          .slice(0, 16)
          .map((a) => ({ chain: a.chain.slice(0, 32).toLowerCase(), address: normalizeCounterpartyAddressV1(a.address).slice(0, 128) })),
        flags: [] as string[],
      }))
    : [];
  const vendor = typeof item.modelVendor === 'string' && item.modelVendor.trim() ? item.modelVendor.trim().toLowerCase().slice(0, 32) : null;
  const gpuModel = typeof item.gpuModel === 'string' && item.gpuModel.trim() ? item.gpuModel.trim().toLowerCase().slice(0, 64) : null;
  let gpuClass: CounterpartyGpuExportClassV1 | null = null;

  const finish = (): CounterpartyEvaluationV1 => {
    const kept = verdicts.filter((v) => !(v.outcome === 'review' && v.party >= 0 && partyFacts(v.party).cleared === true));
    let outcome: CounterpartyOutcomeV1 = 'allow';
    let userReason: CounterpartyUserReasonV1 = 'none';
    for (const v of kept) {
      if (RANK[v.outcome] > RANK[outcome]) {
        outcome = v.outcome;
        userReason = v.userReason;
      }
    }
    const reasons = [...new Set(kept.map((v) => v.reason))];
    for (const v of kept) {
      const p = v.party >= 0 ? parties[v.party] : undefined;
      if (p && v.outcome !== 'allow' && !p.flags.includes(v.reason)) p.flags.push(v.reason);
    }
    if (kept.length < verdicts.length) reasons.push('manual_clear_applied');
    return {
      outcome,
      userReason,
      reasons,
      enforced,
      trade: trade.slice(0, 64),
      money,
      rulesVersion: rules?.rulesVersion ?? null,
      rulesStatus: rules?.status ?? null,
      listVersions,
      matched,
      parties,
      item: {
        kind: typeof item.kind === 'string' ? item.kind.slice(0, 32) : '',
        modelId: typeof item.modelId === 'string' ? item.modelId.slice(0, 128) : null,
        modelVendor: vendor,
        gpuModel,
        gpuClass,
        gpuCount: typeof item.gpuCount === 'number' && Number.isInteger(item.gpuCount) && item.gpuCount >= 0 && item.gpuCount <= 100_000 ? item.gpuCount : null,
        shipToCountry: country(item.shipToCountry),
      },
    };
  };
  // 1. The request itself: an unknown trade or a malformed request is refused, whatever else is true.
  if (!known) {
    push('deny', 'unavailable', 'unknown_trade');
    return finish();
  }
  if (!shapeOk) {
    push('deny', 'unavailable', 'bad_request');
    return finish();
  }
  // 2. The rule table: none (or not valid now) refuses; real money needs one counsel reviewed.
  if (!rules) {
    push('deny', 'unavailable', 'rules_unavailable');
    if (typeof facts?.rulesProblem === 'string' && facts.rulesProblem) push('deny', 'unavailable', facts.rulesProblem.slice(0, 64));
    return finish();
  }
  if (money === 'live' && rules.status !== 'legal_reviewed') push('deny', 'unavailable', 'live_needs_legal_reviewed');

  // 3. The lists the table names. A missing or stale one refuses the checks that need it (names, addresses).
  const nowMs = typeof facts?.nowMs === 'number' ? facts.nowMs : 0;
  const usable: CounterpartyListIndexV1[] = [];
  const unusable: string[] = [];
  for (const key of rules.lists) {
    const index = lists?.[key];
    if (!index || index.listKey !== key || !(nowMs - index.fetchedAtMs <= COUNTERPARTY_LIST_STALE_MS_V1)) unusable.push(key);
    else {
      usable.push(index);
      listVersions[key] = index.version;
    }
  }
  const typed = rawParties as CounterpartyPartyV1[];
  const needsLists = typed.some((p) => normalizeCounterpartyNameV1(p.screeningName) !== '' || (Array.isArray(p.walletAddresses) && p.walletAddresses.length > 0));
  if (needsLists) for (const key of unusable) push('deny', 'unavailable', `list_stale:${key}`);
  if (money === 'live' && usable.length === 0) push('deny', 'unavailable', 'live_needs_lists');

  const requiredByCode = COUNTERPARTY_COUNTRY_REQUIRED_TRADES_V1.includes(trade);
  const requiredByTable = rules.signals.requireForTrades.includes(trade);
  const extraAddresses = new Set((rules.extraAddresses ?? []).map((a) => normalizeCounterpartyAddressV1(a.address)));

  typed.forEach((party, i) => {
    const pf = partyFacts(i);
    const signals = parties[i].signals;
    const isActor = !request.actorUserId || party.userId === request.actorUserId;
    // 4a. A reviewer confirmed the block.
    if (pf.blocked === true) push('deny', 'region', 'confirmed_block', i);
    // 4b. Country required, and how much it can be trusted.
    if (signals.length === 0) {
      if (requiredByCode || requiredByTable) push('deny', isActor ? 'needs_country' : 'unavailable', isActor ? 'country_missing' : 'counterparty_country_missing', i);
      else if (money === 'live') push('review', 'needs_review', 'live_needs_high_trust', i);
    } else {
      const best = Math.max(...signals.map((s) => TRUST_RANK[s.trust]));
      if (money === 'live' && best < TRUST_RANK.high) push('review', 'needs_review', 'live_needs_high_trust', i);
      else if (money !== 'live' && requiredByTable && best < TRUST_RANK[rules.signals.minTrustTest]) push('review', 'needs_review', 'trust_below_minimum', i);
    }
    // 4c. Embargoed regions. Only the request's country there, while the other signals are elsewhere: the table decides.
    const nonIp = signals.filter((s) => s.trust !== 'ip');
    for (const s of signals) {
      const hit = embargoHit(rules, s.country);
      if (hit === 'full') {
        if (s.trust === 'ip' && nonIp.length > 0 && nonIp.every((o) => embargoHit(rules, o.country) === null)) {
          push(rules.signals.ipOnlyHit, rules.signals.ipOnlyHit === 'deny' ? 'region' : 'needs_review', 'ip_only_embargoed', i);
        } else push('deny', 'region', 'embargoed_region', i);
      } else if (hit === 'partial') push('review', 'needs_review', 'embargoed_subdivision', i);
    }
    // 4d. Signals that disagree (the request's country alone is not a disagreement: travel and VPNs are common).
    if (new Set(nonIp.map((s) => s.country)).size > 1 && rules.signals.onMismatch !== 'allow') {
      push(rules.signals.onMismatch, rules.signals.onMismatch === 'deny' ? 'region' : 'needs_review', 'signal_mismatch', i);
    }
    // 4e. The declared country changed in a way that needs a person to look.
    if (pf.declaredChanged === true) push('review', 'needs_review', 'declared_changed', i);
    // 4f. Names against the lists.
    screenName(party, signals, i);
    // 4g. Wallet addresses against the lists and the table's own addresses.
    for (const a of parties[i].walletAddresses) {
      if (!a.address) continue;
      if (extraAddresses.has(a.address)) {
        push('deny', 'region', 'address_listed', i);
        matched.push({ list: 'rules', entryId: 'extra_address', score: 1 });
      }
      for (const index of usable) {
        for (const entry of index.byAddress.get(a.address) ?? []) {
          push('deny', 'region', 'address_listed', i);
          matched.push({ list: index.listKey, entryId: entry.id, score: 1 });
        }
      }
    }
  });
  // 5. Vendor regions (E125): the buyer's every country signal, the request's included, must be one the vendor serves.
  const vendorRule = vendor && Object.prototype.hasOwnProperty.call(rules.vendorRegions, vendor) ? rules.vendorRegions[vendor] : null;
  if (vendorRule) {
    typed.forEach((party, i) => {
      if (party.role !== 'buyer') return;
      const signals = parties[i].signals;
      if (signals.length === 0) {
        const isActor = !request.actorUserId || party.userId === request.actorUserId;
        push('deny', isActor ? 'needs_country' : 'unavailable', 'vendor_country_missing', i);
      } else if (signals.some((s) => !vendorRule.allow.includes(s.country))) push('deny', 'model_region', 'vendor_region', i);
    });
  }

  // 6. Export rules, by the GPU's class (a GPU the table does not classify, or none named, is `unknown`, treated like
  // `advanced`). A country the rule needs and cannot get is never a pass: a missing hand-over country, or a company
  // without a known headquarters (its card and Connect countries are compared instead), is at least a review.
  const exportKind = item.kind === 'compute_rent' || item.kind === 'compute_per_token' || item.kind === 'hardware_sale' ? item.kind : null;
  if (exportKind) {
    gpuClass = gpuModel && Object.prototype.hasOwnProperty.call(rules.gpuExportClass, gpuModel) ? rules.gpuExportClass[gpuModel] : 'unknown';
    const shipTo = country(item.shipToCountry);
    for (const rule of rules.exportRules) {
      if (rule.itemKind !== exportKind || !rule.exportClasses.includes(gpuClass) || rule.action === 'allow') continue;
      typed.forEach((party, i) => {
        if (party.role !== rule.party.role) return;
        const signals = parties[i].signals;
        const nonIp = signals.filter((s) => s.trust !== 'ip').map((s) => s.country);
        let countries: string[];
        let missing: string | null = null;
        if (rule.party.signal === 'ship_to') {
          countries = shipTo ? [shipTo] : [];
          if (!shipTo) missing = 'export_ship_to_missing';
        } else if (rule.party.signal === 'any') countries = signals.map((s) => s.country);
        else if (party.partyType === 'company') {
          const hq = signals.filter((s) => s.source === 'hq' || s.source === 'kyc').map((s) => s.country);
          countries = hq.length > 0 ? hq : nonIp;
          if (hq.length === 0) missing = 'export_company_hq_missing';
        } else countries = nonIp;
        if (countries.some((c) => rule.party.countries.includes(c))) {
          push(rule.action, rule.action === 'deny' ? 'export' : 'needs_review', `export_${rule.action}`, i);
        } else if (missing) push('review', 'needs_review', missing, i);
      });
    }
  }
  return finish();

  function screenName(party: CounterpartyPartyV1, signals: CounterpartySignalV1[], i: number): void {
    const name = normalizeCounterpartyNameV1(party.screeningName);
    if (!name || !rules) return;
    const countries = new Set(signals.map((s) => s.country));
    const dob = typeof party.screeningBirthDate === 'string' && DAY.test(party.screeningBirthDate) ? party.screeningBirthDate : null;
    const threshold = rules.match.reviewThreshold;
    const nameTokens = new Set(tokensOf(name));
    const tokens = [...nameTokens].slice(0, COUNTERPARTY_NAME_LOOKUP_TOKENS_V1);
    for (const index of usable) {
      const exact = new Set<CounterpartyListEntryV1>();
      for (const entry of index.byName.get(name) ?? []) {
        exact.add(entry);
        const countryHit = entry.countries.some((c) => countries.has(c));
        const strong = party.partyType === 'company' ? countryHit : countryHit || birthDateHit(entry, dob);
        push(strong ? 'deny' : 'review', strong ? 'region' : 'needs_review', strong ? 'list_match' : 'list_name_exact', i);
        matched.push({ list: index.listKey, entryId: entry.id, score: 1 });
      }
      const seen = new Set<CounterpartyListEntryV1>();
      for (const token of tokens) {
        for (const candidate of index.byToken.get(token) ?? []) {
          if (exact.has(candidate.entry) || seen.has(candidate.entry)) continue;
          const score = tokenSimilarity(nameTokens, candidate.tokens);
          if (score >= threshold) {
            seen.add(candidate.entry);
            push('review', 'needs_review', 'list_name_similar', i);
            matched.push({ list: index.listKey, entryId: candidate.entry.id, score: Math.round(score * 1000) / 1000 });
          }
        }
      }
    }
  }
}

/**
 * `COUNTERPARTY_OBSERVE_TRADES` (comma separated): the test-mode trades that are only recorded, not stopped. `*` and
 * names that are not trades are dropped (`ignored` says which), so a typo or a wildcard means enforced, never open.
 */
export function parseCounterpartyObserveTradesV1(raw: string | undefined): { trades: CounterpartyTradeKindV1[]; ignored: string[] } {
  const trades: CounterpartyTradeKindV1[] = [];
  const ignored: string[] = [];
  for (const part of (raw ?? '').slice(0, 2000).split(',')) {
    const name = part.trim();
    if (!name) continue;
    if (isCounterpartyTradeKindV1(name)) {
      if (!trades.includes(name)) trades.push(name);
    } else ignored.push(name.slice(0, 64));
  }
  return { trades, ignored };
}

// ── what people see (gate8-design 6) ────────────────────────────────────────────────────────

/** Copy keys for the web and phone copy tables; the texts below are the source the tables take. Never names a list. */
export const COUNTERPARTY_USER_COPY_KEYS_V1: Readonly<Record<Exclude<CounterpartyUserReasonV1, 'none'>, string>> = {
  region: 'counterparty.refused.region',
  model_region: 'counterparty.refused.modelRegion',
  export: 'counterparty.refused.export',
  needs_review: 'counterparty.refused.needsReview',
  needs_country: 'counterparty.refused.needsCountry',
  unavailable: 'counterparty.refused.unavailable',
};
export const COUNTERPARTY_USER_COPY_V1: Readonly<Record<Exclude<CounterpartyUserReasonV1, 'none'>, { zh: string; en: string }>> = {
  region: { zh: '这笔交易暂时不能在你所在的国家或地区进行。', en: "This transaction isn't available in your country or region." },
  model_region: { zh: '这个模型在你所在的地区不提供。你可以换一个开源模型。', en: "This model isn't offered in your region. You can pick an open model instead." },
  export: { zh: '这类算力或设备暂时不能提供给你所在的地区或你的公司。', en: "This kind of compute or hardware can't be provided to your region or company right now." },
  needs_review: { zh: '这笔交易要人工核对，一般一个工作日内有结果。核对期间不会扣款。', en: "This needs a manual check, usually within one business day. You won't be charged while we check." },
  needs_country: {
    zh: '请先告诉我们你所在的国家或地区（公司请填总部所在地），只用于合规核对。',
    en: "Please tell us your country or region (for a company, where it's headquartered). We use it only for compliance checks.",
  },
  unavailable: { zh: '合规核对暂时不可用，请稍后再试。', en: 'Compliance checks are unavailable right now. Please try again later.' },
};

/** The one error body every refusing trade answers with (HTTP 403). */
export interface CounterpartyRefusalBodyV1 {
  code: typeof COUNTERPARTY_REFUSAL_CODE_V1;
  reason: Exclude<CounterpartyUserReasonV1, 'none'>;
  checkRef: string;
  message: string;
}
export function counterpartyRefusalBodyV1(decision: Pick<CounterpartyDecisionV1, 'userReason' | 'checkRef'>): CounterpartyRefusalBodyV1 {
  const reason = decision.userReason === 'none' || !oneOf(decision.userReason, COUNTERPARTY_USER_REASONS_V1) ? 'unavailable' : decision.userReason;
  return { code: COUNTERPARTY_REFUSAL_CODE_V1, reason, checkRef: decision.checkRef, message: COUNTERPARTY_USER_COPY_V1[reason].en };
}

// ── the person's own answers (GET / PUT /counterparty/me) ───────────────────────────────────

export const COUNTERPARTY_DECLARE_PER_DAY_V1 = 3;
export const COUNTERPARTY_DECLARED_HISTORY_MAX_V1 = 20;
export interface CounterpartyMeViewV1 {
  schemaVersion: 1;
  partyType: 'person' | 'company' | null;
  residenceCountry: string | null;
  hqCountry: string | null;
  declaredAt: string | null;
}
export interface CounterpartyMeInputV1 {
  partyType: 'person' | 'company';
  /** A person: where they live. A company: may be null. */
  residenceCountry: string | null;
  /** A company: where it is headquartered (required). A person: must be null. */
  hqCountry: string | null;
}
export function decodeCounterpartyMeInputV1(raw: unknown): CounterpartyMeInputV1 | null {
  if (!isObj(raw) || !hasOnly(raw, ['partyType'], ['residenceCountry', 'hqCountry'])) return null;
  if (!oneOf(raw.partyType, ['person', 'company'] as const)) return null;
  const residence = raw.residenceCountry === undefined || raw.residenceCountry === null ? null : typeof raw.residenceCountry === 'string' && COUNTRY.test(raw.residenceCountry) ? raw.residenceCountry : undefined;
  const hq = raw.hqCountry === undefined || raw.hqCountry === null ? null : typeof raw.hqCountry === 'string' && COUNTRY.test(raw.hqCountry) ? raw.hqCountry : undefined;
  if (residence === undefined || hq === undefined) return null;
  if (raw.partyType === 'person' && (residence === null || hq !== null)) return null;
  if (raw.partyType === 'company' && hq === null) return null;
  return { partyType: raw.partyType, residenceCountry: residence, hqCountry: hq };
}

// ── tickets (gate8-design 2.1: the money exits require one) ─────────────────────────────────

/** Issued only by `check()`, in process: 10 minutes, one use, bound to the trade and the paying account. */
export interface CounterpartyTicketV1 {
  ticketRef: string;
  trade: CounterpartyTradeKindV1;
  userId: string | null;
  /** `off`: the gate is switched off; `assertTicket` lets it through (behaviour unchanged). */
  mode: 'off' | 'enforced' | 'observed';
  checkRef: string | null;
  expiresAtMs: number;
}
export const COUNTERPARTY_TICKET_TTL_MS_V1 = 10 * 60_000;

// ── admin (read only for the table; reviews) ────────────────────────────────────────────────

export const COUNTERPARTY_REVIEW_DECISIONS_V1 = ['clear', 'confirm'] as const;
export type CounterpartyReviewDecisionV1 = (typeof COUNTERPARTY_REVIEW_DECISIONS_V1)[number];
export const COUNTERPARTY_REVIEW_STATUSES_V1 = ['none', 'pending', 'cleared', 'confirmed'] as const;
export type CounterpartyReviewStatusV1 = (typeof COUNTERPARTY_REVIEW_STATUSES_V1)[number];
/** Days a manual clear lasts (and only under the same rule and list versions). */
export const COUNTERPARTY_CLEAR_DAYS_V1 = 90;
