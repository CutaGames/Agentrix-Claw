/**
 * twinCardEcho — E362 B4「给分享的人回音」on the phone: under 「分享我的 Plopi」 the card's owner sees, for the last 7 days,
 * how many times the card was opened, how many people asked it something and how many people signed up through it.
 * Numbers only, never who.
 *
 * Read (the owner's own sign-in; contract `shared/types/twin-card-echo.ts`):
 *   GET /v1/growth/twin-card-echo?agentAccountId=<uuid>
 * The server decides whether this exists (`TWIN_CARD_ECHO_V1_ENABLED`, off by default): a 404, any other failure, or a
 * reply the shared decoder refuses leaves the block out, so with the switch off the page is what it was. The phone
 * never counts anything itself.
 */
import { decodeTwinCardEchoV1, twinCardEchoPathV1, type TwinCardEchoV1 } from '../../shared/types/twin-card-echo';
import type { MobileReadState } from './mobileReadState';
import { getTwinJson, resolveTwinTransport, type TwinStatusTransportInput } from './twinStatus';

export const TWIN_CARD_ECHO_CAPABILITY = 'twin_card_echo' as const;
/** Shared by the twin home's two share entries; the Agent account id is appended. */
export const TWIN_CARD_ECHO_QUERY_KEY = ['four-zone', 'twin-card-echo'] as const;

export type TwinCardEchoReadState = MobileReadState<TwinCardEchoV1>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function fetchTwinCardEcho(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinCardEchoReadState> {
  const path = twinCardEchoPathV1(agentAccountId);
  if (!path) return { kind: 'unavailable', capability: TWIN_CARD_ECHO_CAPABILITY, reason: 'agent_account_required' };
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'unauthorized', reason: 'authentication_required' };
  const now = input.now ?? (() => new Date().toISOString());
  const response = await getTwinJson(transport, `${baseUrl}${path}`, token);
  if (!response) return { kind: 'error', retryable: true, reason: 'network' };
  // 404: switched off, or not this account's card (the server does not say which).
  if (response.status === 404) return { kind: 'unavailable', capability: TWIN_CARD_ECHO_CAPABILITY, reason: 'not_found' };
  if (response.status === 401) return { kind: 'unauthorized', reason: 'authentication_required' };
  if (response.status === 403) return { kind: 'forbidden', reason: 'user_required' };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'error', retryable: response.status >= 500 || response.status === 429, reason: `http_${response.status}` };
  }
  const body = response.body;
  const echo = decodeTwinCardEchoV1(isRecord(body) && body.success === true ? body.data : undefined);
  if (!echo || echo.agentAccountId !== agentAccountId.toLowerCase()) return { kind: 'error', retryable: false, reason: 'twin_card_echo_malformed' };
  return { kind: 'ready', data: echo, capturedAt: now() };
}

export const TWIN_CARD_ECHO_WORDS = {
  title: { zh: '近 7 天', en: 'Last 7 days' },
  note: { zh: '只有你看得到这些数，看不到是谁。', en: 'Only you can see these numbers, and never who.' },
} as const;

export interface TwinCardEchoLine {
  id: 'opens' | 'askers' | 'signups';
  zh: string;
  en: string;
}

/** The lines under the title; sign-ups are left out while the server does not count them (`null`). */
export function twinCardEchoLines(echo: TwinCardEchoV1): TwinCardEchoLine[] {
  const people = (n: number) => (n === 1 ? 'person' : 'people');
  const lines: TwinCardEchoLine[] = [
    { id: 'opens', zh: `名片被打开 ${echo.opens} 次`, en: `Card opened ${echo.opens} ${echo.opens === 1 ? 'time' : 'times'}` },
    { id: 'askers', zh: `${echo.askers} 个人问过你的 Plopi`, en: `${echo.askers} ${people(echo.askers)} asked your Plopi` },
  ];
  if (echo.signups !== null) {
    lines.push({ id: 'signups', zh: `${echo.signups} 个人经你的名片注册`, en: `${echo.signups} ${people(echo.signups)} signed up through your card` });
  }
  return lines;
}
