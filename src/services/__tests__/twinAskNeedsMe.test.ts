/**
 * C-36 M-30: a friend's question asked at 12:07 waited for B's own answer (open 24 hours), yet once B had read the
 * notices the 需要你 tab had no number, 待我处理 did not list it and the 问遍身边人 row on the twin home said nothing;
 * only the 问遍身边人 list showed it, second, by time. A question waiting for my answer is now listed under 待我处理,
 * counted on the tab read or not, said on the twin home row and put first on the list.
 */
import { jest, describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: async () => [] }));

import { needsYouCount, opensTwinAsk, parseServerNotifications } from '../serverNotifications';
import { buildMattersPending, mattersDueLabel } from '../mattersPending';
import { twinAskCardTitleWords, twinAskListInOrder, twinAsksWaitingForMe, twinAsksWaitingWords } from '../twinAskView';
import { TWIN_ASK_TOPIC_LABELS_V0, decodeTwinAskListV0, type TwinAskListItemV0 } from '../../../shared/types/twin-ask';
import type { TwinHuddleListItemV0 } from '../../../shared/types/twin-huddle';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

// 14:00 in Shanghai; B was asked at 12:07 and has until 12:07 tomorrow.
const NOW = Date.parse('2026-11-22T06:00:00.000Z');
const ask = (overrides: Partial<TwinAskListItemV0> = {}): TwinAskListItemV0 => ({
  id: 'a-1',
  role: 'invited',
  status: 'open',
  topic: 'food',
  question: '附近哪家面馆好吃？',
  createdAt: '2026-11-22T04:07:00.000Z',
  endsAt: '2026-11-23T04:07:00.000Z',
  answered: null,
  people: null,
  needsMe: true,
  ...overrides,
});

function notice(id: string, data: Record<string, unknown>) {
  return { id, type: 'system', title: '有朋友问你一个问题。', message: 'A friend has a question for you.', read: false, data, createdAt: '2026-11-22T04:07:05.000Z' };
}

