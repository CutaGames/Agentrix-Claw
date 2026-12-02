/**
 * What waits for me on the 分身 pages (M-43, C-44), besides the friends' questions (twinAskView.ts): a plan whose turn is
 * mine, a weekly plan to join, a question a friend asked me or wants to introduce me for, an invitation to be brought
 * along, and, on a plan that is set, the chance to bring someone or to say yes or not this time to someone brought.
 * Each of those used to be told only by its notice, so reading the notice made the number on the 需要你 tab drop while the
 * thing was still open, 待我处理 did not list it, and answering it left the notice unread. Pure (no React Native import):
 * the screens and the tab bar pass what each list returned; a list that was not read yet is simply left out.
 *
 * Every waiting thing is named by the page that opens it (`TwinPage`), the same page its notice opens, so a
 * list and a notice can be told to mean one thing.
 */
import type { ServerNotification } from './serverNotifications';
import { twinPageKey, type TwinPage } from './twinPage';
import type { TwinFindListItemV0 } from '../../shared/types/twin-find';
import {
  TWIN_HUDDLE_FILL_FIXED_PHRASES_V0,
  TWIN_HUDDLE_FILL_LIMITS_V0,
  type TwinHuddleFillInviteItemV0,
  type TwinHuddleFillViewV0,
} from '../../shared/types/twin-huddle-fill';
import { TWIN_HUDDLE_KIND_PHRASES_V0, type TwinHuddleListItemV0 } from '../../shared/types/twin-huddle';
import type { TwinHuddleSeriesListItemV0 } from '../../shared/types/twin-huddle-series';
import { TWIN_HUDDLE_MONEY_LIMITS_V0, twinHuddleMoneyPhraseV0, type TwinHuddleMoneyKindV0, type TwinHuddleMoneyViewV0 } from '../../shared/types/twin-huddle-money';
import { TWIN_HUDDLE_FILL_INVITE_COPY, twinHuddleFillStartWords } from './twinHuddleFill';
import { twinHuddleSeriesStatusWords, twinHuddleSeriesWeeklyWords } from './twinHuddleSeriesView';
import { twinFindOpenTarget, twinFindRowWords, twinFindStatusWords } from './twinFindView';

type Words = { en: string; zh: string };

/** What a card on 待我处理 says and where 「去看」 goes. `lines` are under the title, each in the language the app shows. */
export interface TwinWaitingCard {
  title: Words;
  lines: readonly (Words | string)[];
  page: TwinPage;
}

// ── What waits for me, list by list ───────────────────────────────────────────────

/** A weekly plan I was invited to and can still join. The one I started, and the one that has run its term, are not waiting for me. */
export function twinSeriesWaiting(item: Pick<TwinHuddleSeriesListItemV0, 'role' | 'status' | 'needsMe'>): boolean {
  return item.role === 'member' && item.status === 'active' && item.needsMe;
}

/** A plan that is set and has an open call for people, and what it wants from me: to bring someone, or to answer one who is willing. */
export interface TwinFillWaiting {
  huddleId: string;
  role: 'bridge' | 'initiator';
  /** When the call for people ends. */
  endsAt: string | null;
  /** C-81 #3: the sentence of the newest notice of this step, which names the friend (D-75) when the server knows the name. */
  named?: Words;
}

/** What the call for people on a plan wants from me, from the fill view; null when nothing, or while there is no open call. */
export function twinFillWaitingOf(
  view: TwinHuddleFillViewV0 | null | undefined,
  rows?: readonly Pick<ServerNotification, 'plan' | 'opens' | 'createdAt' | 'sentence'>[],
): TwinFillWaiting | null {
  if (!view || view.fill === null || view.fill.state !== 'open') return null;
  const waiting = (role: TwinFillWaiting['role']): TwinFillWaiting => {
    const named = rows ? twinFillNamedWords(rows, view.huddleId, role) : null;
    return { huddleId: view.huddleId, role, endsAt: view.fill!.endsAt, ...(named ? { named } : {}) };
  };
  if (view.role === 'bridge' && view.canBring) return waiting('bridge');
  if (view.role === 'initiator' && view.people.some((person) => person.canDecide)) return waiting('initiator');
  return null;
}

