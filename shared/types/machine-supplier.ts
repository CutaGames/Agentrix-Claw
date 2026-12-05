/**
 * Machine economy stage 1, block C (`release-1203/me-design/stage1-design.md` 2.5, 9.3): the contract of company and data
 * centre self listing that the backend, the web supplier console and the admin pages share.
 *
 * - A signed-in person applies once (`MachineSupplierApplyInputV1`); the answer carries the domain token in clear text once,
 *   the server keeps only its SHA-256. The token goes in `https://<domain>/.well-known/agentrix-supplier.txt` or in a DNS
 *   TXT record `agentrix-supplier=<token>`.
 * - The verified unit is the host, never a "registrable domain": a public suffix or a shared hosting suffix (anyone can put
 *   a file under `*.github.io`) is refused (`machineSupplierDomainOfV1`).
 * - Changing the website domain, the feed choice, the name, the kind or the country sends the supplier back to `pending` and
 *   takes its listings out of the public index at once; an admin has to approve it again.
 * - Listings (`MachineSupplierOfferInputV1`) are `MachineOfferV1` without the fields we generate, plus the supplier's own id
 *   and the link on its verified host. The same shape is the offers feed file (`/.well-known/agentrix-offers.json`, block B).
 *
 * No money field anywhere: stage 1 lists and compares, nothing is sold here.
 */
import { deviceAssetsShapeV1 } from './device-assets';
import {
  MACHINE_COUNTRY_PATTERN_V1,
  MACHINE_MARKET_LIMITS_V1,
  MACHINE_OFFER_REF_PATTERN_V1,
  MACHINE_PUBLIC_SUFFIX_DENY_V1,
  MACHINE_SUPPLIER_DNS_TXT_PREFIX_V1,
  MACHINE_SUPPLIER_REF_PATTERN_V1,
  MACHINE_SUPPLIER_TOKEN_FILE_PATH_V1,
  decodeMachineOfferV1,
  machineGpuIdOfV1,
  machineMarketOpenPathV1,
  machineOfferRedirectHrefV1,
  machineOpenModelIdOfV1,
  type MachineMarketDecodeResultV1,
  type MachineOfferAvailabilityV1,
  type MachineOfferModeV1,
  type MachinePriceV1,
  type MachineSpecV1,
} from './machine-market';

const S = deviceAssetsShapeV1;
type Check = (value: unknown) => boolean;

export const MACHINE_SUPPLIER_KINDS_V1 = ['company', 'datacenter'] as const;
export type MachineSupplierKindV1 = (typeof MACHINE_SUPPLIER_KINDS_V1)[number];
export const MACHINE_SUPPLIER_STATUSES_V1 = ['pending', 'approved', 'suspended', 'withdrawn'] as const;
export type MachineSupplierStatusV1 = (typeof MACHINE_SUPPLIER_STATUSES_V1)[number];
/** What an admin decides; `reject` ends an application (`withdrawn`), `suspend` pauses an approved supplier. */
export const MACHINE_SUPPLIER_DECISIONS_V1 = ['approve', 'reject', 'suspend'] as const;
export type MachineSupplierDecisionV1 = (typeof MACHINE_SUPPLIER_DECISIONS_V1)[number];
export const MACHINE_SUPPLIER_DECISION_STATUS_V1: Readonly<Record<MachineSupplierDecisionV1, MachineSupplierStatusV1>> = {
  approve: 'approved',
  reject: 'withdrawn',
  suspend: 'suspended',
};

export const MACHINE_SUPPLIER_LIMITS_V1 = {
  displayNameMax: 60,
  websiteDomainMax: 120,
  introMax: 200,
  reasonMax: 200,
  /** The index keeps `<supplierRef>:<externalId>` in a 128-character column (37 + 80 fits). */
  externalIdMax: 80,
  adminListDefault: 20,
  adminListMax: 50,
  /** Domain checks per supplier a minute (each one may reach out to the supplier's host). */
  domainChecksPerMinute: 5,
} as const;

