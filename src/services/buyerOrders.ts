/**
 * buyerOrders — the orders the owner placed, read on the phone (M1 "订单只读", briefs/mobile-redesign-v1.md
 * section 6: "原生只读详情；退款等操作仍走网页"; order contract v0.7).
 *
 * Read, plus (O-16, 1.5.4) 验收通过 (`acceptBuyerOrder` below). Paying, disputing, cancelling and asking for a refund stay
 * on the Web order page (`/orders/:orderId`); the phone says which of them is open there and links to it.
 * - The list and one order come from the buyer routes and are decoded by the shared `order-escrow-view.ts`
 *   (the same decoder as the Web). A view that does not decode is an error, never a partial order.
 * - An order that is not this account's is 404 on the server, the same as one that does not exist.
 *
 * Endpoints (under the API base, which already ends in `/api`):
 *   GET /order-escrow/orders?as=buyer            { items: OrderBuyerViewV1[] }
 *   GET /order-escrow/orders/:orderId?as=buyer   OrderBuyerViewV1
 */
import { ORDER_ERROR_CODES, type OrderActionRequestV1 } from '../../shared/types/order-escrow';
import { decodeOrderBuyerView, decodeOrderItems, orderActionsFor, type OrderBuyerView } from '../../shared/types/order-escrow-view';
import { resolveTwinTransport, twinAuthHeaders, type TwinStatusTransportInput } from './twinStatus';
import { isOrderRef } from './webHandoff';

export type BuyerOrdersUnavailableReason = 'not_enabled' | 'not_found' | 'authentication_required';

export type BuyerOrdersRead =
  | { kind: 'ready'; orders: OrderBuyerView[] }
  | { kind: 'unavailable'; reason: BuyerOrdersUnavailableReason }
  | { kind: 'error'; reason: string; retryable: boolean };

export type BuyerOrderRead =
  | { kind: 'ready'; order: OrderBuyerView }
  | { kind: 'unavailable'; reason: BuyerOrdersUnavailableReason }
  | { kind: 'error'; reason: string; retryable: boolean };

export const BUYER_ORDERS_LIST_PATH = '/order-escrow/orders?as=buyer';

