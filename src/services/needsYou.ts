/**
 * needsYou — the M0 home 需要你 (briefs/mobile-redesign-v1.md, owner 10-07 "口袋前台 + 遥控器"): everything that waits
 * for the owner, one card per decision. Pure (no React Native import): the screen passes what each source returned,
 * or null when that source is closed or failed, which hides only its own cards.
 *
 * Order: payments waiting for approval (soonest expiry first), requests from other people's Agents (newest first),
 * leads waiting two days, unpaid deposits and bookings within 24 hours (soonest first), goal check-ins, then the 事项
 * items (computer approvals, twin review) in their own order. Requests have no handled state in v0, so only those from
 * the last 7 days are shown, at most 10, and only while undecided (`undecidedAgentRequests`, M-28).
 */
import type { AgentCollaborationRelationshipViewV0, AgentCollaborationRequestViewV0 } from '../../shared/types/agent-collaboration';
import type { OwnerFollowUpsV1, OwnerGoalsListV0 } from '../../shared/types/owner-goals';
import { decodeSpendApprovalListV0, type SpendApprovalViewV0 } from '../../shared/types/spend-budget';
import type { HttpTransportV1 } from '../../shared/client/transport';
import type { MattersPendingItem } from './mattersPending';
import type { NeedsYouCountPartsV1 } from './serverNotifications';

type Lang = 'zh' | 'en';

/** 需要你's own read: payments, follow-ups and goals. Its requests come from the passport's read (AGENT_REQUESTS_QUERY_KEY). */
export const NEEDS_YOU_QUERY_KEY = ['m0', 'needs-you'] as const;

export type NeedsYouKindV0 =
  | 'spend_approval'
  | 'agent_request'
  | 'lead_no_reply'
  | 'deposit_unpaid'
  | 'booking_soon'
  | 'b_no_reply'
  | 'client_no_booking'
  | 'goal_check_in'
  | 'computer_approval'
  | 'twin_review'
  | 'twin_question'
  | 'twin_lead'
  | 'twin_huddle'
  | 'twin_ask'
  | 'twin_series'
  | 'twin_find'
  | 'twin_fill_invite'
  | 'twin_fill'
  | 'twin_money'
  | 'twin_referral';

export interface NeedsYouCardV0 {
  /** Unique across kinds: `<kind>:<id>`. */
  key: string;
  kind: NeedsYouKindV0;
  /** What the card's actions act on: approvalRef, receiptId, lead / booking ref, goalId or the 事项 id. */
  id: string;
  /** Plain text; counterpart and visitor words are outside content and are never rendered as markup. */
  title: string;
  detail: string | null;
  /** When it stops being actionable or comes due. */
  at: string | null;
  spend?: SpendApprovalViewV0;
  request?: AgentCollaborationRequestViewV0;
  draft?: { zh: string; en: string };
}

export interface NeedsYouSourcesV0 {
  approvals: readonly SpendApprovalViewV0[] | null;
  requests: readonly AgentCollaborationRequestViewV0[] | null;
  followUps: OwnerFollowUpsV1 | null;
  goals: OwnerGoalsListV0 | null;
  matters: readonly MattersPendingItem[] | null;
}

const REQUEST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const REQUEST_MAX = 10;
const TEXT_MAX = 80;

const clip = (text: string) => (text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text);
const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : Number.POSITIVE_INFINITY);
const usd = (cents: number) => `US$${(cents / 100).toFixed(2)}`;

