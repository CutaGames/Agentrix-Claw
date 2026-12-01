/**
 * D-112 #3, left out of M-43: 「有一张记账单等你确认自己那份」 told only by its notice. The sheet that waits for my part now shows in
 * 待我处理 like 「还缺人」: found by the notices that ask me to confirm, read from the plan's money view, counted once on the tab,
 * and its notice read once my part is answered.
 */
import { describe, expect, it } from '@jest/globals';
import { needsYouCount, parseServerNotifications } from '../serverNotifications';
import { buildMattersPending, mattersDueLabel } from '../mattersPending';
import { twinFillCard, twinFillNamedWords, twinFillWaitingOf, twinMoneyCandidates, twinMoneyCard, twinMoneyWaitingOf, twinNoticesDone, twinPagesWaiting, type TwinWaitingReads } from '../twinWaiting';
import { twinPageKey } from '../twinPage';
import { TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0, type TwinHuddleFillViewV0 } from '../../../shared/types/twin-huddle-fill';
import { TWIN_HUDDLE_MONEY_SCHEMA_VERSION_V0, type TwinHuddleBillV0, type TwinHuddleMoneyViewV0 } from '../../../shared/types/twin-huddle-money';

const NOW = new Date(2026, 10, 30, 14, 0);
const HOUR = 60 * 60 * 1000;
const iso = (hoursFromNow: number): string => new Date(NOW.getTime() + hoursFromNow * HOUR).toISOString();
function raw(id: string, data: Record<string, unknown>, patch: { read?: boolean; ageHours?: number } = {}) {
  return {
    id,
    type: 'system',
    title: '有一张记账单等你确认自己那份（只记账，不会扣钱）。',
    message: 'A bookkeeping sheet is waiting for you.',
    read: patch.read === true,
    createdAt: new Date(NOW.getTime() - (patch.ageHours ?? 1) * HOUR).toISOString(),
    data,
  };
}
const bill = (patch: Partial<TwinHuddleBillV0> = {}): TwinHuddleBillV0 => ({
  id: 'b-1',
  kind: 'deposit',
  status: 'open',
  total: { amountMinor: '5000', currency: 'USD', decimals: 2 },
  headcount: 2,
  confirmedCount: 0,
  declinedCount: 0,
  mine: { amountMinor: '2500', status: 'pending' },
  shares: null,
  expiresAt: iso(30),
  createdAt: iso(-1),
  canDecide: true,
  canCancel: false,
  ...patch,
});
const money = (bills: TwinHuddleBillV0[], huddleId = 'h-1'): TwinHuddleMoneyViewV0 => ({
  schemaVersion: TWIN_HUDDLE_MONEY_SCHEMA_VERSION_V0,
  huddleId,
  role: 'invited',
  testMode: true,
  available: true,
  canCreate: [],
  eligibleRefs: [],
  guestsLeftOut: 0,
  bills,
});

describe('the sheet that waits for my part (D-112 #3)', () => {
  it("is read from the plan's money view: an open sheet whose part I can answer now, the kind when all are one kind", () => {
    expect(twinMoneyWaitingOf(money([bill()]))).toEqual({ huddleId: 'h-1', kind: 'deposit', endsAt: iso(30) });
    expect(twinMoneyWaitingOf(money([bill(), bill({ id: 'b-2', kind: 'split', expiresAt: iso(10) })]))).toEqual({ huddleId: 'h-1', kind: null, endsAt: iso(10) });
    expect(twinMoneyWaitingOf(money([bill({ canDecide: false })]))).toBeNull();
    expect(twinMoneyWaitingOf(money([bill({ status: 'held' }), bill({ id: 'b-2', status: 'cancelled' })]))).toBeNull();
    expect(twinMoneyWaitingOf(money([]))).toBeNull();
    expect(twinMoneyWaitingOf(null)).toBeNull();
  });
  it('is found by the notices that ask me to confirm: newest first, each plan once, not a report, not older than a sheet lasts', () => {
    const rows = parseServerNotifications([
      raw('n-1', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }, { ageHours: 5 }),
      raw('n-2', { kind: 'twin_huddle_money', huddleId: 'h-2', node: 'ask' }, { ageHours: 2, read: true }),
      raw('n-3', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }, { ageHours: 1 }),
      raw('n-4', { kind: 'twin_huddle_money', huddleId: 'h-3', node: 'held' }, { ageHours: 1 }),
      raw('n-5', { kind: 'twin_huddle_money', huddleId: 'h-4', node: 'ask' }, { ageHours: 100 }),
      raw('n-6', { kind: 'twin_huddle_fill', huddleId: 'h-5', node: 'ask_bridge' }, { ageHours: 1 }),
    ]);
    expect(twinMoneyCandidates(rows, NOW.getTime())).toEqual(['h-1', 'h-2']);
    expect(twinMoneyCandidates(rows, NOW.getTime(), 1)).toEqual(['h-1']);
  });
  it('a notice that asks opens the plan on the sheet; the ones that only report open the plan', () => {
    const [ask, held] = parseServerNotifications([
      raw('n-1', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }),
      raw('n-2', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'held' }),
    ]);
    expect(ask.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'money' } });
    expect(ask.plan).toEqual({ kind: 'twin_huddle_money', node: 'ask' });
    expect(held.opens).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1' } });
  });
});

