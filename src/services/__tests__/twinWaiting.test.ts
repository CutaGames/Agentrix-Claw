/**
 * C-41 M-43, C-44: a weekly plan to join, a find that waited for my answer or my nod, an invitation to be brought along,
 * someone brought who waits for my yes, and a plan whose time I had to pick were told only by their notices. Reading the
 * notice made the number on the 需要你 tab drop while the thing was still open, 待我处理 did not list them, the page they
 * open was one or two screens below, and answering one left its notice unread (A introduced, all three agreed, and 「有朋友想
 * 请你帮忙找人」 was still counted). Each now waits as a card under 待我处理, counts once on the tab, opens on the part that
 * asks me, and its notice is marked read once the thing is done.
 */
import { jest, describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import { needsYouCount, parseServerNotifications, type ServerNotification } from '../serverNotifications';
import { buildMattersPending, mattersDueLabel } from '../mattersPending';
import { twinPageKey, type TwinPage } from '../twinPage';
import {
  twinFillCandidates,
  twinFillCard,
  twinFillInviteCard,
  twinFillWaitingOf,
  twinFindCard,
  twinFindPage,
  twinNoticesDone,
  twinPagesWaiting,
  twinSeriesCard,
  twinSeriesWaiting,
  type TwinFillWaiting,
  type TwinWaitingReads,
} from '../twinWaiting';
import { TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0, type TwinHuddleFillInviteItemV0, type TwinHuddleFillViewV0 } from '../../../shared/types/twin-huddle-fill';
import type { TwinFindListItemV0 } from '../../../shared/types/twin-find';
import type { TwinHuddleListItemV0 } from '../../../shared/types/twin-huddle';
import type { TwinHuddleSeriesListItemV0 } from '../../../shared/types/twin-huddle-series';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

// Friday 27 November 2026, 11:00 local time (the day names below do not depend on the time zone).
const NOW = new Date(2026, 10, 27, 11, 0);
const HOUR = 60 * 60 * 1000;
const at = (day: number, hour: number, minute = 0): string => new Date(2026, 10, day, hour, minute).toISOString();

/** A row as the server writes it. */
function raw(id: string, data: Record<string, unknown>, patch: { read?: boolean; ageHours?: number } = {}) {
  return {
    id,
    type: 'system',
    title: '有一件事等你。',
    message: 'Something waits for you.',
    read: patch.read === true,
    createdAt: new Date(NOW.getTime() - (patch.ageHours ?? 1) * HOUR).toISOString(),
    data,
  };
}
const notices = (...rows: ReturnType<typeof raw>[]): ServerNotification[] => parseServerNotifications(rows);

const plan = (patch: Partial<TwinHuddleListItemV0> = {}): TwinHuddleListItemV0 => ({
  id: 'h-1',
  role: 'invited',
  kind: 'meal',
  status: 'confirming',
  stageEndsAt: at(28, 12),
  createdAt: at(26, 9),
  needsMe: true,
  ...patch,
});
const series = (patch: Partial<TwinHuddleSeriesListItemV0> = {}): TwinHuddleSeriesListItemV0 => ({
  id: 's-1',
  role: 'member',
  status: 'active',
  kind: 'meal',
  // Wednesday 2 December, 19:00–21:00.
  first: { startAt: new Date(2026, 11, 2, 19).toISOString(), endAt: new Date(2026, 11, 2, 21).toISOString() },
  nextStartAt: new Date(2026, 11, 2, 19).toISOString(),
  needsMe: true,
  joined: null,
  createdAt: at(26, 10),
  ...patch,
});
const find = (patch: Partial<TwinFindListItemV0> = {}): TwinFindListItemV0 => ({
  id: 'f-1',
  bridgeId: null,
  role: 'bridge',
  status: 'open',
  topic: 'local_services',
  question: '想找个靠谱的水管师傅',
  createdAt: at(26, 10),
  endsAt: at(29, 10),
  needsMe: true,
  offers: null,
  connected: null,
  ...patch,
});
const invite = (patch: Partial<TwinHuddleFillInviteItemV0> = {}): TwinHuddleFillInviteItemV0 => ({ id: 'p-1', kind: 'meal', startAt: at(28, 19), state: 'waiting', needsMe: true, ...patch });
const view = (patch: Partial<TwinHuddleFillViewV0> = {}): TwinHuddleFillViewV0 => ({
  schemaVersion: TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0,
  huddleId: 'h-1',
  role: 'bridge',
  fill: { wanted: 2, accepted: 0, endsAt: at(28, 9), state: 'open' },
  canStart: false,
  canEnd: false,
  people: [],
  mine: [],
  canBring: true,
  triesLeft: 2,
  ...patch,
});
const willing = { id: 'fp-1', bridgeRef: 'rel:1', label: '小周', verified: false, state: 'agreed' as const, canDecide: true };

describe('the notice says which step of what it is (`plan`) and which part of the page asks me (`section`)', () => {
  it('keeps the kind and the step the server wrote, and nothing for a row that is not about a plan, an ask or a find', () => {
    const [offered, plain, noStep] = notices(
      raw('n-1', { kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'offered' }),
      raw('n-2', { alertKind: 'twin_lead', ref: 'lead-1' }),
      raw('n-3', { kind: 'twin_huddle', huddleId: 'h-1' }),
    );
    expect(offered.plan).toEqual({ kind: 'twin_find', node: 'offered' });
    expect(plain.plan).toBeUndefined();
    // An older server wrote no step: the row opens its page as before, and nothing can be told about it.
    expect(noStep.plan).toBeUndefined();
    expect(noStep.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1' } });
  });

  it('opens a plan on its 「还缺人？」 card when asked to bring someone or someone brought waits, and a find on the friend who agreed', () => {
    const [bring, willingRow, decided, offered, asked] = notices(
      raw('n-1', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }),
      raw('n-2', { kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'fp-1', node: 'agreed' }),
      raw('n-3', { kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'fp-1', node: 'decided' }),
      raw('n-4', { kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'offered' }),
      raw('n-5', { kind: 'twin_find', findId: 'f-1', role: 'bridge', node: 'asked' }),
    );
    expect(bring.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } });
    expect(willingRow.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } });
    expect(decided.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1' } });
    expect(offered.opens).toEqual({ screen: 'TwinFindDetail', params: { id: 'f-1', section: 'offers' } });
    expect(asked.opens).toEqual({ screen: 'TwinFindDetail', params: { id: 'f-1' } });
  });

  it('a page is its screen and its one id: the section does not make it another page', () => {
    const keys = [
      twinPageKey({ screen: 'TwinHuddleDetail', params: { id: 'h-1' } }),
      twinPageKey({ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } }),
    ];
    expect(keys).toEqual(['TwinHuddleDetail:h-1', 'TwinHuddleDetail:h-1']);
    expect(twinPageKey({ screen: 'TwinFindDetail', params: { id: 'f-1', section: 'offers' } })).toBe('TwinFindDetail:f-1');
    expect(twinPageKey({ screen: 'TwinFindIntro', params: { bridgeId: 'br-1' } })).toBe('TwinFindIntro:br-1');
    expect(twinPageKey({ screen: 'TwinHuddleFillInvite', params: { personId: 'p-1' } })).toBe('TwinHuddleFillInvite:p-1');
    expect(twinPageKey({ screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } })).toBe('TwinHuddleSeriesDetail:s-1');
    expect(twinPageKey({ screen: 'TwinAskDetail', params: { id: 'a-1' } })).toBe('TwinAskDetail:a-1');
    // The same plan, named by the plan's own list and by a notice of the fill card.
    const [willingRow] = notices(raw('n-1', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'agreed' }));
    expect(twinPageKey(willingRow.opens as TwinPage)).toBe(twinPageKey({ screen: 'TwinHuddleDetail', params: { id: 'h-1' } }));
  });
});

