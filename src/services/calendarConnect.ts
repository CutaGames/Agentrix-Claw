/**
 * Calendar connection on the phone (A6, IOS-4): is the owner's Google Calendar connected for their Agent, what the Agent
 * last read from it, and disconnect. The same routes the web calendar panel uses (`frontend/lib/agents/sync-binding-client.ts`,
 * `backend/src/modules/connector/connector-beta.controller.ts`); the server is not changed.
 *
 * - Connecting and re-authorizing stay on the web. The web callback page keeps "which Agent started this" in that tab's
 *   `sessionStorage` and the redirect address is fixed on the server, so a sign-in finished in the in-app browser would
 *   not be completed. The phone opens the web schedule panel and reads the state again when the owner comes back.
 * - A read that fails is never shown as "not connected" (same rule as the web): it is `error` or `unavailable`.
 * - No React Native import: the transport and token come from `resolveTwinTransport` and can be injected.
 *
 * Routes (under the API base, which already ends in `/api`):
 *   GET  /v1/connectors/beta/connections?agentId&agentAccountId                 { items: [{ connectionId, connectorId, connectionStatus }] }
 *   POST /v1/connectors/beta/connections/:id/event-window  { agentId, agentAccountId, tzOffsetMinutes }
 *   POST /v1/connectors/beta/connections/:id/revoke        { agentId, agentAccountId }
 */
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';

export type CalendarState = 'connected' | 'reauth' | 'none';

export interface CalendarScope {
  /** The Agent's external id (`agentUniqueId`, `AGT-…`), from the passport projection (`agentRef`). */
  agentId: string;
  /** The Agent account id (UUID). */
  agentAccountId: string;
}

export interface CalendarConnectionView {
  connectionId: string;
  connectorId: string;
  connectionStatus: string;
}

export interface CalendarWindowView {
  eventCount: number;
  windowStart: string;
  windowEnd: string;
  fetchedAt: string | null;
}

export type CalendarUnavailableReason = 'not_enabled' | 'not_bound' | 'authentication_required' | 'agent_required';

export type CalendarRead =
  | { kind: 'ready'; state: CalendarState; connectionId: string | null; window: CalendarWindowView | null }
  | { kind: 'unavailable'; reason: CalendarUnavailableReason }
  | { kind: 'error'; retryable: boolean };

export type CalendarDisconnect = { kind: 'done' } | { kind: 'unavailable'; reason: CalendarUnavailableReason } | { kind: 'error'; retryable: boolean };

const GOOGLE_CALENDAR = 'google-calendar';
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function codeOf(body: unknown): string {
  if (!isRecord(body)) return '';
  if (typeof body.code === 'string') return body.code;
  return isRecord(body.message) && typeof body.message.code === 'string' ? body.message.code : '';
}

export function calendarConnectionsPath(scope: CalendarScope): string {
  return `/v1/connectors/beta/connections?agentId=${encodeURIComponent(scope.agentId)}&agentAccountId=${encodeURIComponent(scope.agentAccountId)}`;
}

export function calendarEventWindowPath(connectionId: string): string {
  return `/v1/connectors/beta/connections/${encodeURIComponent(connectionId)}/event-window`;
}

export function calendarRevokePath(connectionId: string): string {
  return `/v1/connectors/beta/connections/${encodeURIComponent(connectionId)}/revoke`;
}

/** Rows of one `GET …/connections` answer; a row without its two ids is dropped, as on the web. */
export function decodeCalendarConnections(body: unknown): CalendarConnectionView[] | null {
  const value = isRecord(body) && isRecord(body.data) ? body.data : body;
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const rows: CalendarConnectionView[] = [];
  for (const item of value.items) {
    if (!isRecord(item)) continue;
    if (typeof item.connectionId !== 'string' || typeof item.connectorId !== 'string') continue;
    rows.push({
      connectionId: item.connectionId,
      connectorId: item.connectorId,
      connectionStatus: typeof item.connectionStatus === 'string' ? item.connectionStatus : 'unknown',
    });
  }
  return rows;
}

