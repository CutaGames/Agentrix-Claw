/**
 * O-24 (1.5.4): 收到的预约 on the phone, read only. The same owner list the web 预约 page reads
 * (`frontend/lib/visitor-booking/guest-client.ts` requests(), `GuestBookingOwner.tsx`):
 *   GET /visitor-booking/:agentId/guest-requests  { items: GuestBookingOwnerItemV1[] }   (`:agentId` is the AGT- id)
 * decoded with the shared `decodeGuestBookingOwnerListV1`. Names only: the contact is shown, and confirming or declining
 * done, on the web page (`/agents/:id/twin/bookings`), where the contact comes after confirming.
 * - 404 means the same as on the web: the switch is off, the owner is not on the list, or this is not their Agent. The page
 *   says bookings are not open; it never says "nobody booked".
 * - Bookings with a deposit (held until paid) are not in this list (the server has no owner list for them), so the 定金没付
 *   card has no button to this page (debt3b, o16 review LOW-4); a link or push naming one still lands here and says to
 *   look on the web.
 * No React Native import: the transport and token come from `resolveTwinTransport` and can be injected.
 */
import { BOOKING_REF_PATTERN_V0 } from '../../shared/types/visitor-booking';
import { decodeGuestBookingOwnerListV1, type BookingGuestStatusV1, type GuestBookingOwnerItemV1 } from '../../shared/types/visitor-booking-guest';
import { isTwinSellerAgentRef } from './twinOrders';
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';

export type TwinBookingsRead =
  | { kind: 'ready'; items: GuestBookingOwnerItemV1[] }
  | { kind: 'unavailable'; reason: 'not_open' | 'authentication_required' | 'agent_required' }
  | { kind: 'error'; retryable: boolean };

export function twinBookingsPath(agentRef: string): string {
  return `/visitor-booking/${encodeURIComponent(agentRef)}/guest-requests`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The list as the server sends it (`{ items }`), or inside a `{ data }` envelope. */
function listBody(body: unknown): unknown {
  if (isRecord(body) && !('items' in body) && isRecord(body.data)) return body.data;
  return body;
}

export async function readTwinBookings(agentRef: string | null | undefined, input: TwinStatusTransportInput = {}): Promise<TwinBookingsRead> {
  if (!isTwinSellerAgentRef(agentRef)) return { kind: 'unavailable', reason: 'agent_required' };
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'unavailable', reason: 'authentication_required' };
  let response;
  try {
    response = await transport.request({ method: 'GET', path: `${baseUrl}${twinBookingsPath(agentRef)}`, headers: twinAuthHeaders(token) });
  } catch {
    return { kind: 'error', retryable: true };
  }
  if (response.status === 401) return { kind: 'unavailable', reason: 'authentication_required' };
  if (response.status === 404) return { kind: 'unavailable', reason: 'not_open' };
  if (response.status < 200 || response.status >= 300) return { kind: 'error', retryable: response.status >= 500 || response.status === 429 };
  const decoded = decodeGuestBookingOwnerListV1(listBody(response.body));
  if (decoded.ok === false) return { kind: 'error', retryable: false };
  return { kind: 'ready', items: [...decoded.value.items].sort((a, b) => Date.parse(a.startIso) - Date.parse(b.startIso)) };
}

export function isBookingRef(value: unknown): value is string {
  return typeof value === 'string' && BOOKING_REF_PATTERN_V0.test(value);
}

type Copy = { zh: string; en: string };

/** The web page's words (`GuestBookingOwner.tsx`). */
export const TWIN_BOOKING_STATUS_WORDS: Readonly<Record<BookingGuestStatusV1, Copy>> = {
  requested: { zh: '等你确认', en: 'Waiting for you' },
  confirmed: { zh: '已确认', en: 'Confirmed' },
  declined: { zh: '你已婉拒', en: 'You declined' },
  cancelled: { zh: '对方已撤回', en: 'They withdrew' },
  expired: { zh: '没有及时答复，已失效', en: 'Lapsed without a reply' },
};

export const TWIN_BOOKINGS_WORDS = {
  title: { zh: '收到的预约', en: 'Bookings you received' },
  intro: {
    zh: '客户不用注册、不付费就能约你的时间。这里只能看；确认、婉拒和看联系方式在网页的「预约」页里做，你确认之后才看到对方的联系方式。',
    en: 'Clients book your time with no account and no payment. This list is read only; confirming, declining and seeing a contact happen on the Bookings page on the web, and you see a contact only after you confirm.',
  },
  empty: { zh: '还没有人约。打开预约后，把名片发给客户试试。', en: 'Nobody has booked yet. Open booking and share your profile with clients.' },
  notOpen: { zh: '免注册预约还没对你开放。开放后会出现在这里。', en: 'Booking without an account is not open to you yet. It will show here once it is.' },
  signIn: { zh: '请先登录。', en: 'Sign in first.' },
  noAgent: { zh: '还没有分身，先到「分身」里建一个。', en: 'There is no Agent yet. Make one under Twin first.' },
  failed: { zh: '暂时读不到预约，可以重试。', en: 'Bookings could not be read right now. Try again.' },
  nameDeleted: { zh: '（名字已删除）', en: '(name deleted)' },
  leftEmail: { zh: '留了邮件', en: 'left an email' },
  leftPhone: { zh: '留了手机号', en: 'left a phone number' },
  openWeb: { zh: '到网页「预约」页确认或婉拒', en: 'Confirm or decline on the web Bookings page' },
  linkedMissing: {
    zh: '提醒里的这条预约不在这个列表里（可能是带定金的预约，或者已经过去很久），到网页的「预约」页里看。',
    en: 'The booking from the reminder is not in this list (it may be one with a deposit, or long past). Look on the Bookings page on the web.',
  },
} as const;

/** 「请在 … 前答复」 for a request still waiting; null otherwise. */
export function twinBookingReplyBy(item: Pick<GuestBookingOwnerItemV1, 'status' | 'requestExpiresAt'>, when: (iso: string) => string): Copy | null {
  if (item.status !== 'requested' || !item.requestExpiresAt) return null;
  const at = when(item.requestExpiresAt);
  return { zh: `请在 ${at} 前答复，过时会自动失效。`, en: `Please reply by ${at}; after that it lapses.` };
}