/**
 * Shared hosting and dynamic DNS suffixes where anyone can get a host of their own, taken by hand from the private section
 * of the public suffix list and common hosting services (12-05; reviewed by a person at approval too). A domain equal to
 * one of these, or under one, is never a supplier domain. Together with `MACHINE_PUBLIC_SUFFIX_DENY_V1` (a suffix itself,
 * such as `co.uk`, is refused; a domain under it, such as `example.co.uk`, is fine).
 */
export const MACHINE_SUPPLIER_SHARED_HOSTING_SUFFIXES_V1: readonly string[] = [
  'github.io',
  'githubusercontent.com',
  'gitlab.io',
  'bitbucket.io',
  'pages.dev',
  'workers.dev',
  'r2.dev',
  'vercel.app',
  'now.sh',
  'netlify.app',
  'herokuapp.com',
  'firebaseapp.com',
  'web.app',
  'appspot.com',
  'azurewebsites.net',
  'azurestaticapps.net',
  'cloudapp.net',
  'cloudfront.net',
  'amazonaws.com',
  'elasticbeanstalk.com',
  'blogspot.com',
  'wordpress.com',
  'wixsite.com',
  'myshopify.com',
  'onrender.com',
  'fly.dev',
  'glitch.me',
  'repl.co',
  'replit.dev',
  'surge.sh',
  'ngrok.io',
  'ngrok.app',
  'ngrok-free.app',
  'trycloudflare.com',
  'deno.dev',
  'readthedocs.io',
  'gitbook.io',
  'notion.site',
  'webflow.io',
  'duckdns.org',
  'ddns.net',
  'no-ip.org',
  // 12-05 review: object storage, serverless and app platforms
  'core.windows.net',
  'azureedge.net',
  'azurefd.net',
  'run.app',
  'cloudfunctions.net',
  'ondigitalocean.app',
  'railway.app',
  'streamlit.app',
  'hf.space',
  'dynu.net',
];

/** Top-level names that are never on the public internet. */
const NON_PUBLIC_TLDS = new Set(['local', 'localhost', 'internal', 'intranet', 'lan', 'home', 'corp', 'test', 'example', 'invalid', 'arpa', 'onion', 'localdomain']);
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

/**
 * The supplier's website domain as the host we verify: lower case, no trailing dot, a plain DNS name of at most 120
 * characters with a real top-level name, or `null`. Refused: a scheme, a path, a port, a user, an IP address, a name that
 * is not on the public internet, a public suffix itself, and anything equal to or under a shared hosting suffix.
 */
export function machineSupplierDomainOfV1(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const host = raw.trim().toLowerCase().replace(/\.$/, '');
  if (host.length === 0 || host.length > MACHINE_SUPPLIER_LIMITS_V1.websiteDomainMax || !HOST.test(host)) return null;
  const labels = host.split('.');
  const tld = labels[labels.length - 1];
  if (!TLD.test(tld) || NON_PUBLIC_TLDS.has(tld)) return null;
  if (MACHINE_PUBLIC_SUFFIX_DENY_V1.includes(host)) return null;
  if (MACHINE_SUPPLIER_SHARED_HOSTING_SUFFIXES_V1.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return null;
  // The link rule must accept this host as a verified host (it refuses public suffixes and anything that is not a plain name).
  return machineOfferRedirectHrefV1(`https://${host}/`, host) === null ? null : host;
}

// ── inputs ────────────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
/** One trimmed line of 1..max characters, no control characters. */
const line = (max: number): Check => (v) => typeof v === 'string' && v.length >= 1 && v.length <= max && !CONTROL.test(v) && v.trim() === v;
const domain: Check = (v) => machineSupplierDomainOfV1(v) !== null;
const L = MACHINE_SUPPLIER_LIMITS_V1;

export interface MachineSupplierApplyInputV1 {
  displayName: string;
  /** A host such as `gpu.example.com` (no scheme, no path); stored in lower case. */
  websiteDomain: string;
  /** ISO 3166-1 alpha-2 of where it is registered. */
  country: string;
  kind: MachineSupplierKindV1;
  intro: string;
  /** Whether we fetch its offers file every 6 hours (default false). */
  feedEnabled?: boolean;
}

export interface MachineSupplierUpdateInputV1 {
  displayName?: string;
  websiteDomain?: string;
  country?: string;
  kind?: MachineSupplierKindV1;
  intro?: string;
  feedEnabled?: boolean;
  /** A new domain token (the old one stops working; the domain has to be checked again). */
  rotateToken?: true;
}

const PROFILE: Record<string, Check> = {
  displayName: line(L.displayNameMax),
  websiteDomain: domain,
  country: S.pattern(MACHINE_COUNTRY_PATTERN_V1),
  kind: S.oneOf(MACHINE_SUPPLIER_KINDS_V1),
  intro: line(L.introMax),
};

/** `POST /machine-market/suppliers`. A domain that cannot be verified is the field `websiteDomain`. */
export function decodeMachineSupplierApplyV1(body: unknown): MachineMarketDecodeResultV1<MachineSupplierApplyInputV1> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, PROFILE, { feedEnabled: S.bool });
  if (field !== null) return { ok: false, field };
  return {
    ok: true,
    value: {
      displayName: body.displayName as string,
      websiteDomain: machineSupplierDomainOfV1(body.websiteDomain) as string,
      country: body.country as string,
      kind: body.kind as MachineSupplierKindV1,
      intro: body.intro as string,
      feedEnabled: body.feedEnabled === true,
    },
  };
}