export function buildNeedsYou(src: NeedsYouSourcesV0, nowMs: number): NeedsYouCardV0[] {
  const approvals: NeedsYouCardV0[] = [...(src.approvals ?? [])]
    .filter((a) => a.status === 'pending' && time(a.expiresAt) > nowMs)
    .sort((a, b) => time(a.expiresAt) - time(b.expiresAt))
    .map((a) => ({
      key: `spend_approval:${a.approvalRef}`,
      kind: 'spend_approval',
      id: a.approvalRef,
      title: `${clip(a.spend.payeeLabel)} · ${usd(a.spend.amountCents)}`,
      detail: a.spend.agentLabel ? clip(a.spend.agentLabel) : null,
      at: a.expiresAt,
      spend: a,
    }));

  const requests: NeedsYouCardV0[] = [...(src.requests ?? [])]
    .filter((r) => nowMs - time(r.receivedAt) <= REQUEST_WINDOW_MS)
    .sort((a, b) => time(b.receivedAt) - time(a.receivedAt))
    .slice(0, REQUEST_MAX)
    .map((r) => ({
      key: `agent_request:${r.receiptId}`,
      kind: 'agent_request',
      id: r.receiptId,
      title: `${clip(r.counterpartName)}: ${clip(r.message)}`,
      detail: r.proposedStartAt ?? null,
      at: r.receivedAt,
      request: r,
    }));

  const followUpOrder: Record<string, number> = { lead_no_reply: 0, deposit_unpaid: 1, booking_soon: 2, b_no_reply: 3, client_no_booking: 4 };
  const followUps: NeedsYouCardV0[] = [...(src.followUps?.cards ?? [])]
    .sort((a, b) => followUpOrder[a.kind] - followUpOrder[b.kind] || time(a.dueAt) - time(b.dueAt))
    .map((c) => ({
      key: `${c.kind}:${c.refId}`,
      kind: c.kind,
      id: c.refId,
      title: c.kind === 'lead_no_reply' ? clip(c.title ?? '') : c.startsAt ?? c.dueAt,
      detail: null,
      at: c.kind === 'booking_soon' ? c.startsAt ?? c.dueAt : c.dueAt,
      ...(c.draft ? { draft: c.draft } : {}),
    }));

  const goals: NeedsYouCardV0[] = (src.goals?.cards ?? []).map((c) => ({
    key: `goal_check_in:${c.goalId}`,
    kind: 'goal_check_in',
    id: c.goalId,
    title: clip(c.title),
    detail: null,
    at: c.dueAt,
  }));

  const matters: NeedsYouCardV0[] = (src.matters ?? [])
    .filter((m) => !m.expired)
    .map((m) => ({ key: m.key, kind: m.kind, id: m.id, title: clip(m.title), detail: m.detail, at: m.dueAt }));

  return [...approvals, ...requests, ...followUps, ...goals, ...matters];
}

/**
 * M-28: the requests still waiting for the owner. A sender with a tier has been decided; so has one the owner left a
 * stranger on this phone (`kept`: receiptId → when), because leaving someone a stranger writes nothing on the server.
 */
export function undecidedAgentRequests(
  requests: readonly AgentCollaborationRequestViewV0[],
  relationships: readonly AgentCollaborationRelationshipViewV0[],
  kept: Readonly<Record<string, number>>,
): AgentCollaborationRequestViewV0[] {
  const tiered = new Set(relationships.map((r) => `${r.identity.kind}:${r.identity.value}`));
  return requests.filter((r) => kept[r.receiptId] === undefined && !tiered.has(`${r.identity.kind}:${r.identity.value}`));
}

/** How many request cards 需要你 shows, for the number on its tab: the same window and cap as the cards. */
export function needsYouAgentRequestCount(
  requests: readonly AgentCollaborationRequestViewV0[],
  relationships: readonly AgentCollaborationRelationshipViewV0[],
  kept: Readonly<Record<string, number>>,
  nowMs: number,
): number {
  return needsYouAgentRequestIds(requests, relationships, kept, nowMs).length;
}

/**
 * fix7 F-2: the receipt ids of those cards, so only their own notices are left out of the 通知 count (a decided request's
 * notice, still unread, counts there like any other unread notice).
 */
export function needsYouAgentRequestIds(
  requests: readonly AgentCollaborationRequestViewV0[],
  relationships: readonly AgentCollaborationRelationshipViewV0[],
  kept: Readonly<Record<string, number>>,
  nowMs: number,
): string[] {
  const undecided = undecidedAgentRequests(requests, relationships, kept);
  return buildNeedsYou({ approvals: null, requests: undecided, followUps: null, goals: null, matters: null }, nowMs).map((card) => card.id);
}