describe('what the call for people on a plan wants from me', () => {
  it('asks the friend asked to bring someone, while the call is open and there is a try left', () => {
    expect(twinFillWaitingOf(view())).toEqual({ huddleId: 'h-1', role: 'bridge', endsAt: at(28, 9) });
    expect(twinFillWaitingOf(view({ canBring: false }))).toBeNull();
    expect(twinFillWaitingOf(view({ fill: { wanted: 2, accepted: 2, endsAt: at(28, 9), state: 'full' } }))).toBeNull();
    expect(twinFillWaitingOf(view({ fill: { wanted: 2, accepted: 0, endsAt: at(26, 9), state: 'ended' } }))).toBeNull();
    expect(twinFillWaitingOf(view({ fill: null }))).toBeNull();
  });

  it('asks the organizer while someone willing waits for a yes or a not this time', () => {
    const organizer = view({ role: 'initiator', canBring: false, triesLeft: 0, people: [willing] });
    expect(twinFillWaitingOf(organizer)).toEqual({ huddleId: 'h-1', role: 'initiator', endsAt: at(28, 9) });
    // Someone already taken in is not waiting for an answer; the organizer who has not started asking is not waited for either.
    expect(twinFillWaitingOf({ ...organizer, people: [{ ...willing, state: 'accepted', canDecide: false }] })).toBeNull();
    expect(twinFillWaitingOf({ ...organizer, people: [] })).toBeNull();
    expect(twinFillWaitingOf({ ...organizer, canStart: true, fill: null })).toBeNull();
  });

  it('says nothing for a view that was not read', () => {
    expect(twinFillWaitingOf(null)).toBeNull();
    expect(twinFillWaitingOf(undefined)).toBeNull();
  });

  it('is found by the notices that ask something of me: read or not, newest first, each plan once, only while a call can still be open', () => {
    const rows = notices(
      raw('n-1', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }, { ageHours: 30 }),
      raw('n-2', { kind: 'twin_huddle_fill', huddleId: 'h-2', personId: 'fp-1', node: 'agreed' }, { ageHours: 2, read: true }),
      raw('n-3', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }, { ageHours: 3 }),
      // Reports only, a step of another kind, an invitation (it has no plan of its own) and a call that cannot be open any more.
      raw('n-4', { kind: 'twin_huddle_fill', huddleId: 'h-3', personId: 'fp-9', node: 'decided' }, { ageHours: 1 }),
      raw('n-5', { kind: 'twin_huddle', huddleId: 'h-4', node: 'pick' }, { ageHours: 1 }),
      raw('n-6', { kind: 'twin_huddle_fill', personId: 'p-1', node: 'ask_brought' }, { ageHours: 1 }),
      raw('n-7', { kind: 'twin_huddle_fill', huddleId: 'h-5', node: 'ask_bridge' }, { ageHours: 61 }),
    );
    expect(twinFillCandidates(rows, NOW.getTime())).toEqual(['h-2', 'h-1']);
    expect(twinFillCandidates(rows, NOW.getTime(), 1)).toEqual(['h-2']);
    expect(twinFillCandidates([], NOW.getTime())).toEqual([]);
  });
});