/** `PATCH /machine-market/suppliers/me`: at least one key, the same rules as applying. */
export function decodeMachineSupplierUpdateV1(body: unknown): MachineMarketDecodeResultV1<MachineSupplierUpdateInputV1> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, {}, { ...PROFILE, feedEnabled: S.bool, rotateToken: S.literal(true) });
  if (field !== null) return { ok: false, field };
  if (Object.keys(body).length === 0) return { ok: false, field: '$' };
  const value: MachineSupplierUpdateInputV1 = {};
  if (body.displayName !== undefined) value.displayName = body.displayName as string;
  if (body.websiteDomain !== undefined) value.websiteDomain = machineSupplierDomainOfV1(body.websiteDomain) as string;
  if (body.country !== undefined) value.country = body.country as string;
  if (body.kind !== undefined) value.kind = body.kind as MachineSupplierKindV1;
  if (body.intro !== undefined) value.intro = body.intro as string;
  if (body.feedEnabled !== undefined) value.feedEnabled = body.feedEnabled as boolean;
  if (body.rotateToken === true) value.rotateToken = true;
  return { ok: true, value };
}

export interface MachineSupplierDecisionInputV1 {
  decision: MachineSupplierDecisionV1;
  /** Why, 1–200 characters; kept as the review note. */
  reason: string;
}
/** `POST /machine-market/admin/suppliers/:supplierRef/decision`. */
export function decodeMachineSupplierDecisionV1(body: unknown): MachineMarketDecodeResultV1<MachineSupplierDecisionInputV1> {
  if (!S.isRecord(body)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(body, { decision: S.oneOf(MACHINE_SUPPLIER_DECISIONS_V1), reason: line(L.reasonMax) });
  if (field !== null) return { ok: false, field };
  return { ok: true, value: { decision: body.decision as MachineSupplierDecisionV1, reason: body.reason as string } };
}

// ── listings ──────────────────────────────────────────────────────────────────────────────────

/** A supplier's own id for one listing (form and offers file alike): the only rule for it; the index stores `<supplierRef>:<id>`. */
export const MACHINE_SUPPLIER_EXTERNAL_ID_PATTERN_V1 = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const EXTERNAL_ID = MACHINE_SUPPLIER_EXTERNAL_ID_PATTERN_V1;

/** One listing as a supplier sends it (the console form or its offers file). */
export interface MachineSupplierOfferInputV1 {
  /** The supplier's own id for it, unique within its listings. */
  externalId: string;
  mode: MachineOfferModeV1;
  modelId: string | null;
  title: string;
  spec: MachineSpecV1;
  price: MachinePriceV1;
  availability: MachineOfferAvailabilityV1;
  /** Where "open" leads: `https:` on the verified host or a subdomain of it (stored normalised, never sent to clients). */
  url: string;
}

const OFFER_INPUT_KEYS: Record<string, Check> = {
  externalId: S.pattern(EXTERNAL_ID),
  mode: () => true,
  modelId: () => true,
  title: () => true,
  spec: () => true,
  price: () => true,
  availability: () => true,
  url: (v) => typeof v === 'string',
};
/** Stand-ins for the fields we generate, so the listing goes through the one offer decoder (`decodeMachineOfferV1`). */
const PLACEHOLDER_REF = `mof_${'0'.repeat(32)}`;
const PLACEHOLDER = {
  offerRef: PLACEHOLDER_REF,
  origin: 'business',
  sourceKey: 'business',
  sourceName: 'business',
  modelVendor: 'other',
  assurance: 'domain_verified',
  fetchedAt: '2000-01-01T00:00:00.000Z',
  staleAt: '2000-01-02T00:00:00.000Z',
  openPath: machineMarketOpenPathV1(PLACEHOLDER_REF),
} as const;

export type MachineSupplierOfferDecodeResultV1 =
  | { ok: true; value: MachineSupplierOfferInputV1 }
  | { ok: false; field: string; code: 'invalid_input' | 'offer_url_not_allowed' };

/**
 * One listing for the supplier whose verified host is `verifiedHost`: exactly the listed keys; mode, model, title, spec,
 * price and availability by the same rules as a public offer (`decodeMachineOfferV1`); the link by the one link rule
 * (`machineOfferRedirectHrefV1`), returned normalised. The catalogs too, the same way the public index takes a business
 * listing: a GPU must be one of the GPU catalog (its id or a known spelling; rent and sale need one), a model one of the open
 * model catalog (a closed vendor model cannot be resold here); both come back as catalog ids.
 */
export function decodeMachineSupplierOfferV1(body: unknown, verifiedHost: string): MachineSupplierOfferDecodeResultV1 {
  if (!S.isRecord(body)) return { ok: false, field: '$', code: 'invalid_input' };
  const field = S.exactKeysFailure(body, OFFER_INPUT_KEYS);
  if (field !== null) return { ok: false, field, code: 'invalid_input' };
  const { externalId, url, ...rest } = body;
  const decoded = decodeMachineOfferV1({ ...PLACEHOLDER, ...rest });
  if (decoded.ok === false) return { ok: false, field: decoded.field, code: 'invalid_input' };
  const offer = decoded.value;
  const gpuModel = offer.spec.gpuModel === null ? null : machineGpuIdOfV1(offer.spec.gpuModel);
  if (offer.spec.gpuModel !== null && gpuModel === null) return { ok: false, field: 'spec.gpuModel', code: 'invalid_input' };
  if (offer.mode !== 'per_token' && gpuModel === null) return { ok: false, field: 'spec.gpuModel', code: 'invalid_input' };
  const modelId = offer.modelId === null ? null : machineOpenModelIdOfV1(offer.modelId);
  if (offer.modelId !== null && modelId === null) return { ok: false, field: 'modelId', code: 'invalid_input' };
  const href = machineOfferRedirectHrefV1(url, verifiedHost);
  if (href === null) return { ok: false, field: 'url', code: 'offer_url_not_allowed' };
  return {
    ok: true,
    value: { externalId: externalId as string, mode: offer.mode, modelId, title: offer.title, spec: { ...offer.spec, gpuModel }, price: offer.price, availability: offer.availability, url: href },
  };
}

export type MachineSupplierOffersBatchResultV1 =
  | { ok: true; value: MachineSupplierOfferInputV1[] }
  | { ok: false; field: string; code: 'invalid_input' | 'offer_url_not_allowed' | 'offers_limit' };

/**
 * `PUT /machine-market/suppliers/me/offers` body `{ offers: [...] }`: at most 50, ids unique, every one valid, or none is
 * taken. The offers file `https://<verified host>/.well-known/agentrix-offers.json` is exactly this body too, read with
 * this same decoder (one rule for the form and the file).
 */
export function decodeMachineSupplierOffersBatchV1(body: unknown, verifiedHost: string): MachineSupplierOffersBatchResultV1 {
  if (!S.isRecord(body)) return { ok: false, field: '$', code: 'invalid_input' };
  const field = S.exactKeysFailure(body, { offers: Array.isArray });
  if (field !== null) return { ok: false, field, code: 'invalid_input' };
  const raw = body.offers as unknown[];
  if (raw.length > MACHINE_MARKET_LIMITS_V1.supplierOffersMax) return { ok: false, field: 'offers', code: 'offers_limit' };
  const out: MachineSupplierOfferInputV1[] = [];
  const ids = new Set<string>();
  for (const [index, item] of raw.entries()) {
    const decoded = decodeMachineSupplierOfferV1(item, verifiedHost);
    if (decoded.ok === false) return { ok: false, field: `offers[${index}].${decoded.field}`, code: decoded.code };
    if (ids.has(decoded.value.externalId)) return { ok: false, field: `offers[${index}].externalId`, code: 'invalid_input' };
    ids.add(decoded.value.externalId);
    out.push(decoded.value);
  }
  return { ok: true, value: out };
}

// ── answers ───────────────────────────────────────────────────────────────────────────────────

export interface MachineSupplierVerificationV1 {
  /** `/.well-known/agentrix-supplier.txt` on the website domain. */
  tokenFilePath: string;
  /** The TXT record's text starts with this, followed by the token. */
  dnsTxtPrefix: string;
  /** The token in clear text, only in the answer that generated it; `null` otherwise (the server keeps its hash only). */
  token: string | null;
}

/** `GET /machine-market/suppliers/me` and the answers of applying, editing and checking the domain. */
export interface MachineSupplierViewV1 {
  schemaVersion: 1;
  supplierRef: string;
  displayName: string;
  websiteDomain: string;
  country: string;
  kind: MachineSupplierKindV1;
  intro: string;
  status: MachineSupplierStatusV1;
  feedEnabled: boolean;
  domainVerified: boolean;
  domainVerifiedAt: string | null;
  /** The admin's reason for the last decision. */
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  verification: MachineSupplierVerificationV1;
}

export const MACHINE_SUPPLIER_VERIFICATION_V1 = { tokenFilePath: MACHINE_SUPPLIER_TOKEN_FILE_PATH_V1, dnsTxtPrefix: MACHINE_SUPPLIER_DNS_TXT_PREFIX_V1 } as const;

const TOKEN = /^[0-9a-f]{64}$/;
const VIEW_KEYS: Record<string, Check> = {
  schemaVersion: S.literal(1),
  supplierRef: S.pattern(MACHINE_SUPPLIER_REF_PATTERN_V1),
  displayName: line(L.displayNameMax),
  websiteDomain: domain,
  country: S.pattern(MACHINE_COUNTRY_PATTERN_V1),
  kind: S.oneOf(MACHINE_SUPPLIER_KINDS_V1),
  intro: line(L.introMax),
  status: S.oneOf(MACHINE_SUPPLIER_STATUSES_V1),
  feedEnabled: S.bool,
  domainVerified: S.bool,
  domainVerifiedAt: S.nullable(S.isoTime),
  reviewNote: S.nullable(line(L.reasonMax)),
  reviewedAt: S.nullable(S.isoTime),
  createdAt: S.isoTime,
  updatedAt: S.isoTime,
  verification: S.object({ tokenFilePath: S.literal(MACHINE_SUPPLIER_TOKEN_FILE_PATH_V1), dnsTxtPrefix: S.literal(MACHINE_SUPPLIER_DNS_TXT_PREFIX_V1), token: S.nullable(S.pattern(TOKEN)) }),
};
export function decodeMachineSupplierViewV1(body: unknown): MachineMarketDecodeResultV1<MachineSupplierViewV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, VIEW_KEYS);
  if (field !== null) return { ok: false, field };
  if ((value.domainVerifiedAt !== null) !== (value.domainVerified === true)) return { ok: false, field: 'domainVerified' };
  return { ok: true, value: value as unknown as MachineSupplierViewV1 };
}