describe('the sheet on 待我处理 and the tab (D-112 #3)', () => {
  it('is a page of its own, counted once with the plan, and the unread notice that only told of it is left out', () => {
    const pages = twinPagesWaiting({ moneys: [{ huddleId: 'h-1', kind: 'deposit', endsAt: null }], fills: [{ huddleId: 'h-1', role: 'bridge', endsAt: null }] });
    expect(pages).toHaveLength(1);
    expect(twinPagesWaiting({ moneys: [{ huddleId: 'h-1', kind: 'deposit', endsAt: null }] })).toEqual([{ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'money' } }]);
    expect(twinPageKey(pages[0])).toBe('TwinHuddleDetail:h-1');
    const rows = parseServerNotifications([raw('n-1', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }), raw('n-2', { kind: 'twin_huddle_money', huddleId: 'h-9', node: 'held' })]);
    expect(needsYouCount(0, rows)).toBe(2);
    expect(needsYouCount(0, rows, null, null, pages)).toBe(2);
    expect(needsYouCount(0, rows.slice(0, 1), null, null, pages)).toBe(1);
  });
  it('reads like 还缺人: the sentence its notice says, with the kind, due when the soonest sheet lapses', () => {
    expect(twinMoneyCard({ huddleId: 'h-1', kind: 'deposit', endsAt: null }).title.zh).toBe('有一张「订位定金」的记账单等你确认自己那份（只记账，不会扣钱）。');
    expect(twinMoneyCard({ huddleId: 'h-1', kind: 'split', endsAt: null }).title.zh).toBe('有一张「AA 分摊」的记账单等你确认自己那份（只记账，不会扣钱）。');
    expect(twinMoneyCard({ huddleId: 'h-1', kind: null, endsAt: null }).title.zh).toBe('有一张记账单等你确认自己那份（只记账，不会扣钱）。');
    const money1 = { huddleId: 'h-1', kind: 'deposit' as const, endsAt: iso(5) };
    const items = buildMattersPending({ twinMoneys: [money1, money1], now: NOW.getTime() });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'twin_money', id: 'h-1', priority: 'action', expired: false });
    expect(items[0].card?.page).toEqual({ screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'money' } });
    expect(mattersDueLabel(items[0], NOW.getTime(), 'zh')).toBe('还剩 5 小时');
  });
});