export function buyerOrderPath(orderId: string): string {
  return `/order-escrow/orders/${encodeURIComponent(orderId)}?as=buyer`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dataOf(body: unknown): unknown {
  return isRecord(body) && 'data' in body ? body.data : body;
}

function codeOf(body: unknown): string {
  if (!isRecord(body)) return '';
  if (typeof body.code === 'string') return body.code;
  return isRecord(body.message) && typeof body.message.code === 'string' ? body.message.code : '';
}

async function get(path: string, input: TwinStatusTransportInput): Promise<{ status: number; body: unknown } | 'signed_out' | null> {
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return 'signed_out';
  try {
    const response = await transport.request({ method: 'GET', path: `${baseUrl}${path}`, headers: twinAuthHeaders(token) });
    return { status: response.status, body: response.body };
  } catch {
    return null;
  }
}

/** `null` means "2xx, decode it". */
function readFailure(response: Awaited<ReturnType<typeof get>>): Exclude<BuyerOrdersRead, { kind: 'ready' }> | null {
  if (!response) return { kind: 'error', reason: 'network', retryable: true };
  if (response === 'signed_out') return { kind: 'unavailable', reason: 'authentication_required' };
  const code = codeOf(response.body);
  if (response.status === 503 || code === ORDER_ERROR_CODES.unavailable) return { kind: 'unavailable', reason: 'not_enabled' };
  if (response.status === 404) return { kind: 'unavailable', reason: 'not_found' };
  if (response.status === 401) return { kind: 'unavailable', reason: 'authentication_required' };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'error', reason: code || `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  return null;
}

function byUpdatedDesc(a: OrderBuyerView, b: OrderBuyerView): number {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

/** Every order this account placed (buyer view), newest activity first. */
export async function readBuyerOrders(input: TwinStatusTransportInput = {}): Promise<BuyerOrdersRead> {
  const response = await get(BUYER_ORDERS_LIST_PATH, input);
  const failure = readFailure(response);
  if (failure) return failure;
  const orders = decodeOrderItems(dataOf((response as { body: unknown }).body), decodeOrderBuyerView);
  if (!orders) return { kind: 'error', reason: 'response_malformed', retryable: false };
  return { kind: 'ready', orders: [...orders].sort(byUpdatedDesc) };
}

/** One order by its `ord_` ref (buyer view). Not this account's order → `not_found`, like the server. */
export async function readBuyerOrder(orderId: string, input: TwinStatusTransportInput = {}): Promise<BuyerOrderRead> {
  if (!isOrderRef(orderId)) return { kind: 'unavailable', reason: 'not_found' };
  const response = await get(buyerOrderPath(orderId), input);
  const failure = readFailure(response);
  if (failure) return failure;
  const order = decodeOrderBuyerView(dataOf((response as { body: unknown }).body));
  if (!order || order.orderId !== orderId) return { kind: 'error', reason: 'response_malformed', retryable: false };
  return { kind: 'ready', order };
}

// ---------------------------------------------------------------------------
// O-16 (1.5.4): 验收通过 on the phone, the web's call (`frontend/lib/orders/client.ts` act('buyer', view, 'accept')):
//   POST /order-escrow/orders/:orderId/actions  { action: 'accept', expectedVersion, idempotencyKey }
// Only when the shared `orderActionsFor(order, 'buyer')` offers it (delivered, not yet accepted or released); the server
// checks again and answers 404 to anyone who is not this order's buyer. No amount is sent: the server releases what it holds.

export type BuyerOrderAcceptOutcome =
  | { kind: 'done'; order: OrderBuyerView }
  /** Changed since it was read (409: version, already accepted, window closed): read again; nothing was accepted by this tap. */
  | { kind: 'changed'; reason: string }
  | { kind: 'not_found' }
  | { kind: 'needs_web'; reason: string }
  | { kind: 'blocked'; reason: 'not_available' | 'authentication_required' | 'order_ref_invalid' }
  | { kind: 'failed'; reason: string; retryable: boolean };

/** One key per (order, version): a second tap after a lost answer is the same request, not a second accept. */
export function buyerOrderAcceptIdempotencyKey(order: Pick<OrderBuyerView, 'orderId' | 'version'>): string {
  return `order:mobile:accept:${order.orderId}:v${order.version}`;
}

/** The statuses after 验收通过 (`ORDER_TRANSITIONS_V1.accept` → accepted, then settle → settled). */
const BUYER_ACCEPTED_STATUSES: readonly OrderBuyerView['status'][] = ['accepted', 'settled'];

export function buyerCanAccept(order: OrderBuyerView, nowMs: number = Date.now()): boolean {
  return orderActionsFor(order, 'buyer', nowMs).includes('accept');
}

export async function acceptBuyerOrder(order: OrderBuyerView, input: TwinStatusTransportInput & { nowMs?: number } = {}): Promise<BuyerOrderAcceptOutcome> {
  if (!isOrderRef(order.orderId)) return { kind: 'blocked', reason: 'order_ref_invalid' };
  if (!buyerCanAccept(order, input.nowMs ?? Date.now())) return { kind: 'blocked', reason: 'not_available' };
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'blocked', reason: 'authentication_required' };
  const body: OrderActionRequestV1 = { action: 'accept', expectedVersion: order.version, idempotencyKey: buyerOrderAcceptIdempotencyKey(order) };
  let response;
  try {
    response = await transport.request({
      method: 'POST',
      path: `${baseUrl}/order-escrow/orders/${encodeURIComponent(order.orderId)}/actions`,
      headers: { ...twinAuthHeaders(token), 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    return { kind: 'failed', reason: 'network', retryable: true };
  }
  const code = codeOf(response.body);
  if (response.status === 409) return { kind: 'changed', reason: code || 'conflict' };
  if (response.status === 404) return { kind: 'not_found' };
  if (response.status === 401 || response.status === 403) return { kind: 'needs_web', reason: code || `http_${response.status}` };
  if (response.status < 200 || response.status >= 300) {
    return { kind: 'failed', reason: code || `http_${response.status}`, retryable: response.status >= 500 || response.status === 429 };
  }
  const next = decodeOrderBuyerView(dataOf(response.body));
  if (!next || next.orderId !== order.orderId) return { kind: 'changed', reason: 'response_malformed' };
  // 「已验收，平台会把钱放给对方」 only when the server's own answer says the order is accepted (or already settled).
  if (!BUYER_ACCEPTED_STATUSES.includes(next.status)) return { kind: 'changed', reason: 'response_not_accepted' };
  return { kind: 'done', order: next };
}

type Copy = { zh: string; en: string };

/** The web's confirmation (`BuyerOrderPage.tsx` ACTION_COPY.accept), word for word. */
export const BUYER_ACCEPT_WORDS = {
  label: { zh: '验收通过', en: 'Accept' },
  confirm: { zh: '验收后平台会把钱放给对方，之后不能再提出争议。确定？', en: 'Once accepted, the platform releases the money to them and you can no longer dispute. Continue?' },
} as const;

/** What the phone says after 验收通过. */
export function buyerAcceptOutcomeWords(outcome: BuyerOrderAcceptOutcome): Copy {
  switch (outcome.kind) {
    case 'done':
      return outcome.order.environment === 'test'
        ? { zh: '已验收。这是测试订单，不动真钱。', en: 'Accepted. This is a test order; no real money moves.' }
        : { zh: '已验收，平台会把钱放给对方。', en: 'Accepted; the platform releases the money to them.' };
    case 'changed':
      return outcome.reason === ORDER_ERROR_CODES.disputeWindowClosed
        ? { zh: '验收期已经过了，订单已自动验收。页面已刷新。', en: 'The acceptance window has passed and the order was accepted automatically. The page was refreshed.' }
        : { zh: '这一步现在不能做了，页面已刷新。', en: 'This step is no longer available; the page was refreshed.' };
    case 'not_found':
      return { zh: '没有这笔订单，或者你没有权限看。', en: 'There is no such order, or you cannot see it.' };
    case 'needs_web':
      return { zh: '这一步要到网页上完成（可能要重新登录）。', en: 'Finish this step on the web (you may need to sign in again).' };
    case 'blocked':
      return outcome.reason === 'authentication_required'
        ? { zh: '请先登录。', en: 'Sign in first.' }
        : { zh: '这一步现在不能做了，页面已刷新。', en: 'This step is no longer available; the page was refreshed.' };
    default:
      // Sent but no answer: the server may have accepted it. Say only what is known; the page reads the order again.
      if (outcome.reason === 'network') {
        return { zh: '没有收到结果，已重新读取订单，请看订单状态。', en: 'No answer came back. The order was read again; check its status.' };
      }
      return outcome.retryable
        ? { zh: '没有验收成功，可以再点一次。', en: 'It did not go through; you can tap again.' }
        : { zh: '没有验收成功，请稍后再试，或者到网页上处理。', en: 'It did not go through. Try again later, or do it on the web.' };
  }
}

/** What is open for the buyer on the Web order page (the shared `orderActionsFor`), for the link's words. */
export type BuyerOrderNextOnWeb = 'pay' | 'accept_or_dispute' | 'accept' | 'refund' | 'cancel' | 'view';

export function buyerOrderNextOnWeb(order: OrderBuyerView, nowMs: number = Date.now()): BuyerOrderNextOnWeb {
  const actions = orderActionsFor(order, 'buyer', nowMs);
  if (actions.includes('pay')) return 'pay';
  if (actions.includes('accept') && actions.includes('open_dispute')) return 'accept_or_dispute';
  if (actions.includes('accept')) return 'accept';
  if (actions.includes('request_refund')) return 'refund';
  if (actions.includes('cancel')) return 'cancel';
  return 'view';
}