/**
 * C-81 #3: the card said 「朋友带来了一位，等你点头。」 where the notice of the same step said 「QATwinB带来了一位，等你点头。」. The list the
 * card is made from has no name, so the card says what the newest notice of its step says: the server wrote that sentence with
 * the name when it knew one (D-75), and the plain fixed sentence when not. Read or not, newest first; none keeps the fixed one.
 */
export function twinFillNamedWords(
  rows: readonly Pick<ServerNotification, 'plan' | 'opens' | 'createdAt' | 'sentence'>[],
  huddleId: string,
  role: TwinFillWaiting['role'],
): Words | null {
  const node = role === 'bridge' ? 'ask_bridge' : 'agreed';
  const found = [...rows]
    .sort((a, b) => b.createdAt - a.createdAt)
    .find((row) => row.plan?.kind === 'twin_huddle_fill' && row.plan.node === node && huddleOf(row) === huddleId && row.sentence !== undefined);
  const sentence = found?.sentence;
  return sentence && sentence.zh.trim() !== '' && sentence.en.trim() !== '' ? { zh: sentence.zh, en: sentence.en } : null;
}

/** A plan with a bookkeeping sheet that waits for my part (D-112 #3, left out of M-43): the kind when all of them are one kind. */
export interface TwinMoneyWaiting {
  huddleId: string;
  kind: TwinHuddleMoneyKindV0 | null;
  /** When the soonest of those sheets lapses. */
  endsAt: string | null;
}

/** What the sheets of a plan want from me, from its money view: the ones still open whose part I can answer now. */
export function twinMoneyWaitingOf(view: TwinHuddleMoneyViewV0 | null | undefined): TwinMoneyWaiting | null {
  if (!view) return null;
  const waiting = view.bills.filter((bill) => bill.status === 'open' && bill.canDecide);
  if (waiting.length === 0) return null;
  const kinds = [...new Set(waiting.map((bill) => bill.kind))];
  const soonest = waiting.map((bill) => bill.expiresAt).sort()[0] ?? null;
  return { huddleId: view.huddleId, kind: kinds.length === 1 ? kinds[0] : null, endsAt: soonest };
}

/** The page a find row opens: the person introduced has their own, keyed by the friend's row. The one who asked goes to the friends who agreed. */
export function twinFindPage(item: Pick<TwinFindListItemV0, 'role' | 'id' | 'bridgeId' | 'needsMe'>): TwinPage | null {
  const target = twinFindOpenTarget(item);
  if (target === null) return null;
  if (target.screen === 'intro') return { screen: 'TwinFindIntro', params: { bridgeId: target.bridgeId } };
  return { screen: 'TwinFindDetail', params: item.role === 'asker' && item.needsMe ? { id: target.id, section: 'offers' } : { id: target.id } };
}

export function twinPlanPage(plan: Pick<TwinHuddleListItemV0, 'id'>): TwinPage {
  return { screen: 'TwinHuddleDetail', params: { id: plan.id } };
}

export function twinFillPage(fill: Pick<TwinFillWaiting, 'huddleId'>): TwinPage {
  return { screen: 'TwinHuddleDetail', params: { id: fill.huddleId, section: 'fill' } };
}

export function twinMoneyPage(money: Pick<TwinMoneyWaiting, 'huddleId'>): TwinPage {
  return { screen: 'TwinHuddleDetail', params: { id: money.huddleId, section: 'money' } };
}

export interface TwinWaitingLists {
  plans?: readonly TwinHuddleListItemV0[] | null;
  series?: readonly TwinHuddleSeriesListItemV0[] | null;
  finds?: readonly TwinFindListItemV0[] | null;
  fillInvites?: readonly TwinHuddleFillInviteItemV0[] | null;
  fills?: readonly TwinFillWaiting[] | null;
  moneys?: readonly TwinMoneyWaiting[] | null;
}