describe('its notice once my part is answered (D-112 #3)', () => {
  const seenAt = NOW.getTime() - HOUR;
  const readAt = NOW.getTime();
  const rows = () =>
    parseServerNotifications([
      raw('n-1', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }),
      raw('n-2', { kind: 'twin_huddle_money', huddleId: 'h-2', node: 'ask' }),
      raw('n-3', { kind: 'twin_huddle_money', huddleId: 'h-3', node: 'ask' }),
      raw('n-4', { kind: 'twin_huddle_money', huddleId: 'h-4', node: 'held' }),
      raw('n-5', { kind: 'twin_huddle_money', huddleId: 'h-1', node: 'ask' }, { read: true }),
    ]);
  const reads: TwinWaitingReads = {
    plans: null,
    series: null,
    finds: null,
    fillInvites: null,
    fillViews: new Map(),
    moneyViews: new Map([
      ['h-1', { view: money([bill({ canDecide: false, mine: { amountMinor: '2500', status: 'confirmed' } })]), readAt }],
      ['h-2', { view: money([bill()], 'h-2'), readAt }],
      ['h-3', { view: null, readAt }],
      ['h-4', { view: money([], 'h-4'), readAt }],
    ]),
  };
  it('is done when the money view read after the phone saw it says nothing waits; a view not read, or still waiting, or a report, says nothing', () => {
    expect(twinNoticesDone(rows(), reads, () => seenAt)).toEqual(['n-1']);
  });
  it('a view read before the phone saw the notice, or a notice the phone has not seen, says nothing', () => {
    expect(twinNoticesDone(rows(), reads, () => readAt + 1)).toEqual([]);
    expect(twinNoticesDone(rows(), reads, () => null)).toEqual([]);
  });
});

// C-81 #3: the organizer's card said 「朋友带来了一位，等你点头。」 where the notice said 「QATwinB带来了一位，等你点头。」.
describe('the call for people on 待我处理 carries the name its notice does (C-81 #3)', () => {
  const view = (patch: Partial<TwinHuddleFillViewV0> = {}): TwinHuddleFillViewV0 => ({
    schemaVersion: TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0,
    huddleId: 'h-1',
    role: 'initiator',
    fill: { wanted: 2, accepted: 0, endsAt: iso(30), state: 'open' },
    canStart: false,
    canEnd: true,
    people: [{ id: 'fp-1', bridgeRef: 'rel:1', label: '小周', verified: false, state: 'agreed', canDecide: true }],
    mine: [],
    canBring: false,
    triesLeft: 0,
    ...patch,
  });
  const rows = parseServerNotifications([
    { ...raw('n-1', { kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'fp-1', node: 'agreed' }, { ageHours: 3 }), title: '朋友带来了一位，等你点头。', message: 'A friend is bringing someone. It is your call.' },
    { ...raw('n-2', { kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'fp-2', node: 'agreed' }, { ageHours: 1, read: true }), title: 'QATwinB带来了一位，等你点头。', message: 'QATwinB is bringing someone. It is your call.' },
    { ...raw('n-3', { kind: 'twin_huddle_fill', huddleId: 'h-2', personId: 'fp-3', node: 'agreed' }, { ageHours: 1 }), title: '老王带来了一位，等你点头。', message: 'x' },
    { ...raw('n-4', { kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }, { ageHours: 1 }), title: '验收甲定好的局还缺人，你能带个朋友来吗？', message: 'y' },
  ]);
  it('says what the newest notice of its step says for that plan, read or not', () => {
    expect(twinFillNamedWords(rows, 'h-1', 'initiator')).toEqual({ zh: 'QATwinB带来了一位，等你点头。', en: 'QATwinB is bringing someone. It is your call.' });
    expect(twinFillNamedWords(rows, 'h-1', 'bridge')?.zh).toBe('验收甲定好的局还缺人，你能带个朋友来吗？');
    expect(twinFillNamedWords(rows, 'h-9', 'initiator')).toBeNull();
    expect(twinFillNamedWords([], 'h-1', 'initiator')).toBeNull();
  });
  it('the card carries it, and keeps the fixed sentence when there is no notice', () => {
    const waiting = twinFillWaitingOf(view(), rows);
    expect(waiting?.named?.zh).toBe('QATwinB带来了一位，等你点头。');
    expect(twinFillCard(waiting!).title.zh).toBe('QATwinB带来了一位，等你点头。');
    const plain = twinFillWaitingOf(view());
    expect(plain && 'named' in plain).toBe(false);
    expect(twinFillCard(plain!).title.zh).toBe('朋友带来了一位，等你点头。');
    expect(twinFillWaitingOf(view({ people: [] }), rows)).toBeNull();
  });
});
