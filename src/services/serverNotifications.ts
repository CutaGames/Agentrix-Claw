/**
 * 通知 from the server's own list (M-09): `GET /notifications` (newest first), `PUT /notifications/:id/read`
 * and `PUT /notifications/mark-all-read`. The phone used to poll `/notifications/recent`, which the backend
 * never had (M-22), so nothing the server wrote for the account ever reached the 通知 page.
 */
import { apiFetch } from './api';
import { twinPageKey, type TwinPage } from './twinPage';

export interface ServerNotification {
  id: string;
  /** payment | system | security | promotion | approval | transaction on today's backend. */
  type: string;
  title: string;
  body: string;
  read: boolean;
  /** Epoch ms; 0 when the server gave no readable time. */
  createdAt: number;
  /** An owner alert's kind from `data.alertKind` (`twin_lead`, `digest`, …); absent on other rows. */
  alertKind?: string;
  /**
   * fix7 F-2: what an owner alert is about (`data.ref`: the request's receipt id, the referral's id, …), so a notice is
   * left out of the 通知 count only while its own thing is listed on 需要你.
   */
  alertRef?: string;
  /**
   * M-18: a plan, ask or find notice (`data.kind`). The server writes its one sentence twice, Chinese as the title and
   * English as the message; the row shows what it is about and that sentence, both in the app's language.
   */
  topic?: { zh: string; en: string };
  sentence?: { zh: string; en: string };
  /** M-18: the 分身 page that notice is about. */
  opens?: ServerNotificationPage;
  /** M-43: which kind of plan, ask or find notice it is and which of its steps (`data.kind`, `data.node`), when the server said. */
  plan?: { kind: string; node: string };
}

/** A page of the four-zone 分身 stack, with what it needs to open (twinPage.ts). */
export type ServerNotificationPage = TwinPage;

export const SERVER_NOTIFICATIONS_LIMIT = 50;

export const SERVER_NOTIFICATIONS_QUERY_KEY = ['notifications', 'server'] as const;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function rowsOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const box = raw as { notifications?: unknown; data?: unknown };
    if (Array.isArray(box.notifications)) return box.notifications;
    if (Array.isArray(box.data)) return box.data;
  }
  return [];
}

/** What each kind of plan, ask or find notice is about, named as its list page is. */
const PLAN_NOTICE_TOPICS: ReadonlyMap<string, { zh: string; en: string }> = new Map([
  ['twin_huddle', { zh: '约个时间', en: 'Plan a time' }],
  ['twin_huddle_money', { zh: '约个时间', en: 'Plan a time' }],
  ['twin_huddle_fill', { zh: '约个时间', en: 'Plan a time' }],
  ['twin_huddle_series', { zh: '每周固定', en: 'Weekly plan' }],
  ['twin_ask', { zh: '问遍身边人', en: 'Ask around' }],
  ['twin_find', { zh: '帮我找人', en: 'Find someone' }],
  // FR-6: someone accepted my invite link (twin-friends). The sentence is in both languages like the others; it opens no page.
  ['twin_friend', { zh: '加朋友', en: 'Add a friend' }],
]);

/**
 * The page a plan, ask or find notice opens, from the ids the backend's notifiers put in `data`: a bill or a seat to
 * fill on a plan opens that plan, a seat someone was brought for opens that invitation, and the person a find would
 * introduce opens the introduction.
 */
function pageOf(data: Record<string, unknown>): ServerNotificationPage | null {
  const huddleId = text(data.huddleId);
  switch (text(data.kind)) {
    case 'twin_huddle':
      return huddleId ? { screen: 'TwinHuddleDetail', params: { id: huddleId } } : null;
    case 'twin_huddle_money':
      // A sheet that waits for my part opens the plan on the sheet; the notices that only report (held, declined, ...) open the plan.
      return huddleId ? { screen: 'TwinHuddleDetail', params: text(data.node) === 'ask' ? { id: huddleId, section: 'money' } : { id: huddleId } } : null;
    case 'twin_huddle_fill': {
      const personId = text(data.personId);
      // M-43: being asked to bring someone, and someone brought who waits for my yes, are answered on the plan's 「还缺人？」 card.
      const node = text(data.node);
      if (huddleId) return { screen: 'TwinHuddleDetail', params: node === 'ask_bridge' || node === 'agreed' ? { id: huddleId, section: 'fill' } : { id: huddleId } };
      return personId ? { screen: 'TwinHuddleFillInvite', params: { personId } } : null;
    }
    case 'twin_huddle_series': {
      const seriesId = text(data.seriesId);
      return seriesId ? { screen: 'TwinHuddleSeriesDetail', params: { id: seriesId } } : null;
    }
    case 'twin_ask': {
      const askId = text(data.askId);
      return askId ? { screen: 'TwinAskDetail', params: { id: askId } } : null;
    }
    case 'twin_find': {
      const findId = text(data.findId);
      const bridgeId = text(data.bridgeId);
      if (text(data.role) === 'candidate') return bridgeId ? { screen: 'TwinFindIntro', params: { bridgeId } } : null;
      // M-43: a friend who agreed to be introduced waits on the asker's page, down among the friends asked.
      return findId ? { screen: 'TwinFindDetail', params: text(data.node) === 'offered' ? { id: findId, section: 'offers' } : { id: findId } } : null;
    }
    default:
      return null;
  }
}

