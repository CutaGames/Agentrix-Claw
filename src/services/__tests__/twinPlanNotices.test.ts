/**
 * C-30 M-18: when 「时间收齐了，来选吧」 arrived, nothing on the phone led to the plan. Its row on 通知 was only marked
 * read, its second line was the English copy of the same sentence, and 需要你 → 待我处理 said 「没有要你处理的事。」.
 * Plan, ask and find notices now read in the app's language and open the page they are about, and the plans whose
 * turn is mine are listed under 待我处理.
 */
import { jest, describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: async () => [] }));

import { parseServerNotifications } from '../serverNotifications';
import { buildMattersPending, mattersDueLabel } from '../mattersPending';
import { twinHuddleStatusWords } from '../twinHuddleView';
import { TWIN_HUDDLE_KIND_LABELS_V0, type TwinHuddleListItemV0 } from '../../../shared/types/twin-huddle';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const HUDDLE = '0b6f3c1e-0000-4000-8000-000000000001';

function notice(data: Record<string, unknown>, title = '时间收齐了，来选吧。', message = 'The answers are in. Pick a time.') {
  return { id: 'n-1', type: 'system', title, message, read: false, data: { ...data, dedupeKey: 'x' }, createdAt: '2026-11-22T01:20:00.000Z' };
}

describe('plan, ask and find notices on 通知', () => {
  it('say what they are about over their one sentence, both in the language the app shows, and open the plan', () => {
    const [row] = parseServerNotifications([notice({ kind: 'twin_huddle', huddleId: HUDDLE, node: 'pick' })]);
    expect(row).toMatchObject({
      topic: { zh: '约个时间', en: 'Plan a time' },
      sentence: { zh: '时间收齐了，来选吧。', en: 'The answers are in. Pick a time.' },
      opens: { screen: 'TwinHuddleDetail', params: { id: HUDDLE } },
    });
  });

  it.each([
    [{ kind: 'twin_huddle', huddleId: 'h-1', node: 'settled' }, { screen: 'TwinHuddleDetail', params: { id: 'h-1' } }, '约个时间'],
    // D-112 #3: the sheet that waits for my part opens the plan on the sheet.
    [{ kind: 'twin_huddle_money', huddleId: 'h-1', billId: 'b-1', node: 'ask' }, { screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'money' } }, '约个时间'],
    // M-43: someone brought waits for my yes, and being asked to bring someone: the page opens on its 「还缺人？」 card.
    [{ kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'p-1', node: 'agreed' }, { screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } }, '约个时间'],
    [{ kind: 'twin_huddle_fill', huddleId: 'h-1', node: 'ask_bridge' }, { screen: 'TwinHuddleDetail', params: { id: 'h-1', section: 'fill' } }, '约个时间'],
    [{ kind: 'twin_huddle_fill', huddleId: 'h-1', personId: 'p-1', node: 'decided' }, { screen: 'TwinHuddleDetail', params: { id: 'h-1' } }, '约个时间'],
    [{ kind: 'twin_huddle_fill', personId: 'p-1', node: 'ask_brought' }, { screen: 'TwinHuddleFillInvite', params: { personId: 'p-1' } }, '约个时间'],
    [{ kind: 'twin_huddle_series', seriesId: 's-1', node: 'invite' }, { screen: 'TwinHuddleSeriesDetail', params: { id: 's-1' } }, '每周固定'],
    [{ kind: 'twin_ask', askId: 'a-1', node: 'asked' }, { screen: 'TwinAskDetail', params: { id: 'a-1' } }, '问遍身边人'],
    // M-43: a friend agreed to be introduced and waits for the asker's nod: the page opens on that friend.
    [{ kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'offered' }, { screen: 'TwinFindDetail', params: { id: 'f-1', section: 'offers' } }, '帮我找人'],
    [{ kind: 'twin_find', findId: 'f-1', role: 'asker', node: 'connected' }, { screen: 'TwinFindDetail', params: { id: 'f-1' } }, '帮我找人'],
    [{ kind: 'twin_find', findId: 'f-1', role: 'bridge', node: 'asked' }, { screen: 'TwinFindDetail', params: { id: 'f-1' } }, '帮我找人'],
    [{ kind: 'twin_find', findId: 'f-1', role: 'candidate', bridgeId: 'br-1', node: 'intro' }, { screen: 'TwinFindIntro', params: { bridgeId: 'br-1' } }, '帮我找人'],
  ])('%j opens %j', (data, opens, topic) => {
    const [row] = parseServerNotifications([notice(data)]);
    expect(row.opens).toEqual(opens);
    expect(row.topic?.zh).toBe(topic);
  });

  it('opens nothing without the id it needs, and leaves every other row as the server wrote it', () => {
    const rows = parseServerNotifications([
      notice({ kind: 'twin_huddle', node: 'pick' }),
      notice({ kind: 'twin_find', role: 'candidate', findId: 'f-1', node: 'intro' }),
      notice({ alertKind: 'twin_lead', ref: 'lead-1' }, '新留言', '有人给你的分身留了联系方式'),
      notice({ kind: 'digital_twin_weekly_digest' }, '本周小结', 'Weekly digest'),
      { ...notice({}), data: null },
    ]);
    expect(rows.map((row) => 'opens' in row)).toEqual([false, false, false, false, false]);
    expect(rows[0].topic).toEqual({ zh: '约个时间', en: 'Plan a time' });
    expect(rows.slice(2).map((row) => 'topic' in row || 'sentence' in row)).toEqual([false, false, false]);
    expect(rows[3]).toMatchObject({ title: '本周小结', body: 'Weekly digest' });
  });

  it('keeps the sentence it has when the server wrote it in one language only', () => {
    const [row] = parseServerNotifications([notice({ kind: 'twin_ask', askId: 'a-1' }, '有人问你一件事。', '')]);
    expect(row.sentence).toEqual({ zh: '有人问你一件事。', en: '有人问你一件事。' });
  });
});

