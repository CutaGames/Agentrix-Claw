/**
 * A6 / IOS-4: calendar connection on the phone. Reads whether the owner's Google Calendar is connected for the Agent and what
 * the Agent last read from it; disconnect. The same routes the web calendar panel uses. A failed read is never "not connected".
 */
import { describe, it, expect } from '@jest/globals';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import {
  calendarConnectionsPath,
  calendarWords,
  calendarEventWindowPath,
  calendarRevokePath,
  decodeCalendarConnections,
  decodeCalendarWindow,
  disconnectCalendar,
  pickCalendarConnection,
  readCalendarConnection,
} from '../calendarConnect';

const BASE = 'https://api.example.test/api';
const SCOPE = { agentId: 'AGT-7F3A91C2', agentAccountId: '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a' };
const base = { baseUrl: BASE, token: 'tok', tzOffsetMinutes: 480 };
const LIST = calendarConnectionsPath(SCOPE);

type Route = { status: number; body: unknown } | 'throw';
function transport(routes: Record<string, Route>): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      const route = routes[`${request.method} ${request.path.replace(BASE, '')}`];
      if (!route) return { status: 599, headers: {}, body: undefined };
      if (route === 'throw') throw new Error('offline');
      return { status: route.status, headers: {}, body: route.body };
    },
  };
}
const WINDOW = { connectionId: 'cn_1', status: 'ready', eventCount: 7, windowStart: '2026-12-01T00:00:00Z', windowEnd: '2026-12-08T00:00:00Z', fetchedAt: '2026-12-01T01:00:00Z', expiresAt: '2026-12-01T02:00:00Z' };
const row = (connectionId: string, connectorId: string, connectionStatus: string) => ({ connectionId, connectorId, connectionStatus });

describe('paths and decoding', () => {
  it('uses the connector routes the web uses, with the ids encoded', () => {
    expect(LIST).toBe('/v1/connectors/beta/connections?agentId=AGT-7F3A91C2&agentAccountId=75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a');
    expect(calendarEventWindowPath('cn 1')).toBe('/v1/connectors/beta/connections/cn%201/event-window');
    expect(calendarRevokePath('cn_1')).toBe('/v1/connectors/beta/connections/cn_1/revoke');
  });

  it('drops rows without their two ids, and takes a missing status as unknown', () => {
    expect(decodeCalendarConnections({ items: [row('cn_1', 'google-calendar', 'active'), { connectorId: 'x' }, { connectionId: 'c2', connectorId: 'g' }] })).toEqual([
      row('cn_1', 'google-calendar', 'active'),
      row('c2', 'g', 'unknown'),
    ]);
    expect(decodeCalendarConnections({ data: { items: [] } })).toEqual([]);
    expect(decodeCalendarConnections({ nothing: true })).toBeNull();
    expect(decodeCalendarConnections(null)).toBeNull();
  });

  it('reads the window the web reads and nothing else', () => {
    expect(decodeCalendarWindow(WINDOW)).toEqual({ eventCount: 7, windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd, fetchedAt: WINDOW.fetchedAt });
    expect(decodeCalendarWindow({ eventCount: 3 })).toBeNull();
    expect(decodeCalendarWindow({ connectionId: 'cn_1', eventCount: 'x' })).toEqual({ eventCount: 0, windowStart: '', windowEnd: '', fetchedAt: null });
  });

  it('connected beats needs-reauthorization, and only the Google calendar row counts', () => {
    expect(pickCalendarConnection([row('a', 'gmail', 'active'), row('b', 'google-calendar', 'reauthorization_required'), row('c', 'google-calendar', 'active')])).toEqual({ state: 'connected', connectionId: 'c' });
    expect(pickCalendarConnection([row('b', 'google-calendar', 'reauthorization_required')])).toEqual({ state: 'reauth', connectionId: 'b' });
    expect(pickCalendarConnection([row('a', 'gmail', 'active'), row('d', 'google-calendar', 'revoked')])).toEqual({ state: 'none', connectionId: null });
  });
});