/** The pages whose turn is mine, each once, from the lists that were read. */
export function twinPagesWaiting(lists: TwinWaitingLists): TwinPage[] {
  const pages: TwinPage[] = [];
  const seen = new Set<string>();
  const add = (page: TwinPage | null) => {
    if (page === null || seen.has(twinPageKey(page))) return;
    seen.add(twinPageKey(page));
    pages.push(page);
  };
  for (const plan of lists.plans ?? []) if (plan.needsMe) add(twinPlanPage(plan));
  for (const item of lists.series ?? []) if (twinSeriesWaiting(item)) add({ screen: 'TwinHuddleSeriesDetail', params: { id: item.id } });
  for (const item of lists.finds ?? []) if (item.needsMe) add(twinFindPage(item));
  for (const item of lists.fillInvites ?? []) if (item.needsMe) add({ screen: 'TwinHuddleFillInvite', params: { personId: item.id } });
  for (const fill of lists.fills ?? []) add(twinFillPage(fill));
  for (const money of lists.moneys ?? []) add(twinMoneyPage(money));
  return pages;
}

// ── The cards on 待我处理 ──────────────────────────────────────────────────────────

/** A weekly plan to join: what it is and when, then 「等你决定加不加入」, the words its row on the list has. */
export function twinSeriesCard(item: TwinHuddleSeriesListItemV0, now: Date): TwinWaitingCard {
  const kind = TWIN_HUDDLE_KIND_PHRASES_V0[item.kind];
  const weekly = twinHuddleSeriesWeeklyWords(item.first);
  return {
    title: { en: `${kind.en} · ${weekly.en}`, zh: `${kind.zh} · ${weekly.zh}` },
    lines: [twinHuddleSeriesStatusWords(item, now)],
    page: { screen: 'TwinHuddleSeriesDetail', params: { id: item.id } },
  };
}

/** A find that waits for me: the words its row on the list has. A question about looking for a partner stays unwritten here too. */
export function twinFindCard(item: TwinFindListItemV0): TwinWaitingCard | null {
  const page = twinFindPage(item);
  if (page === null) return null;
  const words = twinFindRowWords(item);
  return { title: words.label, lines: [words.question, twinFindStatusWords(item)], page };
}

/** An invitation to be brought along: no name for the friend (the list does not carry one), what and when, and what it waits for. */
export function twinFillInviteCard(item: TwinHuddleFillInviteItemV0, now: Date): TwinWaitingCard {
  const kind = TWIN_HUDDLE_KIND_PHRASES_V0[item.kind];
  const when = twinHuddleFillStartWords(item.startAt, now);
  return {
    title: TWIN_HUDDLE_FILL_FIXED_PHRASES_V0.askBrought,
    lines: [{ en: `${kind.en} · ${when.en}`, zh: `${kind.zh} · ${when.zh}` }, TWIN_HUDDLE_FILL_INVITE_COPY[item.state]],
    page: { screen: 'TwinHuddleFillInvite', params: { personId: item.id } },
  };
}

/** The call for people on a plan: the sentence its notice says, to the friend asked to bring someone or to the organizer to answer. */
export function twinFillCard(fill: TwinFillWaiting): TwinWaitingCard {
  return {
    title: fill.named ?? (fill.role === 'bridge' ? TWIN_HUDDLE_FILL_FIXED_PHRASES_V0.askBridge : TWIN_HUDDLE_FILL_FIXED_PHRASES_V0.agreed),
    lines: [],
    page: twinFillPage(fill),
  };
}

/** The sheet that waits for my part: the sentence its notice says, with the kind of sheet when it is one kind. */
export function twinMoneyCard(money: TwinMoneyWaiting): TwinWaitingCard {
  return { title: twinHuddleMoneyPhraseV0('ask', money.kind), lines: [], page: twinMoneyPage(money) };
}