describe('a friend\'s question waiting for my answer', () => {
  it('is listed under 待我处理 while it waits, due when the question ends, among the other items by that time', () => {
    const plan: TwinHuddleListItemV0 = {
      id: 'h-1',
      role: 'invited',
      kind: 'meal',
      status: 'confirming',
      stageEndsAt: '2026-11-23T05:00:00.000Z',
      createdAt: '2026-11-22T01:00:00.000Z',
      needsMe: true,
    };
    const items = buildMattersPending({
      twinHuddles: [plan],
      twinAsks: [
        ask({ id: 'mine', role: 'asker', needsMe: false, answered: 1, people: 3 }),
        ask(),
        ask({ id: 'answered', needsMe: false }),
        ask({ id: 'ended', status: 'closed', needsMe: false }),
        ask({ id: 'past', createdAt: '2026-11-21T04:00:00.000Z', endsAt: '2026-11-22T04:00:00.000Z' }),
      ],
      now: NOW,
    });
    expect(items.map((item) => [item.key, item.dueAt])).toEqual([
      ['twin_ask:a-1', '2026-11-23T04:07:00.000Z'],
      ['twin_huddle:h-1', '2026-11-23T05:00:00.000Z'],
    ]);
    expect(items[0]).toMatchObject({ kind: 'twin_ask', id: 'a-1', title: '附近哪家面馆好吃？', priority: 'action', expired: false, capabilities: null });
    expect(mattersDueLabel(items[0], NOW, 'zh')).toBe('还剩 22 小时');
  });

  it('names the card from the question: 「吃喝 · 附近哪家面馆好吃？」', () => {
    const one = ask();
    expect(`${TWIN_ASK_TOPIC_LABELS_V0[one.topic].zh} · ${one.question}`).toBe('吃喝 · 附近哪家面馆好吃？');
    expect(twinAskCardTitleWords(one)).toEqual({ zh: '吃喝 · 附近哪家面馆好吃？', en: `${TWIN_ASK_TOPIC_LABELS_V0[one.topic].en} · 附近哪家面馆好吃？` });
  });

  // QA-8 (12-01): the huddle cards say who («QATwinB约你吃饭»); this one now does too, like the detail page's header.
  it('says who asked when the list row has the name; an asker row, no name or a blank one stays as before', () => {
    expect(twinAskCardTitleWords(ask({ askerName: 'QATwinB' })).zh).toBe('QATwinB问你 · 吃喝 · 附近哪家面馆好吃？');
    expect(twinAskCardTitleWords(ask({ askerName: ' QATwinB ' })).en).toBe(`QATwinB asked you · ${TWIN_ASK_TOPIC_LABELS_V0.food.en} · 附近哪家面馆好吃？`);
    for (const row of [ask({ askerName: '' }), ask({ askerName: '  ' }), ask({ role: 'asker', askerName: 'QATwinB' }), ask()]) {
      expect(twinAskCardTitleWords(row).zh).toBe('吃喝 · 附近哪家面馆好吃？');
    }
  });

  it('the shared list decoder keeps the name on an invited row only, and old rows without it still read', () => {
    const row = { id: 'a-1', role: 'invited', status: 'open', topic: 'food', question: 'q', createdAt: '2026-11-22T06:07:00.000Z', endsAt: '2026-11-23T04:07:00.000Z', answered: null, people: null, needsMe: true };
    expect(decodeTwinAskListV0({ items: [row] })?.[0]).not.toHaveProperty('askerName');
    expect(decodeTwinAskListV0({ items: [{ ...row, askerName: 'QATwinB' }] })?.[0]).toMatchObject({ askerName: 'QATwinB' });
    expect(decodeTwinAskListV0({ items: [{ ...row, role: 'asker', needsMe: false, answered: 0, people: 1, askerName: 'QATwinB' }] })?.[0]).not.toHaveProperty('askerName');
    // A name that is not text makes the row unreadable, like the huddle list's initiatorName.
    expect(decodeTwinAskListV0({ items: [{ ...row, askerName: 7 }] })).toBeNull();
  });

  it('counts on the 需要你 tab whether or not its notice was read, and once', () => {
    const rows = parseServerNotifications([
      notice('n-1', { kind: 'twin_ask', askId: 'a-1', node: 'asked' }),
      // A question the list read before does not have yet: its notice counts until the list is read again.
      notice('n-2', { kind: 'twin_ask', askId: 'a-9', node: 'asked' }),
      { id: 'n-3', type: 'system', title: '新留言', message: 'x', read: false },
    ]);
    expect(rows.map(opensTwinAsk)).toEqual(['a-1', 'a-9', null]);
    const allRead = rows.map((row) => ({ ...row, read: true }));

    expect(needsYouCount(0, rows, null, ['a-1'])).toBe(1 + 1 + 1);
    expect(needsYouCount(0, allRead, null, ['a-1'])).toBe(1);
    expect(needsYouCount(2, allRead, 1, ['a-1'])).toBe(2 + 1 + 1);
    // The same question on two pages of the list is still one.
    expect(needsYouCount(0, allRead, null, ['a-1', 'a-1'])).toBe(1);
    // Once answered it leaves the list, and its read notice adds nothing.
    expect(needsYouCount(0, allRead, null, [])).toBe(0);
    // When the list could not be read the notices count as before.
    expect(needsYouCount(0, rows, null, null)).toBe(3);
    expect(needsYouCount(0, allRead)).toBe(0);
  });

  it('comes first on the 问遍身边人 list, the one ending soonest first; the rest stay newest first', () => {
    const fromServer = [
      ask({ id: 'mine', role: 'asker', needsMe: false, createdAt: '2026-11-22T05:30:00.000Z', endsAt: '2026-11-23T05:30:00.000Z' }),
      ask(),
      ask({ id: 'a-6', createdAt: '2026-11-21T10:00:00.000Z', endsAt: '2026-11-22T10:00:00.000Z' }),
      ask({ id: 'old', status: 'closed', needsMe: false, createdAt: '2026-11-20T10:00:00.000Z', endsAt: '2026-11-21T10:00:00.000Z' }),
      ask({ id: 'past', createdAt: '2026-11-20T09:00:00.000Z', endsAt: '2026-11-21T09:00:00.000Z' }),
    ];
    expect(twinAsksWaitingForMe(fromServer, NOW).map((item) => item.id)).toEqual(['a-6', 'a-1']);
    expect(twinAskListInOrder(fromServer, NOW).map((item) => item.id)).toEqual(['a-6', 'a-1', 'mine', 'old', 'past']);
    expect(twinAskListInOrder([], NOW)).toEqual([]);
  });

  it('is said on the 问遍身边人 row of the twin home, and nothing is said when none waits', () => {
    expect(twinAsksWaitingWords(0)).toBeNull();
    expect(twinAsksWaitingWords(1)).toEqual({ en: "A friend's question is waiting for your answer", zh: '有 1 个朋友的问题等你回答' });
    expect(twinAsksWaitingWords(2)).toEqual({ en: '2 questions from friends are waiting for your answer', zh: '有 2 个朋友的问题等你回答' });
  });
});