describe('the pages whose turn is mine', () => {
  it('lists each kind from the list that was read, each page once', () => {
    const pages = twinPagesWaiting({
      plans: [plan(), plan({ id: 'h-2', needsMe: false })],
      series: [series()],
      finds: [find({ role: 'asker', needsMe: true, offers: 2 })],
      fillInvites: [invite(), invite({ id: 'p-2', state: 'accepted', needsMe: false })],
      fills: [{ huddleId: 'h-3', role: 'bridge', endsAt: at(28, 9) }],
    });
    expect(pages).toEqual([
      { screen: 'TwinHuddleDetail', params: { id: 'h-1' } },
      { screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } },
      { screen: 'TwinFindDetail', params: { id: 'f-1', section: 'offers' } },
      { screen: 'TwinHuddleFillInvite', params: { personId: 'p-1' } },
      { screen: 'TwinHuddleDetail', params: { id: 'h-3', section: 'fill' } },
    ]);
  });

  it('counts a plan that is both waiting for my turn and has a call for people once', () => {
    const pages = twinPagesWaiting({ plans: [plan()], fills: [{ huddleId: 'h-1', role: 'initiator', endsAt: null }] });
    expect(pages.map(twinPageKey)).toEqual(['TwinHuddleDetail:h-1']);
  });

  it('does not list a weekly plan I started or that has run its term, only one I can still join', () => {
    expect(twinSeriesWaiting(series())).toBe(true);
    // The organizer is asked whether to renew a term that ran out; that is an offer that never lapses, not an answer someone waits for.
    expect(twinSeriesWaiting(series({ role: 'initiator', status: 'ended', needsMe: true }))).toBe(false);
    expect(twinSeriesWaiting(series({ status: 'ended' }))).toBe(false);
    expect(twinSeriesWaiting(series({ needsMe: false }))).toBe(false);
    expect(twinPagesWaiting({ series: [series({ role: 'initiator', status: 'ended', needsMe: true }), series({ id: 's-2', needsMe: false })] })).toEqual([]);
  });

  it('opens a find on the page its role has: the friend asked and the one who asked on theirs, the person introduced on their own', () => {
    expect(twinFindPage(find({ role: 'asker', needsMe: true }))).toEqual({ screen: 'TwinFindDetail', params: { id: 'f-1', section: 'offers' } });
    expect(twinFindPage(find({ role: 'asker', needsMe: false }))).toEqual({ screen: 'TwinFindDetail', params: { id: 'f-1' } });
    expect(twinFindPage(find({ role: 'bridge' }))).toEqual({ screen: 'TwinFindDetail', params: { id: 'f-1' } });
    expect(twinFindPage(find({ role: 'candidate', bridgeId: 'br-1' }))).toEqual({ screen: 'TwinFindIntro', params: { bridgeId: 'br-1' } });
    // The person introduced is opened by the friend's row; without it there is nothing to open.
    expect(twinFindPage(find({ role: 'candidate', bridgeId: null }))).toBeNull();
    expect(twinPagesWaiting({ finds: [find({ role: 'candidate', bridgeId: null })] })).toEqual([]);
  });

  it('lists nothing from a list that was not read', () => {
    expect(twinPagesWaiting({})).toEqual([]);
    expect(twinPagesWaiting({ plans: null, series: null, finds: null, fillInvites: null, fills: null })).toEqual([]);
  });
});

