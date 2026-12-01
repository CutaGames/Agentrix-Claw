/**
 * mattersPending — 事项 → 待我处理 (M3-a; product doc 5.3 / 5.4 / 5.6).
 *
 * Pure (no React Native import): folds the backend reads into one list the
 * screen renders as is.
 *   - 电脑发来的审批: pending desktop-sync approvals (`GET /desktop-sync/state`).
 *     What the phone may do with each one comes from `mobileApprovalPolicy`
 *     (mirrors the backend response policy), so a button is shown only when
 *     the backend will accept it from the phone.
 *   - 分身复核: open Twin review items (`GET /v1/agents/:id/twin/review`),
 *     decided on Web (D16).
 *   - 分身答不上来的问题: for an owner with a one-tap twin, its open visitor
 *     questions (`pendingQuestions` of the 人人都有分身 home) in place of the
 *     queue above, answered on the phone (C-16 N-1).
 *   - 访客留了联系方式: contacts Visitors left that the owner has not
 *     accepted or declined yet (`GET /v1/agents/:id/twin/leads`), answered on
 *     the phone (M-15); the oldest first, ahead of the questions.
 *   - 约个时间: plans whose turn is mine (`needsMe` on the plans list): a
 *     friend answers or says whether they come, the one who started it picks
 *     the time (M-18). Due when that stage closes.
 *   - 朋友的问题等你回答: questions friends asked me that wait for my own
 *     answer (`needsMe` on the 问遍身边人 list), answered on the phone
 *     (M-30). Due when the question ends.
 *   - 每周固定、帮我找人、有人带你去、还缺人: a weekly plan to join, a find that waits for
 *     my answer or my nod, an invitation to be brought along, and a plan's call
 *     for people where I can bring someone or say yes to one brought (M-43).
 *     Each carries the card it shows (`card`: its words in both languages and
 *     the page 「去看」 opens), made by twinWaiting.ts from the same lists the
 *     number on the 需要你 tab counts, so the two agree.
 *   - 交接: no backend list exists yet, so nothing is shown for it (5.6
 *     "不可用就显示不可用", no invented rows).
 *
 * Order (5.3 "按过期时间排序"): items that expire come first, soonest first;
 * then items without an expiry by priority (critical → insight), oldest
 * first; expired approvals last (they can still be rejected, approval-card
 * contract v1). The questions a twin could not answer read newest first, the
 * order 复核 and the Web list them in (C-21).
 */
import type { MobileDesktopApproval } from './desktopSync';
import { mobileApprovalCapabilities, mobileApprovalStatus, type MobileApprovalCapabilities } from './mobileApprovalPolicy';
import type { MobileTwinReviewItem } from './twinReviewQueue';
import type { DigitalTwinReviewPriorityV1 } from '../../shared/types/digital-twin';
import type { DigitalTwinEveryonePendingQuestionV1 } from '../../shared/types/digital-twin-everyone';
import type { MobileTwinLead } from './twinLeads';
import type { TwinHuddleListItemV0 } from '../../shared/types/twin-huddle';
import type { TwinAskListItemV0 } from '../../shared/types/twin-ask';
import type { TwinFindListItemV0 } from '../../shared/types/twin-find';
import type { TwinHuddleFillInviteItemV0 } from '../../shared/types/twin-huddle-fill';
import type { TwinHuddleSeriesListItemV0 } from '../../shared/types/twin-huddle-series';
import { twinAsksWaitingForMe } from './twinAskView';
import { twinPageKey } from './twinPage';
import { twinFillCard, twinFillInviteCard, twinFindCard, twinMoneyCard, twinSeriesCard, twinSeriesWaiting, type TwinFillWaiting, type TwinMoneyWaiting, type TwinWaitingCard } from './twinWaiting';
import type { IntroductionCfViewV1 } from '../../shared/types/introduction';
import { referralReceivedCard, referralWaitingCard, referralWaitsForMyAnswer } from './introductionWords';

export type MattersPendingKind =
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
export type MattersPendingRisk = 'L0' | 'L1' | 'L2' | 'L3' | 'unknown';