describe('readCalendarConnection', () => {
  it('connected: lists, then reads the window once with the time zone, and sends only the ids', async () => {
    const t = transport({
      [`GET ${LIST}`]: { status: 200, body: { items: [row('cn_1', 'google-calendar', 'active')] } },
      [`POST ${calendarEventWindowPath('cn_1')}`]: { status: 200, body: WINDOW },
    });
    const read = await readCalendarConnection(SCOPE, { ...base, transport: t });
    expect(read).toEqual({ kind: 'ready', state: 'connected', connectionId: 'cn_1', window: { eventCount: 7, windowStart: WINDOW.windowStart, windowEnd: WINDOW.windowEnd, fetchedAt: WINDOW.fetchedAt } });
    expect(t.calls.map((c) => c.method)).toEqual(['GET', 'POST']);
    expect(t.calls[1].body).toEqual({ ...SCOPE, tzOffsetMinutes: 480 });
    expect(t.calls[0].headers?.Authorization).toBe('Bearer tok');
  });

  it('not connected: one read, no window call', async () => {
    const t = transport({ [`GET ${LIST}`]: { status: 200, body: { items: [] } } });
    expect(await readCalendarConnection(SCOPE, { ...base, transport: t })).toEqual({ kind: 'ready', state: 'none', connectionId: null, window: null });
    expect(t.calls).toHaveLength(1);
  });

  it('needs reauthorization is its own state', async () => {
    const t = transport({
      [`GET ${LIST}`]: { status: 200, body: { items: [row('cn_1', 'google-calendar', 'reauthorization_required')] } },
      [`POST ${calendarEventWindowPath('cn_1')}`]: { status: 502, body: {} },
    });
    expect(await readCalendarConnection(SCOPE, { ...base, transport: t })).toEqual({ kind: 'ready', state: 'reauth', connectionId: 'cn_1', window: null });
  });

  it('a failed window read keeps the state and leaves the window empty', async () => {
    const t = transport({
      [`GET ${LIST}`]: { status: 200, body: { items: [row('cn_1', 'google-calendar', 'active')] } },
      [`POST ${calendarEventWindowPath('cn_1')}`]: 'throw',
    });
    expect(await readCalendarConnection(SCOPE, { ...base, transport: t })).toEqual({ kind: 'ready', state: 'connected', connectionId: 'cn_1', window: null });
  });

  it('a failed list read is never "not connected"', async () => {
    for (const [route, expected] of [
      [{ status: 404, body: {} }, { kind: 'unavailable', reason: 'not_enabled' }],
      [{ status: 404, body: { code: 'CONNECTOR_BETA_DISABLED' } }, { kind: 'unavailable', reason: 'not_enabled' }],
      [{ status: 404, body: { code: 'OBJECT_NOT_ACCESSIBLE' } }, { kind: 'unavailable', reason: 'not_bound' }],
      [{ status: 401, body: {} }, { kind: 'unavailable', reason: 'authentication_required' }],
      [{ status: 503, body: {} }, { kind: 'error', retryable: true }],
      [{ status: 400, body: {} }, { kind: 'error', retryable: false }],
      [{ status: 200, body: { unexpected: true } }, { kind: 'error', retryable: true }],
      ['throw', { kind: 'error', retryable: true }],
    ] as const) {
      expect(await readCalendarConnection(SCOPE, { ...base, transport: transport({ [`GET ${LIST}`]: route as Route }) })).toEqual(expected);
    }
  });

  it('sends nothing without a signed-in token or without both ids', async () => {
    const t = transport({});
    expect(await readCalendarConnection(SCOPE, { baseUrl: BASE, token: '', transport: t })).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
    expect(await readCalendarConnection(null, { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(await readCalendarConnection({ agentId: 'AGT-7F3A91C2' }, { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(await readCalendarConnection({ agentId: 'a b', agentAccountId: 'x' }, { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(t.calls).toHaveLength(0);
  });
});

describe('disconnectCalendar', () => {
  const REVOKE = calendarRevokePath('cn_1');

  it('is done only with the receipt', async () => {
    const t = transport({ [`POST ${REVOKE}`]: { status: 200, body: { receiptId: 'rc_1' } } });
    expect(await disconnectCalendar(SCOPE, 'cn_1', { ...base, transport: t })).toEqual({ kind: 'done' });
    expect(t.calls[0].body).toEqual(SCOPE);
    expect(await disconnectCalendar(SCOPE, 'cn_1', { ...base, transport: transport({ [`POST ${REVOKE}`]: { status: 200, body: {} } }) })).toEqual({ kind: 'error', retryable: false });
  });

  it('failures are not done', async () => {
    expect(await disconnectCalendar(SCOPE, 'cn_1', { ...base, transport: transport({ [`POST ${REVOKE}`]: { status: 503, body: {} } }) })).toEqual({ kind: 'error', retryable: true });
    expect(await disconnectCalendar(SCOPE, 'cn_1', { ...base, transport: transport({ [`POST ${REVOKE}`]: 'throw' }) })).toEqual({ kind: 'error', retryable: true });
    expect(await disconnectCalendar(SCOPE, 'cn_1', { ...base, transport: transport({ [`POST ${REVOKE}`]: { status: 401, body: {} } }) })).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
  });

  it('refuses a bad connection id or scope without sending', async () => {
    const t = transport({});
    expect(await disconnectCalendar(SCOPE, '../x', { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(await disconnectCalendar(null, 'cn_1', { ...base, transport: t })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(t.calls).toHaveLength(0);
  });
});

describe('calendarWords', () => {
  const ready = (state: 'connected' | 'reauth' | 'none') => ({ kind: 'ready' as const, state, connectionId: state === 'none' ? null : 'cn_1', window: null });

  it('connected can be disconnected and has nothing to do on the web', () => {
    const words = calendarWords(ready('connected'));
    expect(words).toMatchObject({ problem: false, webAction: null, canDisconnect: true, canRetry: false });
  });

  it('needs reauthorization is a problem with a web action, and can still be disconnected', () => {
    expect(calendarWords(ready('reauth'))).toMatchObject({ problem: true, canDisconnect: true });
    expect(calendarWords(ready('reauth')).webAction?.zh).toBe('到网页上重新授权');
  });

  it('not connected offers the connect step on the web, not a disconnect', () => {
    expect(calendarWords(ready('none'))).toMatchObject({ canDisconnect: false, problem: false });
    expect(calendarWords(ready('none')).webAction?.zh).toBe('到网页上连接日历');
  });

  it('a failed read never says "not connected" and offers retry, not connect', () => {
    const words = calendarWords({ kind: 'error', retryable: true });
    expect(words).toMatchObject({ problem: true, canRetry: true, webAction: null, canDisconnect: false });
    expect(words.headline.zh).toContain('不能当作没连接');
    expect(words.headline.zh).not.toBe(calendarWords(ready('none')).headline.zh);
  });

  it('closed, unbound, signed-out and no-agent each have their own words', () => {
    const heads = (['not_enabled', 'not_bound', 'authentication_required', 'agent_required'] as const).map((reason) => calendarWords({ kind: 'unavailable', reason }).headline.zh);
    expect(new Set(heads).size).toBe(4);
    expect(calendarWords({ kind: 'unavailable', reason: 'not_bound' }).webAction).not.toBeNull();
    expect(calendarWords({ kind: 'unavailable', reason: 'not_enabled' })).toMatchObject({ problem: false, webAction: null });
    expect(calendarWords({ kind: 'loading' }).headline.en).toBe('Loading…');
  });
});