// ── Which plans to read the call for people of ─────────────────────────────────────

/** How many plans' calls for people the tab reads; the newest named by a notice come first. */
export const TWIN_FILL_CANDIDATES_MAX = 4;

/** A call for people lasts 48 hours at most; a notice older than that, with some room, cannot be about one still open. */
const FILL_NOTICE_MAX_AGE_MS = TWIN_HUDDLE_FILL_LIMITS_V0.windowMs + 12 * 60 * 60 * 1000;

/** How many plans' sheets the tab reads, and how old a notice can be and still be about one that is open (a sheet lapses in 72 hours). */
export const TWIN_MONEY_CANDIDATES_MAX = 4;
const MONEY_NOTICE_MAX_AGE_MS = TWIN_HUDDLE_MONEY_LIMITS_V0.confirmWindowMs + 12 * 60 * 60 * 1000;

/** The fill steps whose answer is the plan's own fill view: bring someone, or say yes or no to someone willing. */
const FILL_VIEW_STEPS: readonly string[] = ['ask_bridge', 'agreed'];

/** The plan a notice is about, when it opens one. */
function huddleOf(row: Pick<ServerNotification, 'opens'>): string | null {
  return row.opens?.screen === 'TwinHuddleDetail' ? row.opens.params.id : null;
}

/**
 * The plans whose call for people can be waiting for me. There is no list of them, so they are found by the notices that
 * ask something of me (to bring someone, or to answer one who is willing), read or not, newest first, each plan once and
 * only while such a notice can still be about an open call.
 */