describe('通知 page (M-18)', () => {
  const page = read('src/screens/notifications/NotificationCenterScreen.tsx');
  const navigator = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');

  it('opens the page a notice is about only where the four-zone 分身 stack has it', () => {
    const start = page.indexOf('const TWIN_PAGE_BUILT');
    const pairs = [...page.slice(start, page.indexOf('};', start)).matchAll(/^ {2}(Twin\w+): (\w+),$/gm)].map((match) => [match[1], match[2]]);
    expect(pairs.map(([screen]) => screen).sort()).toEqual([
      'TwinAskDetail',
      'TwinFindDetail',
      'TwinFindIntro',
      'TwinHuddleDetail',
      'TwinHuddleFillInvite',
      'TwinHuddleSeriesDetail',
      // A5: 转介, opened by a referral waiting for my approval.
      'TwinReferrals',
    ]);
    for (const [screen, flag] of pairs) {
      expect(navigator).toMatch(new RegExp(`\\{${flag} \\? \\(\\n\\s+<TwinStack\\.Screen name="${screen}"`));
    }
    expect(page).toContain(
      "} else if (row.opens && TWIN_PAGE_BUILT[row.opens.screen] && isMobileV6FeatureEnabled('mobile.four_zone_ia')) {\n" +
        '      // M-18: a plan, ask or find notice opens the page it is about, the same way.\n' +
        '      navigation.navigate(\n' +
        "        'Main',\n" +
        "        { screen: 'Twin', params: { screen: row.opens.screen, params: { ...row.opens.params, back }, initial: false } },\n" +
        '        { pop: true },\n' +
        '      );',
    );
  });

  it('a row shows what it is about over its sentence, in the language the app shows', () => {
    expect(page).toContain("const title = item.topic ? t(item.topic) : item.title || t({ en: 'Notification', zh: '通知' });");
    expect(page).toContain("const body = item.sentence ? t(item.sentence) : isPushOnlyBody(item.body) ? (hint ? t(hint) : '') : item.body;");
    expect(page).toContain('{body ? <Text style={styles.itemBody} numberOfLines={3}>{body}</Text> : null}');
    expect(page).not.toContain('{item.body}');
  });
});

describe('需要你 → 待我处理 lists the plans whose turn is mine (M-18)', () => {
  const NOW = Date.parse('2026-11-22T01:30:00.000Z');
  const plan = (overrides: Partial<TwinHuddleListItemV0> = {}): TwinHuddleListItemV0 => ({
    id: 'h-1',
    role: 'initiator',
    kind: 'meal',
    status: 'choosing',
    stageEndsAt: '2026-11-23T01:20:00.000Z',
    createdAt: '2026-11-22T01:00:00.000Z',
    needsMe: true,
    ...overrides,
  });

  it('lists a plan while it waits for me, soonest stage end first', () => {
    const items = buildMattersPending({
      twinHuddles: [
        plan(),
        plan({ id: 'h-2', status: 'collecting', needsMe: false }),
        plan({ id: 'h-3', role: 'invited', status: 'confirming', stageEndsAt: '2026-11-22T05:00:00.000Z' }),
      ],
      now: NOW,
    });
    expect(items.map((item) => [item.key, item.dueAt])).toEqual([
      ['twin_huddle:h-3', '2026-11-22T05:00:00.000Z'],
      ['twin_huddle:h-1', '2026-11-23T01:20:00.000Z'],
    ]);
    expect(items[0]).toMatchObject({ kind: 'twin_huddle', priority: 'action', expired: false, capabilities: null });
    expect(mattersDueLabel(items[0], NOW, 'zh')).toBe('还剩 3 小时');
  });

  it('names the card from the plan: 「吃饭 · 时间收齐了，等你选」', () => {
    const one = plan();
    expect(`${TWIN_HUDDLE_KIND_LABELS_V0[one.kind].zh} · ${twinHuddleStatusWords(one).zh}`).toBe('吃饭 · 时间收齐了，等你选');
  });

  it('the page reads the 约个时间 list again when it shows and when pulled, and opens the plan', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('const huddles = useInfiniteQuery({ ...twinHuddleListQuery, enabled: signedIn && TWIN_HUDDLE_ENABLED });');
    expect(matters).toContain('useReadAgainOnFocus([\n    ...(TWIN_HUDDLE_ENABLED ? [twinHuddleListQuery.queryKey] : []),');
    expect(matters).toContain('twinHuddles: plans,');
    // FIX-6 (12-01): a pull collects its reads so the spinner stops when they finish.
    expect(matters).toContain('if (TWIN_HUDDLE_ENABLED) reads.push(huddles.refetch());');
    expect(matters).toContain('? t(twinHuddleRowWords(plan))');
    expect(matters).toContain(
      "navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinHuddleDetail', params: { id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });",
    );
    expect(matters).toMatch(/onPress=\{\(\) => openPlan\(item\.id\)\}[\s\S]{0,200}testID=\{`matters-twin-huddle-\$\{item\.id\}`\}/);
    // A server with plans switched off answers 404 and is not reported as a failure.
    expect(matters).toContain("huddles.error.failure === 'not_found'");
    expect(matters).toContain('testID="matters-pending-plans-error"');
  });

  it('the 约个时间 list and 待我处理 share one read', () => {
    expect(read('src/screens/four-zone/TwinHuddleListScreen.tsx')).toContain('const plans = useInfiniteQuery(twinHuddleListQuery);');
    expect(read('src/screens/four-zone/twinHuddleListQuery.ts')).toContain("queryKey: ['twin-huddle', 'list'],");
  });
});