/** The backend sends the entity rows (`message` is the body). A row without an id is dropped. */
export function parseServerNotifications(raw: unknown): ServerNotification[] {
  const out: ServerNotification[] = [];
  for (const row of rowsOf(raw)) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const id = typeof item.id === 'number' ? String(item.id) : text(item.id);
    if (!id) continue;
    const created = typeof item.createdAt === 'number' ? item.createdAt : Date.parse(text(item.createdAt));
    const data = item.data && typeof item.data === 'object' ? (item.data as Record<string, unknown>) : {};
    const alertKind = text(data.alertKind);
    const title = text(item.title);
    const body = text(item.message) || text(item.body);
    const topic = PLAN_NOTICE_TOPICS.get(text(data.kind));
    const opens = topic ? pageOf(data) : null;
    const node = text(data.node);
    out.push({
      id,
      type: text(item.type) || 'system',
      title,
      body,
      read: item.read === true,
      createdAt: Number.isFinite(created) ? created : 0,
      ...(alertKind ? { alertKind } : {}),
      ...(alertKind && text(data.ref) ? { alertRef: text(data.ref) } : {}),
      ...(topic ? { topic } : {}),
      ...(topic && (title || body) ? { sentence: { zh: title || body, en: body || title } } : {}),
      ...(opens ? { opens } : {}),
      ...(topic && node ? { plan: { kind: text(data.kind), node } } : {}),
    });
  }
  return out;
}

/**
 * M-14: a 新留言 row opens the contacts Visitors left. The server's row carries it in `data.alertKind`; a push this
 * phone received while open is kept under its payload type.
 */
export function opensTwinLeads(row: { type: string; alertKind?: string }): boolean {
  return row.alertKind === 'twin_lead' || row.type === 'twin_lead';
}

/** M-28: another Agent's request (`OwnerAlertsService` kind `agent_request`), from the server or a push kept on the phone. */
export function opensAgentRequest(row: { type: string; alertKind?: string }): boolean {
  return row.alertKind === 'agent_request' || row.type === 'agent_request';
}

/** M-30: the friend's question a notice opens, or null when it opens something else. */
export function opensTwinAsk(row: { opens?: ServerNotificationPage }): string | null {
  return row.opens?.screen === 'TwinAskDetail' ? row.opens.params.id : null;
}

/** M-28 ⑤: an owner alert's body is the push's own 「打开 Agentrix 查看。」, which tells someone already in the app nothing. */
export function isPushOnlyBody(body: string): boolean {
  return /^打开 Agentrix 查看/.test(body.trim());
}

export function unreadServerNotifications(items: readonly { read: boolean }[]): number {
  return items.filter((item) => !item.read).length;
}

/**
 * desktop-sync writes one of these for every computer approval, under this title and without the approval's id
 * (backend `DesktopSyncService.createApproval`).
 */
export function isComputerApprovalNotice(row: { title: string }): boolean {
  return row.title.startsWith('Desktop approval required');
}

/**
 * M-13: the number on the 需要你 tab in M0 builds, computer approvals waiting for an answer plus unread notifications.
 * A computer approval also writes a notification; that one is left out, so the approval counts once. M-28: requests
 * from other Agents count while undecided, read or not; when they could be read, their notices are left out the same way.
 * M-30: friends' questions waiting for my own answer (their ids) count the same way, each once; the notice of a question
 * the list read before does not have yet still counts until the list is read again. M-43, C-44: so do the plans, weekly
 * plans, finds and invitations to be brought along whose turn is mine (the pages they open), each once, and a notice that
 * opens one of those pages is not counted a second time; a page whose list was not read yet is simply not in the list
 * given, and its notices count as before.
 */
export function needsYouCount(
  approvalsWaiting: number,
  rows: readonly NeedsYouNoticeRow[],
  agentRequestsWaiting: number | readonly string[] | null = null,
  asksWaiting: readonly string[] | null = null,
  pagesWaiting: readonly ServerNotificationPage[] | null = null,
): number {
  return needsYouCountTotal(needsYouCountParts(approvalsWaiting, rows, agentRequestsWaiting, asksWaiting, pagesWaiting));
}

/**
 * C-103 #4 (A5-19, coord chose 甲): what the 需要你 tab number is made of, kind by kind, so 需要你 can say it under its
 * decision cards (「另有 N 件新的：…」). The pages waiting are told apart by the page they open; their sum and every other
 * part are exactly what needsYouCount adds up.
 */