export interface MattersPendingItem {
  /** Unique across kinds: `<kind>:<id>`. */
  key: string;
  kind: MattersPendingKind;
  id: string;
  title: string;
  detail: string | null;
  risk: MattersPendingRisk | null;
  priority: DigitalTwinReviewPriorityV1;
  /** When the item stops being actionable (approval `expiresAt`); null = no expiry. */
  dueAt: string | null;
  expired: boolean;
  createdAt: string | null;
  deviceId: string | null;
  /** Approvals only: exactly what the phone may send. Review items are decided on Web. */
  capabilities: MobileApprovalCapabilities | null;
  /** M-43, the twin things waiting for me that have no card of their own on the screen: what the card says and the page it opens. */
  card?: TwinWaitingCard;
}

const PRIORITY_RANK: Readonly<Record<DigitalTwinReviewPriorityV1, number>> = {
  critical: 0,
  action: 1,
  review: 2,
  insight: 3,
};

const KNOWN_RISK = new Set(['L0', 'L1', 'L2', 'L3']);

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
}

function approvalItem(approval: MobileDesktopApproval, now: number): MattersPendingItem | null {
  const id = String(approval?.approvalId ?? '').trim();
  if (!id) return null;
  // Contract projection (+ an unparsable expiry counts as expired); decided records are not shown.
  const status = mobileApprovalStatus(approval, now);
  if (status !== 'pending' && status !== 'expired') return null;
  const expiresAt = typeof approval.expiresAt === 'string' && approval.expiresAt ? approval.expiresAt : null;
  const expired = status === 'expired';
  const risk = String(approval.riskLevel ?? '');
  return {
    key: `computer_approval:${id}`,
    kind: 'computer_approval',
    id,
    title: typeof approval.title === 'string' && approval.title.trim() ? approval.title.trim() : id,
    detail: typeof approval.description === 'string' && approval.description.trim() ? approval.description.trim() : null,
    risk: KNOWN_RISK.has(risk) ? (risk as MattersPendingRisk) : 'unknown',
    priority: 'action',
    dueAt: expiresAt,
    expired,
    createdAt: typeof approval.requestedAt === 'string' ? approval.requestedAt : null,
    deviceId: typeof approval.deviceId === 'string' && approval.deviceId ? approval.deviceId : null,
    capabilities: mobileApprovalCapabilities(approval, now),
  };
}

function reviewItem(item: MobileTwinReviewItem): MattersPendingItem {
  return {
    key: `twin_review:${item.reviewRef}`,
    kind: 'twin_review',
    id: item.reviewRef,
    title: item.question,
    detail: null,
    risk: null,
    priority: item.priority,
    dueAt: null,
    expired: false,
    createdAt: item.createdAt,
    deviceId: null,
    capabilities: null,
  };
}

function questionItem(item: DigitalTwinEveryonePendingQuestionV1): MattersPendingItem {
  return {
    key: `twin_question:${item.reviewRef}`,
    kind: 'twin_question',
    id: item.reviewRef,
    title: item.question,
    detail: null,
    risk: null,
    priority: 'review',
    dueAt: null,
    expired: false,
    createdAt: item.askedAt,
    deviceId: null,
    capabilities: null,
  };
}

/** A contact not answered yet; the card shows the visitor's message, never the contact itself. */
function leadItem(lead: MobileTwinLead): MattersPendingItem | null {
  if (lead.state !== 'new') return null;
  return {
    key: `twin_lead:${lead.id}`,
    kind: 'twin_lead',
    id: lead.id,
    title: lead.message,
    detail: null,
    risk: null,
    priority: 'action',
    dueAt: null,
    expired: false,
    createdAt: lead.createdAt || null,
    deviceId: null,
    capabilities: null,
  };
}

/** A plan whose turn is mine. The card names it from the plan itself, in the app's language. */
function huddleItem(plan: TwinHuddleListItemV0): MattersPendingItem | null {
  if (!plan.needsMe) return null;
  return {
    key: `twin_huddle:${plan.id}`,
    kind: 'twin_huddle',
    id: plan.id,
    title: '',
    detail: null,
    risk: null,
    priority: 'action',
    dueAt: plan.stageEndsAt,
    expired: false,
    createdAt: plan.createdAt,
    deviceId: null,
    capabilities: null,
  };
}