export function needsYouCounts(cards: readonly NeedsYouCardV0[]): Partial<Record<NeedsYouKindV0, number>> {
  const out: Partial<Record<NeedsYouKindV0, number>> = {};
  for (const card of cards) out[card.kind] = (out[card.kind] ?? 0) + 1;
  return out;
}

/**
 * C-98 #2: a lead left without a message has no text, and its card read only its label. The card stays (the lead still
 * waits for an answer) and says so in the web's words (OwnerGoalsSection: 「有一条线索两天没回」).
 */
export const LEAD_NO_REPLY_NO_TEXT = { zh: '有一条线索两天没回', en: 'A lead has waited two days' } as const;

export function leadNoReplyLine(title: string | null | undefined, lang: Lang): string {
  const text = (title ?? '').trim();
  return text || LEAD_NO_REPLY_NO_TEXT[lang];
}

/**
 * C-103 #4 (A5-19, coord chose 甲): the tab's number counts what is new and goes away once handled (notices not read,
 * friends' questions, plans and referrals whose turn is mine, computer approvals, requests from other Agents); the line on
 * top of the page counted only the decision cards. This says the tab's number under that line, kind by kind, so the two
 * numbers read as two things: 「另有 N 件新的：…」 after the cards, 「有 N 件新的：…」 when there are no cards. N is the
 * tab's number. Nothing when it is zero or not worked out yet.
 */
export function needsYouNewLine(parts: NeedsYouCountPartsV1 | null, lang: Lang, afterCards: boolean): string | null {
  if (!parts) return null;
  // The same sum as needsYouCountTotal (serverNotifications.ts), written out so this file stays free of network code.
  const total = parts.approvals + parts.agentRequests + parts.asks + parts.plans + parts.finds + parts.referrals + parts.notices;
  if (total <= 0) return null;
  const list: string[] = [];
  const add = (count: number, zh: string, one: string, many: string) => {
    if (count > 0) list.push(lang === 'zh' ? `${count} ${zh}` : `${count} ${count === 1 ? one : many}`);
  };
  add(parts.approvals, '件电脑审批', 'computer approval', 'computer approvals');
  add(parts.agentRequests, '条别人 Agent 的请求', 'request from another Agent', 'requests from other Agents');
  add(parts.asks, '个朋友的问题等你答', "friend's question to answer", "friends' questions to answer");
  add(parts.plans, '件约时间的事轮到你', 'plan waiting for you', 'plans waiting for you');
  add(parts.finds, '件帮忙找人的事等你', 'find waiting for you', 'finds waiting for you');
  add(parts.referrals, '件转介等你处理', 'referral waiting for you', 'referrals waiting for you');
  // QA-26 (12-01): the 通知 row and the notices page count every unread notice (9), while this line counted the notice of a
  // plan already said above as that plan (「1 件约时间的事轮到你，8 条通知没读」), so the 8 and the 9 read as one number off by
  // one. When something else is listed first, the notices are 「别的通知」, the ones not already said.
  const others = list.length > 0;
  add(parts.notices, others ? '条别的通知没读' : '条通知没读', others ? 'other unread notice' : 'unread notice', others ? 'other unread notices' : 'unread notices');
  if (lang === 'zh') return `${afterCards ? '另有' : '有'} ${total} 件新的：${list.join('，')}。`;
  return `${afterCards ? 'Also ' : ''}${total} new: ${list.join(', ')}.`;
}

/**
 * T-29 (release-1203 gaps #5): the number on 需要你's 通知 row. The line on top said 「21 条通知没读」 while the row said 34:
 * the row counted every unread notice, the line left out the notices of things it counts on their own (a computer
 * approval, a request from another Agent, a friend's question or a plan that waits for me) and those of approvals and
 * requests already decided. The row now counts the same notices as the line (`parts.notices`), so the two agree; the
 * tab number is unchanged. Before the tab has worked its parts out (or in a build without them), the unread count as before.
 */