/** One row of the admin review list: the supplier's own profile and state, no owner account. */
export type MachineSupplierAdminItemV1 = Omit<MachineSupplierViewV1, 'schemaVersion' | 'verification'>;
export interface MachineSupplierAdminListV1 {
  schemaVersion: 1;
  items: MachineSupplierAdminItemV1[];
}
const ADMIN_ITEM: Check = S.object(Object.fromEntries(Object.entries(VIEW_KEYS).filter(([key]) => key !== 'schemaVersion' && key !== 'verification')));
export function decodeMachineSupplierAdminListV1(body: unknown): MachineMarketDecodeResultV1<MachineSupplierAdminListV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, { schemaVersion: S.literal(1), items: S.arrayOf(ADMIN_ITEM, L.adminListMax) });
  if (field !== null) return { ok: false, field };
  return { ok: true, value: value as unknown as MachineSupplierAdminListV1 };
}

/** `PUT /machine-market/suppliers/me/offers` answer: how many listings are now in the public index. */
export interface MachineSupplierOffersAnswerV1 {
  schemaVersion: 1;
  written: number;
}

/** One of the supplier's own listings as it is in the index now, in the form's own shape (so the form can be filled in). */
export interface MachineSupplierOwnOfferV1 {
  offerRef: string;
  /** Shown in the public list now (the supplier approved with a verified domain); `false`: kept, but not shown. */
  live: boolean;
  /** When it stops being shown unless it is sent again (the form) or the offers file is read again. */
  staleAt: string;
  offer: MachineSupplierOfferInputV1;
}

