/**
 * twinCard — 分身 → 分身名片 on the phone (M4-c; product doc 5.3 / 5.4 / 5.7
 * M4 "先上名片、分享、公开状态与急停").
 *
 * Reads:
 *   GET /v1/agents/:agentId/twin                 owner projection (does a twin exist?)
 *   GET /v1/public/twin/agents/:agentId          what a visitor sees (anonymous: no bearer token)
 * Both are validated with the shared decoders (`shared/types/digital-twin*.ts`),
 * the same ones Web uses, so the phone never renders a shape Web would refuse.
 *
 * Sharing: only the canonical public page `/share/agent/<accountId>` and
 * only while the public projection says `available`. That link already
 * exists and is already public, so sharing it changes nothing about what is
 * visible (D16). The phone never builds a card snapshot into a link (the
 * passport's `?c=` form) and never publishes; both stay on Web.
 */
import { decodeDigitalTwinProjectionV1 } from '../../shared/types/digital-twin';
import {
  DIGITAL_TWIN_AI_DISCLOSURE_V1,
  decodeDigitalTwinPublicProjectionV1,
  type DigitalTwinPublicStateV1,
} from '../../shared/types/digital-twin-public';
import { APP_URL } from '../config/env';
import { withShareAttributionV0 } from '../../shared/types/share-attribution';
import type { MobileReadState } from './mobileReadState';
import {
  TWIN_STATUS_CAPABILITY,
  getTwinJson,
  isSafeTwinAgentId,
  readTwinShareRoute,
  resolveTwinTransport,
  type TwinStatusTransportInput,
} from './twinStatus';

const ACCOUNT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TWIN_CARD_LIST_MAX = 8;

export function twinProjectionPath(agentAccountId: string): string {
  return `/v1/agents/${encodeURIComponent(agentAccountId)}/twin`;
}