describe('the number on the 需要你 tab', () => {
  const unreadSeries = raw('n-1', { kind: 'twin_huddle_series', seriesId: 's-1', node: 'invite' });
  const unreadFind = raw('n-2', { kind: 'twin_find', findId: 'f-9', role: 'bridge', node: 'asked' });
  const readBring = raw('n-3', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }, { read: true });
  const plainUnread = { id: 'n-4', type: 'system', title: '新留言', message: 'x', read: false };
  const pages: TwinPage[] = [
    { screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } },
    { screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } },
  ];
  const rows = parseServerNotifications([unreadSeries, unreadFind, readBring, plainUnread]);

  it('counts what waits for me whether or not its notice was read, and once: the notice that only told of it is left out', () => {
    // Two pages, and the two unread notices that open no waiting page: the find the list read before does not have yet, and the plain one.
    expect(needsYouCount(0, rows, null, null, pages)).toBe(2 + 1 + 1);
    // The notices are read: the pages still wait.
    expect(needsYouCount(0, rows.map((one) => ({ ...one, read: true })), null, null, pages)).toBe(2);
  });

  it('counts the notices as before when the lists were not read, and adds to what is counted already', () => {
    expect(needsYouCount(0, rows)).toBe(3);
    expect(needsYouCount(0, rows, null, null, null)).toBe(3);
    expect(needsYouCount(0, rows, null, null, [])).toBe(3);
    expect(needsYouCount(1, rows, 2, ['a-1'], pages)).toBe(1 + 2 + 1 + 2 + 1 + 1);
  });

  it('counts a page that two lists name, or a plan and its call for people, once', () => {
    const twice: TwinPage[] = [...pages, { screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } }, { screen: 'TwinHuddleDetail', params: { id: 'h-1' } }];
    expect(needsYouCount(0, [], null, null, twice)).toBe(2);
  });

  it('goes down when the page is answered: it leaves the list, and its notice is read', () => {
    // The weekly plan was answered: its page leaves the list and its notice is read. What is left: the call for people, the
    // find the list read before does not have yet, and the plain notice.
    expect(needsYouCount(0, rows.map((one) => (one.id === 'n-1' ? { ...one, read: true } : one)), null, null, [pages[1]])).toBe(1 + 1 + 1);
    expect(needsYouCount(0, rows.map((one) => ({ ...one, read: true })), null, null, [])).toBe(0);
  });
});