describe('where it shows', () => {
  it('待我处理 reads the 问遍身边人 list when it shows and when pulled, names the card and opens the question', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('const asks = useInfiniteQuery({ ...twinAskListQuery, enabled: signedIn && TWIN_ASK_ENABLED });');
    expect(matters).toContain('    ...(TWIN_ASK_ENABLED ? [twinAskListQuery.queryKey] : []),\n');
    expect(matters).toContain('twinAsks: askList,');
    // FIX-6 (12-01): a pull collects its reads so the spinner stops when they finish.
    expect(matters).toContain('if (TWIN_ASK_ENABLED) reads.push(asks.refetch());');
    expect(matters).toContain("(asks.isLoading && asks.fetchStatus !== 'idle')");
    expect(matters).toContain(': ask\n                  ? t(twinAskCardTitleWords(ask))');
    expect(matters).toContain(
      "navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinAskDetail', params: { id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });",
    );
    expect(matters).toMatch(/onPress=\{\(\) => openAsk\(item\.id\)\}[\s\S]{0,200}testID=\{`matters-twin-ask-\$\{item\.id\}`\}/);
    // A server with questions switched off answers 404 and is not reported as a failure.
    expect(matters).toContain("asks.error.failure === 'not_found'");
    expect(matters).toContain('testID="matters-pending-asks-error"');
  });

  it('the number on the tab reads the same list, again when the app comes back and when a newer question notice arrives', () => {
    const hook = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const asks = useInfiniteQuery({ ...twinAskListQuery, enabled: on && TWIN_ASK_ENABLED });');
    expect(hook).toContain("if (state === 'active' && TWIN_ASK_ENABLED) void readAgain(queryClient, [twinAskListQuery.queryKey]);");
    expect(hook).toContain('if (seenAskNotice.current !== 0 && newestAskNotice > seenAskNotice.current) void readAgain(queryClient, [twinAskListQuery.queryKey]);');
    expect(hook).toContain('const asksWaiting = asks.data ? twinAsksWaitingForMe(asks.data.pages.flat(), Date.now()).map((ask) => ask.id) : null;');
    // A5: the referrals waiting for my approval count with the twin pages, and their notice is left out once the list is read.
    expect(hook).toContain('return on ? needsYouCount(approvals, rows, requestsWaiting, asksWaiting, [...waiting.pages, ...(referralPages ?? [])]) : 0;');
  });

  it('the list, 待我处理, the tab and the twin home share one read, and answering reads it again', () => {
    expect(read('src/screens/four-zone/twinAskListQuery.ts')).toContain("queryKey: ['twin-ask', 'list'],");
    const list = read('src/screens/four-zone/TwinAskListScreen.tsx');
    expect(list).toContain('const asks = useInfiniteQuery(twinAskListQuery);');
    expect(list).toContain('const items = twinAskListInOrder(asks.data ? asks.data.pages.flat() : [], now.getTime());');
    const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
    expect(home).toContain('const asks = useInfiniteQuery({ ...twinAskListQuery, enabled: social.ask });');
    expect(home).toMatch(/\{asksWaiting \? \(\n\s+<Text style=\{styles\.rowAlert\} testID="twin-asks-waiting">/);
    expect(read('src/screens/four-zone/TwinAskDetailScreen.tsx')).toContain("void queryClient.invalidateQueries({ queryKey: ['twin-ask', 'list'] });");
  });
});