export function needsYouNoticesRowCount(parts: Pick<NeedsYouCountPartsV1, 'notices'> | null, unreadAll: number): number {
  return parts ? parts.notices : unreadAll;
}

/**
 * fix7 F-2: the 通知 page counts every unread notice (`unreadAll`); the 通知 row leaves out only the notices of things
 * 需要你 lists (needsYouCountParts). The difference is those notices, said on the page so the two numbers add up:
 * page = row + this. 0 before the parts are worked out, or when they are for a different list.
 */
export function notificationsListedOnNeedsYou(parts: Pick<NeedsYouCountPartsV1, 'notices'> | null, unreadAll: number): number {
  if (!parts) return 0;
  return Math.max(0, unreadAll - parts.notices);
}

export function notificationsUnreadLine(unread: number, listed: number): { zh: string; en: string } {
  if (listed <= 0 || listed > unread) return { zh: `${unread} 条未读`, en: `${unread} unread` };
  return {
    zh: `${unread} 条未读，其中 ${listed} 条说的是「需要你」里列着的事`,
    en: `${unread} unread, ${listed} of them about things listed on Needs you`,
  };
}

/** The line on top of 需要你: the decision cards, then what else is new (needsYouNewLine). */
export function needsYouHeadline(summary: string | null, newLine: string | null, lang: Lang): string | null {
  if (summary && newLine) return lang === 'zh' ? `${summary}${newLine}` : `${summary} ${newLine}`;
  return summary ?? newLine;
}

/** The line on top of the home: how many decisions wait, or that nothing does. */
export function needsYouSummary(cards: readonly NeedsYouCardV0[], lang: Lang): string {
  if (cards.length === 0) return lang === 'zh' ? '现在没有要你拍板的事。' : 'Nothing needs you right now.';
  const n = needsYouCounts(cards);
  const parts: string[] = [];
  const add = (count: number | undefined, zh: string, en: string) => { if (count) parts.push(lang === 'zh' ? `${count} ${zh}` : `${count} ${en}`); };
  add(n.spend_approval, '笔付款等批准', count1(n.spend_approval, 'payment to approve', 'payments to approve'));
  add(n.agent_request, '条别人 Agent 的请求', count1(n.agent_request, 'request from another Agent', 'requests from other Agents'));
  const followUpCount = (n.lead_no_reply ?? 0) + (n.deposit_unpaid ?? 0) + (n.booking_soon ?? 0) + (n.b_no_reply ?? 0) + (n.client_no_booking ?? 0);
  add(followUpCount || undefined, '件跟进', count1(followUpCount, 'follow-up', 'follow-ups'));
  add(n.goal_check_in, '个目标该复盘', count1(n.goal_check_in, 'goal to check in on', 'goals to check in on'));
  const matterCount = (n.computer_approval ?? 0) + (n.twin_review ?? 0) + (n.twin_question ?? 0);
  add(matterCount || undefined, '件电脑审批或分身复核', count1(matterCount, 'computer approval or twin review', 'computer approvals or twin reviews'));
  return lang === 'zh' ? `${cards.length} 件事要你拍板：${parts.join('，')}。` : `${cards.length} ${cards.length === 1 ? 'thing needs' : 'things need'} you: ${parts.join(', ')}.`;
}

function count1(count: number | undefined, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** `GET /spend-approvals?status=pending`; null when the budget is off (404), the call fails or the body does not decode. */
export async function readPendingSpendApprovals(deps: { transport: HttpTransportV1; baseUrl: string; token: string | null | undefined }, nowMs: number): Promise<SpendApprovalViewV0[] | null> {
  if (!deps.token) return null;
  try {
    const response = await deps.transport.request({
      method: 'GET',
      path: `${deps.baseUrl.replace(/\/+$/, '')}/spend-approvals?status=pending`,
      headers: { Accept: 'application/json', Authorization: `Bearer ${deps.token}`, 'X-Agentrix-Surface': 'mobile' },
    });
    if (response.status !== 200) return null;
    return decodeSpendApprovalListV0(response.body, nowMs)?.items ?? null;
  } catch {
    return null;
  }
}