describe('the notices whose thing is done', () => {
  const seenAt = NOW.getTime() - HOUR;
  const readAt = NOW.getTime();
  const seen = () => seenAt;
  const none: TwinWaitingReads = { plans: null, series: null, finds: null, fillInvites: null, fillViews: new Map() };
  const rowsOf = (...items: ReturnType<typeof raw>[]) => notices(...items);

  it('a weekly plan invitation is done once the list read after the notice no longer has it waiting: joined, declined or lapsed', () => {
    const rows = rowsOf(raw('n-1', { kind: 'twin_huddle_series', seriesId: 's-1', node: 'invite' }));
    const reads = (items: TwinHuddleSeriesListItemV0[]): TwinWaitingReads => ({ ...none, series: { items, readAt } });
    expect(twinNoticesDone(rows, reads([series({ needsMe: false })]), seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, reads([]), seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, reads([series({ status: 'ended' })]), seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, reads([series()]), seen)).toEqual([]);
  });

  it('a find is done once the list holds it and it no longer waits for me: the friend picked, the asker answered, the person introduced agreed', () => {
    const rows = rowsOf(
      raw('n-1', { kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'offered' }),
      raw('n-2', { kind: 'twin_find', findId: 'f-2', role: 'bridge', node: 'asked' }),
      raw('n-3', { kind: 'twin_find', findId: 'f-3', bridgeId: 'br-3', role: 'candidate', node: 'intro' }),
    );
    const finds = [
      find({ id: 'f-1', role: 'asker', needsMe: false, offers: 0, connected: 1 }),
      find({ id: 'f-2', role: 'bridge', needsMe: true }),
      find({ id: 'f-3', role: 'candidate', bridgeId: 'br-3', needsMe: false }),
    ];
    expect(twinNoticesDone(rows, { ...none, finds: { items: finds, readAt } }, seen)).toEqual(['n-1', 'n-3']);
    // A find the pages read do not hold says nothing: the list comes a page at a time.
    expect(twinNoticesDone(rows, { ...none, finds: { items: [], readAt } }, seen)).toEqual([]);
  });

  it('a plan whose time I had to pick or confirm is done once the list holds it and it is not my turn any more', () => {
    const rows = rowsOf(raw('n-1', { kind: 'twin_huddle', huddleId: 'h-1', node: 'pick' }), raw('n-2', { kind: 'twin_huddle', huddleId: 'h-2', node: 'confirm' }));
    const plans = [plan({ id: 'h-1', needsMe: false, status: 'confirming' }), plan({ id: 'h-2', needsMe: true })];
    expect(twinNoticesDone(rows, { ...none, plans: { items: plans, readAt } }, seen)).toEqual(['n-1']);
  });

  it('an invitation to be brought along is done once I answered it, or it is gone', () => {
    const rows = rowsOf(raw('n-1', { kind: 'twin_huddle_fill', personId: 'p-1', node: 'ask_brought' }));
    const reads = (items: TwinHuddleFillInviteItemV0[]): TwinWaitingReads => ({ ...none, fillInvites: { items, readAt } });
    expect(twinNoticesDone(rows, reads([invite({ state: 'agreed', needsMe: false })]), seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, reads([]), seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, reads([invite()]), seen)).toEqual([]);
  });

  it('being asked to bring someone, and someone brought who waits for my yes, are done once the plan\'s call for people no longer wants me', () => {
    const rows = rowsOf(
      raw('n-1', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }),
      raw('n-2', { kind: 'twin_huddle_fill', huddleId: 'h-2', personId: 'fp-1', node: 'agreed' }),
      raw('n-3', { kind: 'twin_huddle_fill', huddleId: 'h-3', node: 'ask_bridge' }),
      raw('n-4', { kind: 'twin_huddle_fill', huddleId: 'h-4', node: 'ask_bridge' }),
    );
    const views = new Map([
      ['h-1', { view: view({ canBring: false }), readAt }],
      ['h-2', { view: view({ huddleId: 'h-2', role: 'initiator', canBring: false, people: [{ ...willing, state: 'accepted' as const, canDecide: false }] }), readAt }],
      // Still waiting for me; and a view that could not be read says nothing.
      ['h-3', { view: view({ huddleId: 'h-3' }), readAt }],
      ['h-4', { view: null, readAt }],
    ]);
    expect(twinNoticesDone(rows, { ...none, fillViews: views }, seen)).toEqual(['n-1', 'n-2']);
  });

  it('says nothing for a list read before the phone saw the notice, or for a notice the phone has not seen', () => {
    const rows = rowsOf(raw('n-1', { kind: 'twin_huddle_series', seriesId: 's-1', node: 'invite' }));
    const reads: TwinWaitingReads = { ...none, series: { items: [], readAt: seenAt - 1 } };
    expect(twinNoticesDone(rows, reads, seen)).toEqual([]);
    expect(twinNoticesDone(rows, { ...none, series: { items: [], readAt: seenAt } }, seen)).toEqual([]);
    expect(twinNoticesDone(rows, { ...none, series: { items: [], readAt } }, () => null)).toEqual([]);
    expect(twinNoticesDone(rows, { ...none, series: { items: [], readAt } }, seen)).toEqual(['n-1']);
    expect(twinNoticesDone(rows, none, seen)).toEqual([]);
  });

  it('leaves alone a notice that was read, one that only reports, one that is about an ask, and one with no step', () => {
    const rows = rowsOf(
      raw('n-1', { kind: 'twin_huddle_series', seriesId: 's-1', node: 'invite' }, { read: true }),
      raw('n-2', { kind: 'twin_huddle_series', seriesId: 's-1', node: 'joined' }),
      raw('n-3', { kind: 'twin_huddle', huddleId: 'h-1', node: 'settled' }),
      raw('n-4', { kind: 'twin_ask', askId: 'a-1', node: 'asked' }),
      raw('n-5', { kind: 'twin_huddle_series', seriesId: 's-1' }),
      raw('n-6', { kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'connected' }),
    );
    const reads: TwinWaitingReads = {
      ...none,
      series: { items: [], readAt },
      plans: { items: [plan({ needsMe: false })], readAt },
      finds: { items: [find({ role: 'asker', needsMe: false })], readAt },
    };
    expect(twinNoticesDone(rows, reads, seen)).toEqual([]);
  });
});