/**
 * `GET /machine-market/suppliers/me/offers`: the signed-in supplier's own listings that have not expired (public or kept
 * while not public), at most 50, by `externalId`. Only ever the caller's own; nobody else's supplier can be named.
 */
export interface MachineSupplierOwnOffersV1 {
  schemaVersion: 1;
  offers: MachineSupplierOwnOfferV1[];
}

const OWN_OFFER_KEYS: Record<string, Check> = {
  offerRef: S.pattern(MACHINE_OFFER_REF_PATTERN_V1),
  live: S.bool,
  staleAt: S.isoTime,
  offer: S.isRecord,
};

/**
 * Reads the answer of `GET /machine-market/suppliers/me/offers` for the supplier whose verified host is `verifiedHost`:
 * every listing by the form's own rule (`decodeMachineSupplierOfferV1`, links on that host), refs and ids unique.
 */
export function decodeMachineSupplierOwnOffersV1(body: unknown, verifiedHost: string): MachineMarketDecodeResultV1<MachineSupplierOwnOffersV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, { schemaVersion: S.literal(1), offers: Array.isArray });
  if (field !== null) return { ok: false, field };
  const raw = value.offers as unknown[];
  if (raw.length > MACHINE_MARKET_LIMITS_V1.supplierOffersMax) return { ok: false, field: 'offers' };
  const offers: MachineSupplierOwnOfferV1[] = [];
  const refs = new Set<string>();
  const ids = new Set<string>();
  for (const [index, item] of raw.entries()) {
    if (!S.isRecord(item)) return { ok: false, field: `offers[${index}]` };
    const itemField = S.exactKeysFailure(item, OWN_OFFER_KEYS);
    if (itemField !== null) return { ok: false, field: `offers[${index}].${itemField}` };
    const offer = decodeMachineSupplierOfferV1(item.offer, verifiedHost);
    if (offer.ok === false) return { ok: false, field: `offers[${index}].offer.${offer.field}` };
    const ref = item.offerRef as string;
    if (refs.has(ref) || ids.has(offer.value.externalId)) return { ok: false, field: `offers[${index}]` };
    refs.add(ref);
    ids.add(offer.value.externalId);
    offers.push({ offerRef: ref, live: item.live as boolean, staleAt: item.staleAt as string, offer: offer.value });
  }
  return { ok: true, value: { schemaVersion: 1, offers } };
}