/** A friend's question waiting for my own answer; the card adds its topic in the app's language. */
function askItem(ask: TwinAskListItemV0): MattersPendingItem {
  return {
    key: `twin_ask:${ask.id}`,
    kind: 'twin_ask',
    id: ask.id,
    title: ask.question,
    detail: null,
    risk: null,
    priority: 'action',
    dueAt: ask.endsAt,
    expired: false,
    createdAt: ask.createdAt,
    deviceId: null,
    capabilities: null,
  };
}

/** A weekly plan I was invited to. The list does not say when the invitation lapses, so there is no time left to show. */
function seriesItem(item: TwinHuddleSeriesListItemV0, now: number): MattersPendingItem | null {
  if (!twinSeriesWaiting(item)) return null;
  return twinThing(`twin_series:${item.id}`, 'twin_series', item.id, twinSeriesCard(item, new Date(now)), null, item.createdAt);
}

/** A find that waits for my answer (the friend asked, the person introduced) or my nod (the one who asked). Due when it ends. */
function findItem(item: TwinFindListItemV0): MattersPendingItem | null {
  if (!item.needsMe) return null;
  const card = twinFindCard(item);
  if (card === null) return null;
  const page = twinPageKey(card.page);
  return twinThing(`twin_find:${page}`, 'twin_find', page, card, item.endsAt, item.createdAt);
}

/** A friend would like to bring me along. The list says when the plan starts, not when the invitation ends. */
function fillInviteItem(item: TwinHuddleFillInviteItemV0, now: number): MattersPendingItem | null {
  if (!item.needsMe) return null;
  return twinThing(`twin_fill_invite:${item.id}`, 'twin_fill_invite', item.id, twinFillInviteCard(item, new Date(now)), null, null);
}

/** A plan's call for people where I can bring someone or say yes to one brought. Due when the call ends. */
function fillItem(fill: TwinFillWaiting): MattersPendingItem {
  return twinThing(`twin_fill:${fill.huddleId}`, 'twin_fill', fill.huddleId, twinFillCard(fill), fill.endsAt, null);
}

/** A plan's bookkeeping sheet that waits for my part. Due when the soonest of them lapses. */
function moneyItem(money: TwinMoneyWaiting): MattersPendingItem {
  return twinThing(`twin_money:${money.huddleId}`, 'twin_money', money.huddleId, twinMoneyCard(money), money.endsAt, null);
}
/** A5: a referral the client agreed to, waiting for my approval; the card opens 转介. Due when the referral lapses. */
function referralItem(item: IntroductionCfViewV1): MattersPendingItem | null {
  // A5-12: and one sent my way that waits for my answer, as a peer with an account.
  if (referralWaitsForMyAnswer(item)) return twinThing(`twin_referral:${item.id}`, 'twin_referral', item.id, referralReceivedCard(item), item.expiresAt, item.approvedAt ?? item.createdAt);
  if (item.role !== 'introducer' || item.status !== 'c_consented') return null;
  return twinThing(`twin_referral:${item.id}`, 'twin_referral', item.id, referralWaitingCard(item), item.expiresAt, item.consentedAt ?? item.createdAt);
}

function twinThing(key: string, kind: MattersPendingKind, id: string, card: TwinWaitingCard, dueAt: string | null, createdAt: string | null): MattersPendingItem {
  return { key, kind, id, title: '', detail: null, risk: null, priority: 'action', dueAt, expired: false, createdAt, deviceId: null, capabilities: null, card };
}

function group(item: MattersPendingItem): number {
  if (item.expired) return 2;
  return item.dueAt ? 0 : 1;
}