describe('待我处理 lists them', () => {
  const NOW_MS = NOW.getTime();

  it('as cards, each from the list its own page reads, the ones that end soonest first', () => {
    const fills: TwinFillWaiting[] = [{ huddleId: 'h-3', role: 'initiator', endsAt: at(27, 15) }];
    const items = buildMattersPending({
      twinHuddles: [plan({ stageEndsAt: at(28, 12) })],
      twinSeries: [series(), series({ id: 's-2', role: 'initiator', status: 'ended' }), series({ id: 's-3', needsMe: false })],
      twinFinds: [find({ endsAt: at(29, 10) }), find({ id: 'f-2', needsMe: false })],
      twinFillInvites: [invite(), invite({ id: 'p-2', needsMe: false })],
      twinFills: fills,
      now: NOW_MS,
    });
    expect(items.map((item) => [item.key, item.dueAt])).toEqual([
      ['twin_fill:h-3', at(27, 15)],
      ['twin_huddle:h-1', at(28, 12)],
      ['twin_find:TwinFindDetail:f-1', at(29, 10)],
      ['twin_series:s-1', null],
      ['twin_fill_invite:p-1', null],
    ]);
    expect(items.map((item) => item.card?.page)).toEqual([
      { screen: 'TwinHuddleDetail', params: { id: 'h-3', section: 'fill' } },
      undefined,
      { screen: 'TwinFindDetail', params: { id: 'f-1' } },
      { screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } },
      { screen: 'TwinHuddleFillInvite', params: { personId: 'p-1' } },
    ]);
    expect(items[0]).toMatchObject({ kind: 'twin_fill', id: 'h-3', priority: 'action', expired: false, capabilities: null });
    expect(mattersDueLabel(items[0], NOW_MS, 'zh')).toBe('还剩 4 小时');
  });

  it('without any of the lists, and without a duplicate', () => {
    expect(buildMattersPending({ now: NOW_MS })).toEqual([]);
    expect(buildMattersPending({ twinSeries: [series(), series()], twinFillInvites: [invite(), invite()], now: NOW_MS })).toHaveLength(2);
  });

  it('a weekly plan says what it is and when, and waits for me to join', () => {
    const card = twinSeriesCard(series(), NOW);
    expect(card.title).toEqual({ zh: '吃饭 · 每周三 19:00–21:00', en: 'Meal · Every Wednesday 19:00–21:00' });
    expect(card.lines).toEqual([{ en: 'Join or not?', zh: '等你决定加不加入' }]);
  });

  it('a find says what the list row says: topic and side, the question, and what it waits for', () => {
    const asked = twinFindCard(find());
    expect(asked?.title).toEqual({ zh: '本地服务 · 朋友问我的', en: 'Local services · A friend asked me' });
    expect(asked?.lines).toEqual(['想找个靠谱的水管师傅', { en: 'Waiting for you', zh: '等你回话' }]);
    const nod = twinFindCard(find({ role: 'asker', offers: 2 }));
    expect(nod?.title).toEqual({ zh: '本地服务 · 我发起的', en: 'Local services · I asked' });
    expect(nod?.lines[1]).toEqual({ en: '2 people are waiting for your answer', zh: '2 位等你点头' });
    // A question about looking for a partner is not written out where someone may be looking at the screen.
    const quiet = twinFindCard(find({ topic: 'dating', question: '' }));
    expect(quiet?.title).toEqual({ zh: '朋友问我的', en: 'A friend asked me' });
    expect(quiet?.lines[0]).toEqual({ en: 'Open to read it.', zh: '点开看是什么事。' });
    expect(twinFindCard(find({ role: 'candidate', bridgeId: null }))).toBeNull();
  });

  it('an invitation to be brought along says what and when, with no name, and what it waits for', () => {
    const card = twinFillInviteCard(invite(), NOW);
    expect(card.title).toEqual({ zh: '有朋友想带你去一个局，去看看？', en: 'A friend would like to bring you along. Take a look?' });
    expect(card.lines).toEqual([
      { zh: '吃饭 · 明天 19:00', en: 'Meal · Tomorrow 19:00' },
      { zh: '等你回答', en: 'Waiting for your answer' },
    ]);
  });

  it('a call for people says what its notice says: to the friend asked, bring someone; to the organizer, someone is waiting', () => {
    expect(twinFillCard({ huddleId: 'h-1', role: 'bridge', endsAt: null }).title).toEqual({
      zh: '定好的局还缺人，你能带个朋友来吗？',
      en: 'A plan you are in is short of people. Can you bring a friend?',
    });
    expect(twinFillCard({ huddleId: 'h-1', role: 'initiator', endsAt: null }).title).toEqual({ zh: '朋友带来了一位，等你点头。', en: 'A friend is bringing someone. It is your call.' });
  });
});