export function twinFillCandidates(
  rows: readonly Pick<ServerNotification, 'plan' | 'opens' | 'createdAt'>[],
  now: number,
  limit: number = TWIN_FILL_CANDIDATES_MAX,
): string[] {
  const out: string[] = [];
  for (const row of [...rows].sort((a, b) => b.createdAt - a.createdAt)) {
    const id = huddleOf(row);
    if (id === null || row.plan?.kind !== 'twin_huddle_fill' || !FILL_VIEW_STEPS.includes(row.plan.node) || out.includes(id)) continue;
    if (row.createdAt > 0 && now - row.createdAt > FILL_NOTICE_MAX_AGE_MS) continue;
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The plans whose sheet can be waiting for my part. There is no list of sheets, so they are found like the calls for people:
 * by the notices that ask me to confirm my part, read or not, newest first, each plan once, while such a notice can still be
 * about an open sheet.
 */
export function twinMoneyCandidates(
  rows: readonly Pick<ServerNotification, 'plan' | 'opens' | 'createdAt'>[],
  now: number,
  limit: number = TWIN_MONEY_CANDIDATES_MAX,
): string[] {
  const out: string[] = [];
  for (const row of [...rows].sort((a, b) => b.createdAt - a.createdAt)) {
    const id = huddleOf(row);
    if (id === null || row.plan?.kind !== 'twin_huddle_money' || row.plan.node !== 'ask' || out.includes(id)) continue;
    if (row.createdAt > 0 && now - row.createdAt > MONEY_NOTICE_MAX_AGE_MS) continue;
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

// ── Notices whose thing is done ────────────────────────────────────────────────────

/**
 * Which notice steps ask something of me, by the kind the server wrote (`data.kind`); the others only report. A step is
 * done when the list it comes from says the thing no longer waits for me (`twinNoticesDone`).
 */
const NOTICE_STEPS_THAT_ASK: Readonly<Record<string, readonly string[]>> = {
  twin_huddle: ['answer', 'pick', 'confirm'],
  twin_huddle_series: ['invite'],
  twin_huddle_fill: ['ask_bridge', 'ask_brought', 'agreed'],
  twin_find: ['asked', 'intro', 'offered'],
  twin_huddle_money: ['ask'],
};

/** One list as it was read: what it held, and when (the phone's clock). */
export interface TwinListRead<T> {
  items: readonly T[];
  readAt: number;
}

export interface TwinWaitingReads {
  plans: TwinListRead<TwinHuddleListItemV0> | null;
  series: TwinListRead<TwinHuddleSeriesListItemV0> | null;
  finds: TwinListRead<TwinFindListItemV0> | null;
  fillInvites: TwinListRead<TwinHuddleFillInviteItemV0> | null;
  /** A plan's fill view by the plan's id; a view that could not be read is `null` and says nothing. */
  fillViews: ReadonlyMap<string, { view: TwinHuddleFillViewV0 | null; readAt: number }>;
  /** A plan's money view by the plan's id; a view that could not be read is `null` and says nothing. */
  moneyViews?: ReadonlyMap<string, { view: TwinHuddleMoneyViewV0 | null; readAt: number }>;
}

/**
 * The unread notices that asked something of me and whose thing is done, so they can be marked read (M-43: after A had
 * introduced and all three had agreed, 「有朋友想请你帮忙找人」 stayed unread and the tab kept counting it). A notice is
 * done only when the list it is about was read after the phone first saw the notice (`seenAt`, the phone's clock, so a
 * clock that is off does not matter) and that list says the thing no longer waits for me. The plans and the finds are
 * listed a page at a time, so for them the list has to hold the thing and say it is not waiting; the weekly plans and
 * the invitations come whole and newest first, so for them a thing the list no longer has (declined, lapsed, ended) is
 * done too. A list that was not read, or a notice the phone has not seen yet, says nothing.
 */
export function twinNoticesDone(rows: readonly ServerNotification[], reads: TwinWaitingReads, seenAt: (id: string) => number | null): string[] {
  const done: string[] = [];
  for (const row of rows) {
    if (row.read || !row.plan || !row.opens) continue;
    if (!(NOTICE_STEPS_THAT_ASK[row.plan.kind] ?? []).includes(row.plan.node)) continue;
    const seen = seenAt(row.id);
    if (seen === null) continue;
    const key = twinPageKey(row.opens);
    /** What the list held, when it was read after the notice was first seen. */
    const held = <T>(list: TwinListRead<T> | null): readonly T[] | null => (list !== null && list.readAt > seen ? list.items : null);
    const { kind, node } = row.plan;
    let isDone = false;
    if (kind === 'twin_huddle') {
      isDone = (held(reads.plans) ?? []).some((plan) => twinPageKey(twinPlanPage(plan)) === key && !plan.needsMe);
    } else if (kind === 'twin_huddle_series') {
      const items = held(reads.series);
      isDone = items !== null && !items.some((one) => twinPageKey({ screen: 'TwinHuddleSeriesDetail', params: { id: one.id } }) === key && twinSeriesWaiting(one));
    } else if (kind === 'twin_find') {
      isDone = (held(reads.finds) ?? []).some((one) => {
        const page = twinFindPage(one);
        return page !== null && twinPageKey(page) === key && !one.needsMe;
      });
    } else if (kind === 'twin_huddle_fill' && node === 'ask_brought') {
      const items = held(reads.fillInvites);
      isDone = items !== null && !items.some((one) => twinPageKey({ screen: 'TwinHuddleFillInvite', params: { personId: one.id } }) === key && one.needsMe);
    } else if (kind === 'twin_huddle_money') {
      const huddleId = huddleOf(row);
      const read = huddleId === null ? undefined : reads.moneyViews?.get(huddleId);
      isDone = read !== undefined && read.view !== null && read.readAt > seen && twinMoneyWaitingOf(read.view) === null;
    } else if (kind === 'twin_huddle_fill' && FILL_VIEW_STEPS.includes(node)) {
      const huddleId = huddleOf(row);
      const read = huddleId === null ? undefined : reads.fillViews.get(huddleId);
      isDone = read !== undefined && read.view !== null && read.readAt > seen && twinFillWaitingOf(read.view) === null;
    }
    if (isDone) done.push(row.id);
  }
  return done;
}
