/**
 * E362 B4「给分享的人回音」: the owner of a twin card sees three numbers for the last 7 days: how many times the card
 * was opened, how many people asked it something, and how many people signed up through it. Numbers only, never who;
 * only the card's owner can read them. Visitors, other accounts and callers without a sign-in get nothing.
 *
 * - Opens (`opens`): the visitor's browser on `/share/agent/<ref>` reports `open` once per browser session per card
 *   (web switch `NEXT_PUBLIC_TWIN_CARD_ECHO_ENABLED`, exactly `1`). The server counts it only while visitors can open
 *   the card, as one row per (Agent, UTC day) whose count only goes up, at most `maxOpensPerDay`; rows older than
 *   `retentionDays` are deleted every night. Nothing about the visitor is sent or stored: no IP address, browser id,
 *   cookie or token. A link preview that does not run the page (a chat app fetching the card) is not an open, and
 *   neither is the owner's phone reading its own card.
 * - People who asked (`askers`): how many different visitor sessions are among the public answers the twin already
 *   keeps for the owner (the questions the owner reads in the review queue), in the same window. Nothing new is
 *   recorded for it, and the session ids never leave the database.
 * - Sign-ups (`signups`): the card's sign-ups from share attribution part 2 (`share-attribution.ts`, E101), every
 *   channel; `null` while that switch (`SHARE_ATTRIBUTION_CLAIMS_ENABLED`) is off, since nothing is counted then.
 *
 * Server switch `TWIN_CARD_ECHO_V1_ENABLED`, exactly `1`, read at call time. Off (the default), both routes answer 404
 * before the sign-in check and before any read, as if they did not exist, and nothing is stored. The phone shows the
 * numbers only when the server returns them.
 */

/** Server switch. */
export const TWIN_CARD_ECHO_FLAG_V1 = 'TWIN_CARD_ECHO_V1_ENABLED';
/** Web switch: the share page reports opens only with it exactly `1`. */
export const TWIN_CARD_ECHO_WEB_FLAG_V1 = 'NEXT_PUBLIC_TWIN_CARD_ECHO_ENABLED';

export const TWIN_CARD_ECHO_ROUTES_V1 = {
  /** Anonymous, no body; 202 `{ success: true, data: { received: true } }`; 404 when off or the card is not open now. */
  open: 'POST /api/v1/public/twin/agents/:agentAccountId/open',
  /** The owner's own sign-in; 200 `{ success: true, data: TwinCardEchoV1 }`; 404 when off, unknown or someone else's Agent. */
  echo: 'GET /api/v1/growth/twin-card-echo?agentAccountId=<uuid>',
} as const;

export const TWIN_CARD_ECHO_LIMITS_V1 = {
  /** Today and the 6 UTC days before it, like the share attribution summary. */
  windowDays: 7,
  /** Per-day open counts are deleted after this many days. */
  retentionDays: 90,
  /** One card's opens stop counting for the day here. */
  maxOpensPerDay: 2000,
} as const;

export interface TwinCardEchoV1 {
  agentAccountId: string;
  windowDays: typeof TWIN_CARD_ECHO_LIMITS_V1.windowDays;
  /** Times the card was opened in the window. */
  opens: number;
  /** Different visitor sessions that asked the twin in the window. */
  askers: number;
  /** New accounts signed up through the card in the window; `null` = sign-ups are not being counted. */
  signups: number | null;
}

const ACCOUNT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Agent account UUID both routes take (the public twin routes' own format). */
export function isTwinCardEchoAgentIdV1(value: unknown): value is string {
  return typeof value === 'string' && ACCOUNT_UUID.test(value);
}

/** Path under `/api` for the open report; null for anything but an account UUID. */
export function twinCardOpenPathV1(agentAccountId: unknown): string | null {
  return isTwinCardEchoAgentIdV1(agentAccountId) ? `/v1/public/twin/agents/${agentAccountId.toLowerCase()}/open` : null;
}

/** Path under `/api` for the owner's read; null for anything but an account UUID. */
export function twinCardEchoPathV1(agentAccountId: unknown): string | null {
  return isTwinCardEchoAgentIdV1(agentAccountId) ? `/v1/growth/twin-card-echo?agentAccountId=${agentAccountId.toLowerCase()}` : null;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Client side: the owner's numbers; anything odd returns null (the block is not shown). Unknown keys are dropped. */
export function decodeTwinCardEchoV1(value: unknown): TwinCardEchoV1 | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!isTwinCardEchoAgentIdV1(record.agentAccountId)) return null;
  if (record.windowDays !== TWIN_CARD_ECHO_LIMITS_V1.windowDays) return null;
  if (!isCount(record.opens) || !isCount(record.askers)) return null;
  const signups = record.signups === null ? null : isCount(record.signups) ? record.signups : undefined;
  if (signups === undefined) return null;
  return {
    agentAccountId: record.agentAccountId,
    windowDays: TWIN_CARD_ECHO_LIMITS_V1.windowDays,
    opens: record.opens,
    askers: record.askers,
    signups,
  };
}