export function decodeCalendarWindow(body: unknown): CalendarWindowView | null {
  const value = isRecord(body) && isRecord(body.data) ? body.data : body;
  if (!isRecord(value) || typeof value.connectionId !== 'string' || value.connectionId.length === 0) return null;
  return {
    eventCount: typeof value.eventCount === 'number' && Number.isFinite(value.eventCount) ? value.eventCount : 0,
    windowStart: typeof value.windowStart === 'string' ? value.windowStart : '',
    windowEnd: typeof value.windowEnd === 'string' ? value.windowEnd : '',
    fetchedAt: typeof value.fetchedAt === 'string' ? value.fetchedAt : null,
  };
}

/** Active beats "needs reauthorization"; a row of another connector is not the calendar. */
export function pickCalendarConnection(rows: readonly CalendarConnectionView[]): { state: CalendarState; connectionId: string | null } {
  const calendars = rows.filter((row) => row.connectorId === GOOGLE_CALENDAR);
  const active = calendars.find((row) => row.connectionStatus === 'active');
  if (active) return { state: 'connected', connectionId: active.connectionId };
  const stale = calendars.find((row) => row.connectionStatus === 'reauthorization_required');
  if (stale) return { state: 'reauth', connectionId: stale.connectionId };
  return { state: 'none', connectionId: null };
}

/** Failure of the connector routes. A bare 404 and `CONNECTOR_BETA_DISABLED` mean the switch is off; `OBJECT_NOT_ACCESSIBLE` an unbound workspace. */
function failureOf(status: number, body: unknown): Extract<CalendarRead, { kind: 'unavailable' | 'error' }> {
  const code = codeOf(body);
  if (status === 401) return { kind: 'unavailable', reason: 'authentication_required' };
  if (status === 404 && (code === '' || code === 'CONNECTOR_BETA_DISABLED')) return { kind: 'unavailable', reason: 'not_enabled' };
  if (status === 404) return { kind: 'unavailable', reason: 'not_bound' };
  return { kind: 'error', retryable: status >= 500 || status === 429 };
}

async function send(
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  input: TwinStatusTransportInput,
): Promise<{ status: number; body: unknown } | { blocked: 'authentication_required' } | null> {
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { blocked: 'authentication_required' };
  try {
    const response = await transport.request({
      method,
      path: `${baseUrl}${path}`,
      headers: { ...twinAuthHeaders(token), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body } : {}),
    });
    return { status: response.status, body: response.body };
  } catch {
    return null;
  }
}

function scopeProblem(scope: Partial<CalendarScope> | null | undefined): CalendarScope | null {
  return scope && typeof scope.agentId === 'string' && ID.test(scope.agentId) && typeof scope.agentAccountId === 'string' && ID.test(scope.agentAccountId)
    ? { agentId: scope.agentId, agentAccountId: scope.agentAccountId }
    : null;
}

/** Minutes east of UTC, as the web sends it (`-getTimezoneOffset()`). */
export function localTzOffsetMinutes(now: Date = new Date()): number {
  return -now.getTimezoneOffset();
}

/**
 * Is the calendar connected, and what did the Agent last read. A failed window read leaves `window` empty and the state
 * as it is (the web does the same); a failed connection read is an error, never "not connected".
 */
export async function readCalendarConnection(
  scope: Partial<CalendarScope> | null | undefined,
  input: TwinStatusTransportInput & { tzOffsetMinutes?: number } = {},
): Promise<CalendarRead> {
  const ids = scopeProblem(scope);
  if (!ids) return { kind: 'unavailable', reason: 'agent_required' };
  const listed = await send('GET', calendarConnectionsPath(ids), undefined, input);
  if (!listed) return { kind: 'error', retryable: true };
  if ('blocked' in listed) return { kind: 'unavailable', reason: 'authentication_required' };
  if (listed.status < 200 || listed.status >= 300) return failureOf(listed.status, listed.body);
  const rows = decodeCalendarConnections(listed.body);
  if (!rows) return { kind: 'error', retryable: true };
  const picked = pickCalendarConnection(rows);
  if (!picked.connectionId) return { kind: 'ready', state: picked.state, connectionId: null, window: null };
  const refreshed = await send(
    'POST',
    calendarEventWindowPath(picked.connectionId),
    { ...ids, tzOffsetMinutes: input.tzOffsetMinutes ?? localTzOffsetMinutes() },
    input,
  );
  const window = refreshed && !('blocked' in refreshed) && refreshed.status >= 200 && refreshed.status < 300 ? decodeCalendarWindow(refreshed.body) : null;
  return { kind: 'ready', state: picked.state, connectionId: picked.connectionId, window };
}