export function compareMattersPending(a: MattersPendingItem, b: MattersPendingItem): number {
  const byGroup = group(a) - group(b);
  if (byGroup !== 0) return byGroup;
  if (group(a) !== 1) {
    const byDue = (parseTime(a.dueAt) ?? 0) - (parseTime(b.dueAt) ?? 0);
    if (byDue !== 0) return byDue;
  }
  const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (byPriority !== 0) return byPriority;
  const byCreated = (parseTime(a.createdAt) ?? Number.MAX_SAFE_INTEGER) - (parseTime(b.createdAt) ?? Number.MAX_SAFE_INTEGER);
  if (byCreated !== 0) return a.kind === 'twin_question' && b.kind === 'twin_question' ? -byCreated : byCreated;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

export function buildMattersPending(input: {
  approvals?: readonly MobileDesktopApproval[] | null;
  twinReview?: readonly MobileTwinReviewItem[] | null;
  twinQuestions?: readonly DigitalTwinEveryonePendingQuestionV1[] | null;
  twinLeads?: readonly MobileTwinLead[] | null;
  twinHuddles?: readonly TwinHuddleListItemV0[] | null;
  twinAsks?: readonly TwinAskListItemV0[] | null;
  twinSeries?: readonly TwinHuddleSeriesListItemV0[] | null;
  twinFinds?: readonly TwinFindListItemV0[] | null;
  twinFillInvites?: readonly TwinHuddleFillInviteItemV0[] | null;
  twinFills?: readonly TwinFillWaiting[] | null;
  twinMoneys?: readonly TwinMoneyWaiting[] | null;
  /** A5: the owner's customer-first referrals (only the ones waiting for my approval make a card). */
  twinReferrals?: readonly IntroductionCfViewV1[] | null;
  now?: number;
}): MattersPendingItem[] {
  const now = input.now ?? Date.now();
  const seen = new Set<string>();
  const items: MattersPendingItem[] = [];
  const push = (item: MattersPendingItem | null) => {
    if (!item || seen.has(item.key)) return;
    seen.add(item.key);
    items.push(item);
  };
  for (const approval of input.approvals ?? []) push(approvalItem(approval, now));
  for (const review of input.twinReview ?? []) push(reviewItem(review));
  for (const question of input.twinQuestions ?? []) push(questionItem(question));
  for (const lead of input.twinLeads ?? []) push(leadItem(lead));
  for (const plan of input.twinHuddles ?? []) push(huddleItem(plan));
  for (const ask of twinAsksWaitingForMe(input.twinAsks ?? [], now)) push(askItem(ask));
  for (const series of input.twinSeries ?? []) push(seriesItem(series, now));
  for (const find of input.twinFinds ?? []) push(findItem(find));
  for (const invite of input.twinFillInvites ?? []) push(fillInviteItem(invite, now));
  for (const fill of input.twinFills ?? []) push(fillItem(fill));
  for (const money of input.twinMoneys ?? []) push(moneyItem(money));
  for (const referral of input.twinReferrals ?? []) push(referralItem(referral));
  return items.sort(compareMattersPending);
}

/** The computer's state as 需要你 reads it; the number on its tab reads it again under the same key (M-13). */
export const DESKTOP_STATE_KEY = ['four-zone', 'desktop-state'] as const;

/** M-13: computer approvals still waiting for a yes or no. An expired one stays on the list but is not counted. */
export function computerApprovalsWaiting(approvals: readonly MobileDesktopApproval[] | null | undefined, now: number): number {
  const waiting = (approval: MobileDesktopApproval) =>
    String(approval?.approvalId ?? '').trim() !== '' && mobileApprovalStatus(approval, now) === 'pending';
  return (approvals ?? []).filter(waiting).length;
}

/** "还剩 5 分钟" / "5 min left" / "已过期"; null when there is no expiry. */
export function mattersDueLabel(item: Pick<MattersPendingItem, 'dueAt' | 'expired'>, now: number, lang: 'zh' | 'en'): string | null {
  if (item.expired) return lang === 'zh' ? '已过期' : 'Expired';
  const due = parseTime(item.dueAt);
  if (due === null) return null;
  const minutes = Math.max(1, Math.ceil((due - now) / 60_000));
  if (minutes < 60) return lang === 'zh' ? `还剩 ${minutes} 分钟` : `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return lang === 'zh' ? `还剩 ${hours} 小时` : `${hours} h left`;
  const days = Math.floor(hours / 24);
  return lang === 'zh' ? `还剩 ${days} 天` : `${days} d left`;
}
