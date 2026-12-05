/**
 * Machine economy stage 1, block D (`release-1203/me-design/stage1-design.md` 8, 9.3): the answer of the admin source health
 * page `GET /api/machine-market/admin/sources`, shared by the backend and the web admin page.
 *
 * Per source: whether its switch is on, when its terms were read, the last ingest round (counts only, the same drop reasons
 * as the backend's write entry), how many live public listings it has and how many times they were opened in the last 30
 * days. The open counts are "clicks, not de-duplicated": a day's counter per listing and client, never a person or an address.
 *
 * The route is behind the admin login and `machine_market.read` (like the supplier review list); the backend builds it in
 * `machine-market-admin.service.ts` from `MachineOffersIngestService.sourceStats()`, the live listings and the click table.
 */
import { deviceAssetsShapeV1 } from './device-assets';
import {
  MACHINE_OFFER_REF_PATTERN_V1,
  MACHINE_SOURCE_KEYS_V1,
  type MachineMarketDecodeResultV1,
  type MachineSourceKeyV1,
} from './machine-market';

const S = deviceAssetsShapeV1;
type Check = (value: unknown) => boolean;

/** Why the write entry left a listing out: the only list, the backend's `MachineOffersIngestService` counts by it too. */
export const MACHINE_SOURCE_DROP_REASONS_V1 = [
  'currency',
  'gpu_unknown',
  'model_unknown',
  'url_not_allowed',
  'invalid',
  'duplicate',
  'supplier_not_approved',
  'offers_limit',
] as const;
export type MachineSourceDropReasonV1 = (typeof MACHINE_SOURCE_DROP_REASONS_V1)[number];

export const MACHINE_MARKET_ADMIN_CLICK_WINDOW_DAYS_V1 = 30 as const;
export const MACHINE_MARKET_ADMIN_TOP_OFFERS_MAX_V1 = 50;
const COUNT_MAX = 1_000_000_000;

/** The last ingest round of one source. */
export interface MachineMarketAdminSourceRunV1 {
  at: string;
  created: number;
  updated: number;
  removed: number;
  dropped: Record<MachineSourceDropReasonV1, number>;
}

export interface MachineMarketAdminSourceV1 {
  sourceKey: MachineSourceKeyV1;
  /** What the public pages show as the source (≤ 40). */
  sourceName: string;
  /** The source's own switch at run time (behind the master switch). */
  switchOn: boolean;
  /** `YYYY-MM-DD` the terms were read; `null` means the source never runs. */
  termsCheckedAt: string | null;
  /** An `https:` link to the terms that were read; `null` for our own sources. */
  termsUrl: string | null;
  /** `null` before the first round since the process started. */
  lastRun: MachineMarketAdminSourceRunV1 | null;
  lastSuccessAt: string | null;
  /** Live public listings now (not stale; business ones only of approved, verified suppliers). */
  liveOffers: number;
  /** "Open on their site" in the last 30 days (UTC days), not de-duplicated. */
  clicks30d: number;
}

/** One listing's opens in the last 30 days (the most opened first). */
export interface MachineMarketAdminOfferClicksV1 {
  offerRef: string;
  sourceKey: MachineSourceKeyV1;
  title: string;
  clicks30d: number;
}

export interface MachineMarketAdminSourcesV1 {
  schemaVersion: 1;
  windowDays: typeof MACHINE_MARKET_ADMIN_CLICK_WINDOW_DAYS_V1;
  /** Each source of `MACHINE_SOURCE_KEYS_V1` exactly once. */
  sources: MachineMarketAdminSourceV1[];
  topOffers: MachineMarketAdminOfferClicksV1[];
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const line = (max: number): Check => (v) => typeof v === 'string' && v.length >= 1 && v.length <= max && !CONTROL.test(v) && v.trim() === v;
const count: Check = S.int(0, COUNT_MAX);
const DROPPED: Check = S.object(Object.fromEntries(MACHINE_SOURCE_DROP_REASONS_V1.map((reason) => [reason, count])));
const RUN: Check = S.object({ at: S.isoTime, created: count, updated: count, removed: count, dropped: DROPPED });
const SOURCE: Check = S.object({
  sourceKey: S.oneOf(MACHINE_SOURCE_KEYS_V1),
  sourceName: line(40),
  switchOn: S.bool,
  termsCheckedAt: S.nullable(S.isoDate),
  termsUrl: S.nullable((v) => typeof v === 'string' && v.length <= 500 && /^https:\/\/[^\s@\\]+$/.test(v)),
  lastRun: S.nullable(RUN),
  lastSuccessAt: S.nullable(S.isoTime),
  liveOffers: count,
  clicks30d: count,
});
const OFFER_CLICKS: Check = S.object({
  offerRef: S.pattern(MACHINE_OFFER_REF_PATTERN_V1),
  sourceKey: S.oneOf(MACHINE_SOURCE_KEYS_V1),
  title: line(80),
  clicks30d: count,
});

/** `GET /machine-market/admin/sources`. Every source exactly once; a key that is not listed makes it unreadable. */
export function decodeMachineMarketAdminSourcesV1(body: unknown): MachineMarketDecodeResultV1<MachineMarketAdminSourcesV1> {
  const value = S.unwrap(body);
  if (!S.isRecord(value)) return { ok: false, field: '$' };
  const field = S.exactKeysFailure(value, {
    schemaVersion: S.literal(1),
    windowDays: S.literal(MACHINE_MARKET_ADMIN_CLICK_WINDOW_DAYS_V1),
    sources: S.arrayOf(SOURCE, MACHINE_SOURCE_KEYS_V1.length),
    topOffers: S.arrayOf(OFFER_CLICKS, MACHINE_MARKET_ADMIN_TOP_OFFERS_MAX_V1),
  });
  if (field !== null) return { ok: false, field };
  const list = value as unknown as MachineMarketAdminSourcesV1;
  const keys = list.sources.map((source) => source.sourceKey);
  if (keys.length !== MACHINE_SOURCE_KEYS_V1.length || new Set(keys).size !== keys.length) return { ok: false, field: 'sources' };
  if (new Set(list.topOffers.map((offer) => offer.offerRef)).size !== list.topOffers.length) return { ok: false, field: 'topOffers' };
  return { ok: true, value: list };
}