export function publicTwinPath(agentAccountId: string): string {
  return `/v1/public/twin/agents/${encodeURIComponent(agentAccountId)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function httpFailure(status: number, body: unknown): Exclude<MobileReadState<never>, { kind: 'ready' | 'partial' | 'legacy' | 'offline_stale' }> | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401) return { kind: 'unauthorized', reason: 'authentication_required' };
  if (status === 403) return { kind: 'forbidden', reason: 'agent_not_owned' };
  if (status === 404) return { kind: 'unavailable', capability: TWIN_STATUS_CAPABILITY, reason: 'not_found' };
  if (status === 503) {
    const detail = isRecord(body) ? body : {};
    const reason = typeof detail.blockedBy === 'string' && detail.blockedBy ? detail.blockedBy : 'capability_unavailable';
    return { kind: 'unavailable', capability: TWIN_STATUS_CAPABILITY, reason };
  }
  return { kind: 'error', retryable: status >= 500 || status === 429, reason: `http_${status}` };
}

// ---------------------------------------------------------------------------
// Owner projection: does this Agent have a twin?
// ---------------------------------------------------------------------------

export interface MobileTwinOverview {
  hasProfile: boolean;
  /** `DigitalTwinProfileStateV1` when a profile exists. */
  profileState: string | null;
}

export type TwinOverviewReadState = MobileReadState<MobileTwinOverview>;

export async function fetchTwinOverview(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinOverviewReadState> {
  if (!isSafeTwinAgentId(agentAccountId)) {
    return { kind: 'unavailable', capability: TWIN_STATUS_CAPABILITY, reason: 'agent_account_required' };
  }
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'unauthorized', reason: 'authentication_required' };
  const now = input.now ?? (() => new Date().toISOString());
  const response = await getTwinJson(transport, `${baseUrl}${twinProjectionPath(agentAccountId)}`, token);
  if (!response) return { kind: 'error', retryable: true, reason: 'network' };
  const failure = httpFailure(response.status, response.body);
  if (failure) return failure;
  const data = isRecord(response.body) && response.body.success === true ? response.body.data : undefined;
  const decoded = decodeDigitalTwinProjectionV1(data);
  // strict:false does not narrow on `ok`; the failure arm is the one with `reasonCode`.
  if ('reasonCode' in decoded) {
    return decoded.reasonCode === 'unknown_schema_version' || decoded.reasonCode === 'unknown_contract_version'
      ? { kind: 'unsupported_schema', schemaVersion: String(isRecord(data) ? data.schemaVersion : ''), reason: decoded.reasonCode }
      : { kind: 'error', retryable: false, reason: `projection_${decoded.reasonCode}` };
  }
  if (decoded.value.agentRef.id !== agentAccountId) return { kind: 'error', retryable: false, reason: 'projection_agent_mismatch' };
  const profile = decoded.value.profile;
  return {
    kind: 'ready',
    capturedAt: now(),
    data: { hasProfile: !!profile, profileState: profile && typeof profile.state === 'string' ? profile.state : null },
  };
}

// ---------------------------------------------------------------------------
// Public card: what a visitor sees
// ---------------------------------------------------------------------------

export interface MobileTwinPublicCard {
  state: DigitalTwinPublicStateV1;
  reasonCode: string | null;
  /** Only present while `available` (the contract forbids it otherwise). */
  creatorName: string | null;
  topics: string[];
  offers: string[];
  askHuman: string[];
  aiDisclosure: { zh: string; en: string };
}

export type TwinPublicCardReadState = MobileReadState<MobileTwinPublicCard>;

function strings(list: unknown[]): string[] {
  return list.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, TWIN_CARD_LIST_MAX);
}

/** Anonymous read: never sends the owner's token, exactly like a visitor. */
export async function fetchTwinPublicCard(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinPublicCardReadState> {
  if (!isSafeTwinAgentId(agentAccountId)) {
    return { kind: 'unavailable', capability: TWIN_STATUS_CAPABILITY, reason: 'agent_account_required' };
  }
  const { baseUrl, transport } = resolveTwinTransport(input);
  const now = input.now ?? (() => new Date().toISOString());
  let status: number;
  let body: unknown;
  try {
    // Deliberately no Authorization header: the owner reads the page as a visitor would.
    const headers = { Accept: 'application/json', 'X-Agentrix-Surface': 'mobile' };
    const response = await transport.request({ method: 'GET', path: `${baseUrl}${publicTwinPath(agentAccountId)}`, headers });
    status = response.status;
    body = response.body;
  } catch {
    return { kind: 'error', retryable: true, reason: 'network' };
  }
  const failure = httpFailure(status, body);
  if (failure) return failure;
  const data = isRecord(body) && body.success === true ? body.data : undefined;
  const decoded = decodeDigitalTwinPublicProjectionV1(data);
  if ('reasonCode' in decoded) return { kind: 'error', retryable: false, reason: `public_projection_${decoded.reasonCode}` };
  const value = decoded.value;
  if (value.agentRef.id !== agentAccountId) return { kind: 'error', retryable: false, reason: 'public_projection_agent_mismatch' };
  return {
    kind: 'ready',
    capturedAt: now(),
    data: {
      state: value.state,
      reasonCode: typeof value.reasonCode === 'string' ? value.reasonCode : null,
      creatorName: value.state === 'available' && value.creator ? value.creator.displayName.trim() : null,
      topics: strings(value.topics),
      offers: strings(value.offers),
      askHuman: strings(value.askHuman),
      aiDisclosure: { zh: DIGITAL_TWIN_AI_DISCLOSURE_V1['zh-CN'], en: DIGITAL_TWIN_AI_DISCLOSURE_V1.en },
    },
  };
}

// ---------------------------------------------------------------------------
// Share
// ---------------------------------------------------------------------------

/**
 * The twin's public page. The server's `shareRoute` (from the owner's publish view) wins: after T6 it is
 * `/share/agent/<external id>`, so shared links stop carrying the account UUID, and it only changes when
 * the backend and Web ship together. A route for another account is ignored. Without a usable route
 * (older server, not read yet) the account-UUID page is used; Web 308-redirects it to the canonical one.
 */
export function twinCardSharePath(agentAccountId: string | null | undefined, shareRoute?: string | null): string | null {
  const id = typeof agentAccountId === 'string' ? agentAccountId.trim() : '';
  if (!ACCOUNT_UUID.test(id)) return null;
  const route = readTwinShareRoute(shareRoute);
  if (route && (route.slug.kind === 'external_id' || route.slug.value === id.toLowerCase())) return route.path;
  return `/share/agent/${id.toLowerCase()}`;
}

export function twinCardShareUrl(
  agentAccountId: string | null | undefined,
  options: { shareRoute?: string | null; baseUrl?: string } = {},
): string | null {
  const path = twinCardSharePath(agentAccountId, options.shareRoute);
  return path ? `${(options.baseUrl ?? APP_URL).replace(/\/+$/, '')}${path}` : null;
}

/**
 * The link as it is handed out (REQ-mobile-022, `share-attribution.ts` part 1): the canonical page plus
 * `via=twin_card` and `ch=mobile` (share sheet), `ch=qr` (the QR code) or `ch=poster` (the QR code on the share
 * picture, E362 B1). Only these closed values; no user id, no free text. The page itself is still
 * `twinCardShareUrl`'s; claiming a sign-up is the web's (E101), the phone records nothing.
 */
export function twinCardAttributedLink(shareUrl: string, channel: 'mobile' | 'qr' | 'poster'): string {
  return withShareAttributionV0(shareUrl, { via: 'twin_card', ch: channel });
}

/** Share is offered only for a card a visitor can open right now. */
export function canShareTwinCard(card: MobileTwinPublicCard | null | undefined, agentAccountId: string | null | undefined): boolean {
  return !!card && card.state === 'available' && twinCardSharePath(agentAccountId) !== null;
}

/**
 * The six lines the owner kept for sharing (E361 ④, share-templates-spec section 1), word for word, under the numbers
 * he picked them by, in the order they are offered. Line 1 is the default. Chinese only: they have no English yet.
 */
export const TWIN_SHARE_LINES = [
  { id: 1, zh: '约饭、找人、回消息，让 Plopi 先去。' },
  { id: 4, zh: '想找个靠谱的人，让 Plopi 先问一圈。' },
  { id: 5, zh: '客户来问，让 Plopi 先接待。' },
  { id: 7, zh: '接不了的活，让 Plopi 转给信得过的人。' },
  { id: 10, zh: '主权 Agent：归你，不归平台。' },
  { id: 13, zh: 'Agent 经济，从你的分身开始。' },
] as const;
export type TwinShareLineId = (typeof TWIN_SHARE_LINES)[number]['id'];

/** What follows the line: it is my AI twin, ask it first, and what it cannot answer comes to me (E362 ②). */
const TWIN_SHARE_EXPLAINER = {
  zh: '这是我的 AI 分身，有事先问它，它答不了的会转给我。',
  en: 'This is my AI twin. Ask it first; anything it cannot answer, it passes on to me.',
} as const;

/**
 * Share-sheet text, the same from the twin home and from the card page (E362 ②): the line the owner picked (line 1
 * when none was picked; the share picture passes its pick as `line`), the sentence above, and the link on a line of
 * its own. In English only the sentence and the link, since the lines have no English. Nothing from the card rides on
 * it: no name, no topics.
 */
export function twinCardShareMessage(lang: 'zh' | 'en', url: string, line: TwinShareLineId = 1): string {
  if (lang === 'en') return `${TWIN_SHARE_EXPLAINER.en}\n${url}`;
  const lead = (TWIN_SHARE_LINES.find((item) => item.id === line) ?? TWIN_SHARE_LINES[0]).zh;
  return `${lead}${TWIN_SHARE_EXPLAINER.zh}\n${url}`;
}
