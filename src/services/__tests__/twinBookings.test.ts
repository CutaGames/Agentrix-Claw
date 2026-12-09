/**
 * O-24 (1.5.4): 收到的预约 on the phone, read only. The web owner list, the shared decoder, honest states, the route for
 * twin/bookings and the 需要你 booking cards opening it; confirming and declining stay on the web page.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { BOOKING_GUEST_STATUSES_V1 } from '../../../shared/types/visitor-booking-guest';
import { TWIN_BOOKINGS_WORDS, TWIN_BOOKING_STATUS_WORDS, isBookingRef, readTwinBookings, twinBookingReplyBy, twinBookingsPath } from '../twinBookings';
import { FOUR_ZONE_STACK_SCREENS, fourZoneTarget, resolveFourZoneNavigation } from '../../navigation/four-zone/fourZoneRoutes';
import { MY_IMPORT_FILE_ON_WEB } from '../myImportWords';

const BASE = 'https://api.example.test/api';
const AGENT = 'AGT-7F3A91C2';
const REF = `vbk_${'a'.repeat(32)}`;
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

function transport(answer: { status: number; body: unknown } | 'throw'): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      if (answer === 'throw') throw new Error('offline');
      return { status: answer.status, headers: {}, body: answer.body };
    },
  };
}
const item = (overrides: Record<string, unknown> = {}) => ({
  bookingRef: REF,
  status: 'requested',
  startIso: '2026-12-10T02:00:00.000Z',
  endIso: '2026-12-10T02:30:00.000Z',
  guestName: '林先生',
  contactKind: 'email',
  requestExpiresAt: '2026-12-09T14:00:00.000Z',
  createdAt: '2026-12-09T01:00:00.000Z',
  ...overrides,
});

describe('readTwinBookings', () => {
  it('reads the web owner list with the AGT id and my token, decoded by the shared decoder, soonest first', async () => {
    const later = item({ bookingRef: `vbk_${'b'.repeat(32)}`, startIso: '2026-12-11T02:00:00.000Z', endIso: '2026-12-11T02:30:00.000Z' });
    const t = transport({ status: 200, body: { items: [later, item()] } });
    const result = await readTwinBookings(AGENT, { baseUrl: BASE, token: 'tok', transport: t });
    expect(result.kind === 'ready' && result.items.map((row) => row.bookingRef)).toEqual([REF, `vbk_${'b'.repeat(32)}`]);
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ method: 'GET', path: `${BASE}/visitor-booking/${AGENT}/guest-requests` });
    expect(t.calls[0].headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(twinBookingsPath(AGENT)).toBe(`/visitor-booking/${AGENT}/guest-requests`);
    // A { data } envelope is read the same.
    expect((await readTwinBookings(AGENT, { baseUrl: BASE, token: 'tok', transport: transport({ status: 200, body: { success: true, data: { items: [item()] } } }) })).kind).toBe('ready');
  });

  it('not open / not mine (404), signed out, offline, a bad item: honest states, never "nobody booked"', async () => {
    const run = (answer: Parameters<typeof transport>[0], token = 'tok') => readTwinBookings(AGENT, { baseUrl: BASE, token, transport: transport(answer) });
    expect(await run({ status: 404, body: { code: 'BOOKING_NOT_FOUND' } })).toEqual({ kind: 'unavailable', reason: 'not_open' });
    expect(await run({ status: 401, body: {} })).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
    expect(await run({ status: 200, body: { items: [] } }, '')).toEqual({ kind: 'unavailable', reason: 'authentication_required' });
    expect(await run('throw')).toEqual({ kind: 'error', retryable: true });
    expect(await run({ status: 500, body: {} })).toEqual({ kind: 'error', retryable: true });
    expect(await run({ status: 200, body: { items: [item({ status: 'weird' })] } })).toEqual({ kind: 'error', retryable: false });
    // The contact itself never comes in this list (the shared decoder refuses unknown fields).
    expect(await run({ status: 200, body: { items: [{ ...item(), contactValue: 'x@example.com' }] } })).toEqual({ kind: 'error', retryable: false });
    // An account UUID or a broken id is not even requested.
    const none = transport({ status: 200, body: { items: [] } });
    expect(await readTwinBookings('75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a', { baseUrl: BASE, token: 'tok', transport: none })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(await readTwinBookings(null, { baseUrl: BASE, token: 'tok', transport: none })).toEqual({ kind: 'unavailable', reason: 'agent_required' });
    expect(none.calls).toHaveLength(0);
  });

  it('words: every state named as on the web, in Chinese without English; reply-by only for a waiting request', () => {
    for (const status of BOOKING_GUEST_STATUSES_V1) expect(TWIN_BOOKING_STATUS_WORDS[status].zh).toMatch(/[\u3400-\u9fff]/);
    for (const words of [...Object.values(TWIN_BOOKINGS_WORDS), ...Object.values(TWIN_BOOKING_STATUS_WORDS)]) expect(words.zh.replace(/Agent/g, '')).not.toMatch(/[A-Za-z]/);
    expect(twinBookingReplyBy({ status: 'requested', requestExpiresAt: '2026-12-09T14:00:00.000Z' }, () => '12月9日 22:00')?.zh).toBe('请在 12月9日 22:00 前答复，过时会自动失效。');
    expect(twinBookingReplyBy({ status: 'confirmed', requestExpiresAt: '2026-12-09T14:00:00.000Z' }, () => 'x')).toBeNull();
    expect(isBookingRef(REF)).toBe(true);
    expect(isBookingRef('vbk_../x')).toBe(false);
  });
});

describe('where it sits', () => {
  it('twin/bookings (the booking_new push) lands on 收到的预约, registered in the 分身 stack', () => {
    expect(fourZoneTarget('twin', 'bookings')).toEqual({ tab: 'Twin', screen: 'TwinBookings' });
    expect(FOUR_ZONE_STACK_SCREENS.Twin).toContain('TwinBookings');
    expect(resolveFourZoneNavigation({ zone: 'twin', tab: 'bookings', ref: REF })).toEqual({
      name: 'Main',
      params: { screen: 'Twin', params: { screen: 'TwinBookings', params: { tab: 'bookings', ref: REF } } },
    });
    const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(nav).toContain('<TwinStack.Screen name="TwinBookings" component={TwinBookingsScreen}');
  });

  it('the 24 小时内的预约 card opens it with the booking ref and comes back to 需要你', () => {
    const needsYou = read('src/components/NeedsYouSection.tsx');
    expect(needsYou).toContain("card.kind === 'booking_soon' ? (");
    expect(needsYou).toContain("screen: 'TwinBookings', params: { ref: card.id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false");
    expect(needsYou.match(/screen: 'TwinBookings'/g)).toHaveLength(1);
  });

  it('o16 review LOW-4: the 定金没付 card has no 看预约 button (a booking with a deposit is never in that list); its words stay, and nothing opens the web', () => {
    const needsYou = read('src/components/NeedsYouSection.tsx');
    expect(needsYou).not.toContain("card.kind === 'deposit_unpaid' ? (");
    expect(needsYou).not.toMatch(/'booking_soon' \|\| card\.kind === 'deposit_unpaid'/);
    // the button sits inside the booking_soon block only
    const block = needsYou.slice(needsYou.indexOf("card.kind === 'booking_soon' ? ("), needsYou.indexOf(') : null}', needsYou.indexOf("card.kind === 'booking_soon' ? (")));
    expect(block).toContain('testID={`needs-you-bookings-${card.id}`}');
    expect(needsYou.match(/needs-you-bookings-/g)).toHaveLength(1);
    // the card still carries its kind label and its follow-up line
    expect(needsYou).toContain("deposit_unpaid: { zh: '定金没付', en: 'Deposit not paid' },");
    expect(needsYou).toContain("if (card.kind !== 'booking_soon' && card.kind !== 'deposit_unpaid') return card.title;");
    expect(needsYou).not.toContain('Linking.openURL');
  });
  it('the Chinese words say 分身 and 应用, not Agent or App (o16 review LOW-3)', () => {
    expect(TWIN_BOOKINGS_WORDS.noAgent.zh).not.toMatch(/[A-Za-z]/);
    expect(MY_IMPORT_FILE_ON_WEB.zh).not.toContain('App');
    // O-16 #6 (debt3b): files are picked on the phone now; the note only says what the web reads better.
    expect(MY_IMPORT_FILE_ON_WEB.zh).toContain('手机上认不出的文件');
    expect(read('src/screens/four-zone/TwinEveryonePublishScreen.tsx')).not.toContain('过了这个时间，这个版本的 App');
  });

  it('the page only reads; confirming and declining open the web 预约 page of the signed-in owner’s own Agent', () => {
    const screen = read('src/screens/four-zone/TwinBookingsScreen.tsx');
    expect(screen).not.toMatch(/useMutation|transport\.request|\/confirm|\/decline|\/contact/);
    expect(screen).toContain("getZoneOwnAgentWebUrl('twin', 'bookings', agentAccountId)");
    expect(screen).not.toMatch(/route\?\.params\?\.agent/);
    expect(screen).toContain('useReadAgainOnFocus([key])');
    expect(screen).toContain('testID="twin-bookings-linked-missing"');
  });
});