/** Disconnect the calendar. The answer must be the server's revoke receipt; anything else is not "done". */
export async function disconnectCalendar(
  scope: Partial<CalendarScope> | null | undefined,
  connectionId: string,
  input: TwinStatusTransportInput = {},
): Promise<CalendarDisconnect> {
  const ids = scopeProblem(scope);
  if (!ids || !ID.test(connectionId)) return { kind: 'unavailable', reason: 'agent_required' };
  const response = await send('POST', calendarRevokePath(connectionId), ids, input);
  if (!response) return { kind: 'error', retryable: true };
  if ('blocked' in response) return { kind: 'unavailable', reason: 'authentication_required' };
  if (response.status < 200 || response.status >= 300) {
    const failure = failureOf(response.status, response.body);
    return failure;
  }
  const value = isRecord(response.body) && isRecord(response.body.data) ? response.body.data : response.body;
  return isRecord(value) && typeof value.receiptId === 'string' && value.receiptId.length > 0 ? { kind: 'done' } : { kind: 'error', retryable: false };
}

type Copy = { zh: string; en: string };

export interface CalendarWords {
  headline: Copy;
  /** Something is wrong or not open (shown as a problem), as opposed to a plain state. */
  problem: boolean;
  /** The one thing to do on the web, when there is one (connect, reauthorize, bind). */
  webAction: Copy | null;
  canDisconnect: boolean;
  canRetry: boolean;
}

/** What the page says for each answer. A failed read says so; it is never worded as "not connected". */
export function calendarWords(read: CalendarRead | { kind: 'loading' }): CalendarWords {
  const none = { problem: false, webAction: null, canDisconnect: false, canRetry: false };
  if (read.kind === 'loading') return { ...none, headline: { zh: '读取中…', en: 'Loading…' } };
  if (read.kind === 'error') {
    return { ...none, problem: true, canRetry: true, headline: { zh: '日历的状态读不到，不能当作没连接。可以重试。', en: 'The calendar status could not be read. That is not "not connected". Try again.' } };
  }
  if (read.kind === 'unavailable') {
    switch (read.reason) {
      case 'not_enabled':
        return { ...none, headline: { zh: '连日历这项功能还没对你的账号开放。', en: 'Connecting a calendar is not open for your account yet.' } };
      case 'not_bound':
        return { ...none, problem: true, webAction: { zh: '到网页上完成绑定', en: 'Finish binding on the web' }, headline: { zh: '这只 Agent 还没绑定到你的工作区，要先在网页上绑定。', en: 'This Agent is not bound to your workspace yet. Bind it on the web first.' } };
      case 'authentication_required':
        return { ...none, headline: { zh: '请先登录。', en: 'Sign in first.' } };
      default:
        return { ...none, headline: { zh: '还没有可用的 Agent，先到「分身」里建一个。', en: 'There is no Agent yet. Make one under Twin first.' } };
    }
  }
  if (read.state === 'connected') {
    return { ...none, canDisconnect: true, headline: { zh: '已连接 Google 日历', en: 'Google Calendar is connected' } };
  }
  if (read.state === 'reauth') {
    return { ...none, problem: true, canDisconnect: true, webAction: { zh: '到网页上重新授权', en: 'Reauthorize on the web' }, headline: { zh: '日历的授权过期了，分身现在读不到你的日程。', en: 'The calendar sign-in expired, so your twin cannot read your schedule now.' } };
  }
  return { ...none, webAction: { zh: '到网页上连接日历', en: 'Connect the calendar on the web' }, headline: { zh: '还没连接日历', en: 'No calendar connected' } };
}