export interface NeedsYouCountPartsV1 {
  approvals: number;
  agentRequests: number;
  asks: number;
  plans: number;
  finds: number;
  referrals: number;
  notices: number;
}

export function needsYouCountTotal(parts: NeedsYouCountPartsV1): number {
  return parts.approvals + parts.agentRequests + parts.asks + parts.plans + parts.finds + parts.referrals + parts.notices;
}

function pagePart(page: ServerNotificationPage): 'asks' | 'plans' | 'finds' | 'referrals' {
  switch (page.screen) {
    case 'TwinAskDetail':
      return 'asks';
    case 'TwinFindDetail':
    case 'TwinFindIntro':
      return 'finds';
    case 'TwinReferrals':
      return 'referrals';
    default:
      return 'plans';
  }
}

/** One notice as the count reads it (a parsed server row, or a push kept on the phone). */
export type NeedsYouNoticeRow = {
  read: boolean;
  title: string;
  type?: string;
  alertKind?: string;
  alertRef?: string;
  opens?: ServerNotificationPage;
  createdAt?: number;
};

/**
 * fix7 F-2 (C-121): the 通知 row (and the tab) leave out only the notices of things 需要你 really lists, so that
 * 「通知页的未读数 = 通知那一行 + 需要你里列着的那几件事自己的未读通知」.
 * - Computer approvals: their notice has no approval id, so at most as many unread ones as approvals wait are left out,
 *   newest first; older ones (approvals already answered or past their time) count as notices.
 * - Requests from other Agents: given as the receipt ids of the cards 需要你 shows, only their notices are left out; given
 *   as a count (older callers), every request notice is, as before.
 */
export function needsYouCountParts(
  approvalsWaiting: number,
  rows: readonly NeedsYouNoticeRow[],
  agentRequestsWaiting: number | readonly string[] | null = null,
  asksWaiting: readonly string[] | null = null,
  pagesWaiting: readonly ServerNotificationPage[] | null = null,
): NeedsYouCountPartsV1 {
  const requestIds = Array.isArray(agentRequestsWaiting) ? new Set(agentRequestsWaiting as readonly string[]) : null;
  const requestCount = requestIds ? requestIds.size : (agentRequestsWaiting as number | null);
  const requestCounted = (row: NeedsYouNoticeRow) => {
    if (agentRequestsWaiting === null || !opensAgentRequest({ type: row.type ?? '', alertKind: row.alertKind })) return false;
    return requestIds ? row.alertRef !== undefined && requestIds.has(row.alertRef) : true;
  };
  const approvalNotices = rows
    .filter((row) => !row.read && isComputerApprovalNotice(row))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .slice(0, Math.max(0, approvalsWaiting));
  const approvalCounted = new Set<NeedsYouNoticeRow>(approvalNotices);
  const asks = new Set(asksWaiting ?? []);
  const askCounted = (row: { opens?: ServerNotificationPage }) => {
    const id = opensTwinAsk(row);
    return id !== null && asks.has(id);
  };
  const pages = new Set((pagesWaiting ?? []).map(twinPageKey));
  const pageCounted = (row: { opens?: ServerNotificationPage }) => row.opens !== undefined && pages.has(twinPageKey(row.opens));
  const notices = rows.filter(
    (row) =>
      !row.read &&
      !approvalCounted.has(row) &&
      !requestCounted(row) &&
      !askCounted(row) &&
      !pageCounted(row),
  );
  // Each page once (by its key), as before, sorted into the kind of page it is.
  const byKey = new Map((pagesWaiting ?? []).map((page) => [twinPageKey(page), page] as const));
  const parts: NeedsYouCountPartsV1 = { approvals: approvalsWaiting, agentRequests: requestCount ?? 0, asks: asks.size, plans: 0, finds: 0, referrals: 0, notices: notices.length };
  for (const page of byKey.values()) parts[pagePart(page)] += 1;
  return parts;
}

export async function fetchServerNotifications(limit: number = SERVER_NOTIFICATIONS_LIMIT): Promise<ServerNotification[]> {
  return parseServerNotifications(await apiFetch<unknown>(`/notifications?limit=${limit}`));
}

/** One read of the list for the 通知 page and for the number on the 需要你 tab (M-13). */
export const serverNotificationsQuery = {
  queryKey: SERVER_NOTIFICATIONS_QUERY_KEY,
  queryFn: () => fetchServerNotifications(),
  retry: 1,
};

export async function markServerNotificationRead(id: string): Promise<void> {
  await apiFetch<unknown>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' });
}

export async function markAllServerNotificationsRead(): Promise<void> {
  await apiFetch<unknown>('/notifications/mark-all-read', { method: 'PUT' });
}