describe('where it shows', () => {
  it('the tab and 待我处理 read the same lists under the same keys as the pages that show them', () => {
    const queries = read('src/screens/four-zone/twinWaitingQueries.ts');
    expect(queries).toContain("queryKey: ['twin-find', 'list'],");
    expect(queries).toContain("queryKey: ['twin-huddle-series', 'list'],");
    expect(queries).toContain('queryKey: TWIN_HUDDLE_FILL_INVITES_QUERY_KEY,');
    expect(queries).toContain("queryKey: ['twin-huddle', 'fill', huddleId],");
    expect(read('src/screens/four-zone/TwinHuddleFillInviteScreen.tsx')).toContain("export const TWIN_HUDDLE_FILL_INVITES_QUERY_KEY = ['twin-huddle', 'fill-invites'] as const;");
    // The plan's own card reads the same call for people, and sets it when I act.
    expect(read('src/screens/four-zone/TwinHuddleFillCard.tsx')).toContain("const key = ['twin-huddle', 'fill', huddleId];");
    expect(read('src/screens/four-zone/TwinFindListScreen.tsx')).toContain('const finds = useInfiniteQuery(twinFindListQuery);');
    expect(read('src/screens/four-zone/TwinHuddleSeriesSection.tsx')).toContain('const series = useQuery(twinHuddleSeriesListQuery);');
    expect(read('src/screens/four-zone/TwinHuddleFillInvitesSection.tsx')).toContain('const invites = useQuery(twinHuddleFillInvitesQuery);');
  });

  it('the hook reads each list only in a build that has it, and the plans list like 待我处理 does', () => {
    const hook = read('src/screens/four-zone/useTwinWaiting.ts');
    expect(hook).toContain('const plans = useInfiniteQuery({ ...twinHuddleListQuery, enabled: enabled && TWIN_HUDDLE_ENABLED });');
    expect(hook).toContain('const series = useQuery({ ...twinHuddleSeriesListQuery, enabled: enabled && TWIN_HUDDLE_SERIES_ENABLED });');
    expect(hook).toContain('const finds = useInfiniteQuery({ ...twinFindListQuery, enabled: enabled && TWIN_FIND_ENABLED });');
    expect(hook).toContain('const invites = useQuery({ ...twinHuddleFillInvitesQuery, enabled: enabled && TWIN_HUDDLE_FILL_ENABLED });');
    expect(hook).toContain('twinFillCandidates(noticeRows, Date.now())');
    expect(hook).toContain('...(TWIN_HUDDLE_SERIES_ENABLED ? [twinHuddleSeriesListQuery.queryKey] : []),');
    expect(hook).toContain("...(TWIN_HUDDLE_FILL_ENABLED ? [twinHuddleFillInvitesQuery.queryKey, ['twin-huddle', 'fill']] : []),");
    // A server with a feature switched off answers 404, which is not a failure to report.
    expect(hook).toContain("error.failure === 'not_found'");
  });

  it('the number on the tab counts those pages, reads them again when the app comes back and when a newer notice of theirs arrives, and marks answered notices read', () => {
    const hook = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const waiting = useTwinWaiting(on);');
    expect(hook).toContain('useMarkTwinNoticesDone(on, notices.data, waiting.reads);');
    expect(hook).toContain("if (state === 'active') void readAgain(queryClient, TWIN_WAITING_ALL_QUERY_KEYS);");
    expect(hook).toContain("row.plan !== undefined && row.plan.kind !== 'twin_ask'");
    expect(hook).toContain('if (seenTwinNotice.current !== 0 && newestTwinNotice > seenTwinNotice.current) void readAgain(queryClient, TWIN_WAITING_ALL_QUERY_KEYS);');
    // A5: the referrals waiting for my approval count with the twin pages, and their notice is left out once the list is read.
    expect(hook).toContain('return on ? needsYouCount(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : 0;');
    const keys = read('src/screens/four-zone/useTwinWaiting.ts');
    expect(keys).toContain('export const TWIN_WAITING_ALL_QUERY_KEYS: readonly QueryKey[] = [...(TWIN_HUDDLE_ENABLED ? [twinHuddleListQuery.queryKey] : []), ...TWIN_WAITING_QUERY_KEYS];');
    expect(keys).toContain('void Promise.allSettled(fresh.map((id) => markServerNotificationRead(id)))');
    expect(keys).toContain('if (fresh.length === 0) return;');
    expect(keys).toContain('if (!firstSeen.current.has(row.id)) firstSeen.current.set(row.id, now);');
  });

  it('待我处理 lists the cards, reads them when it shows and when pulled, and 「去看」 opens the page with `back` to 需要你', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('const twinWaiting = useTwinWaiting(signedIn);');
    expect(matters).toContain('    ...TWIN_WAITING_QUERY_KEYS,\n');
    expect(matters).toContain('twinSeries: twinWaiting.lists.series,');
    expect(matters).toContain('twinFinds: twinWaiting.lists.finds,');
    expect(matters).toContain('twinFillInvites: twinWaiting.lists.fillInvites,');
    expect(matters).toContain('twinFills: twinWaiting.lists.fills,');
    expect(matters).toContain('twinWaiting.refetch();');
    expect(matters).toContain('    twinWaiting.loading;');
    expect(matters).toContain(
      "navigation.navigate('Main', { screen: 'Twin', params: { screen: page.screen, params: { ...page.params, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });",
    );
    expect(matters).toMatch(/onPress=\{\(\) => openPage\(card\.page\)\}[\s\S]{0,200}testID=\{`matters-\$\{item\.kind\.replace\(\/_\/g, '-'\)\}-\$\{item\.id\}`\}/);
    expect(matters).toContain('? t(card.title)');
    expect(matters).toContain('testID="matters-pending-twin-error"');
    for (const label of ['每周固定', '帮我找人', '有人带你去', '约个时间 · 还缺人']) expect(matters).toContain(`'${label}'`);
  });

  it('the plan page opens on its 「还缺人？」 card and the find page on the friend waiting for a nod, and neither holds the person back once they scroll', () => {
    const huddle = read('src/screens/four-zone/TwinHuddleDetailScreen.tsx');
    expect(huddle).toContain("type DetailRoute = RouteProp<{ TwinHuddleDetail: { id: string; section?: 'fill' | 'money' } }, 'TwinHuddleDetail'>;");
    expect(huddle).toContain('const { id, section } = useRoute<DetailRoute>().params;');
    expect(huddle).toContain('if (scrolled.current || landedAt.current === y) return;');
    expect(huddle).toContain('scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: false });');
    expect(huddle).toContain("{fillCard !== null && section === 'fill' ? <View onLayout={(event) => landOnFill(event.nativeEvent.layout.y)}>{fillCard}</View> : fillCard}");
    expect(huddle).toContain('scrolled.current = true;');
    const findPage = read('src/screens/four-zone/TwinFindDetailScreen.tsx');
    expect(findPage).toContain("type DetailRoute = RouteProp<{ TwinFindDetail: { id: string; section?: 'offers' } }, 'TwinFindDetail'>;");
    expect(findPage).toContain('if (scrolled.current || landedAt.current === y) return;');
    expect(findPage).toContain("onOffer={section === 'offers' ? landOnOffer : undefined}");
    expect(findPage).toContain("const firstOffered = open ? view.people.find((person) => person.state === 'offered')?.ref : undefined;");
    expect(findPage).toContain('onLayout={onOffer && person.ref === firstOffered ? (event) => onOffer(event.nativeEvent.layout.y) : undefined}');
    expect(findPage).toContain('scrolled.current = true;');
  });

  it('the 通知 page opens a notice on its section: the params go with the page', () => {
    expect(read('src/screens/notifications/NotificationCenterScreen.tsx')).toContain('params: { screen: row.opens.screen, params: { ...row.opens.params, back }, initial: false }');
  });
});
