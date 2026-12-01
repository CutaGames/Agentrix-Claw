/**
 * C-30 M-17: both friends had answered and 「时间收齐了，来选吧」 had arrived, but the initiator's plan page said
 * 「在收大家的时间」 for up to five minutes and nothing on it read again. Plans, asks and finds now read again when
 * their lists and detail pages come into view and when the app comes back to the front, and those pages can be pulled.
 * The app-wide five-minute staleTime stays as it is.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { readAgain } from '../readAgain';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const screen = (name: string) => read(`src/screens/four-zone/${name}.tsx`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('reading again', () => {
  it('marks everything under each key stale, the places of any stage included, and nothing else', async () => {
    const client = new QueryClient();
    const keys = [['twin-huddle', 'detail', 'h1'], ['twin-huddle', 'places', 'h1', 'proposed'], ['twin-huddle', 'detail', 'h2'], ['twin-huddle', 'list']];
    for (const key of keys) client.setQueryData(key, { seen: true });
    await readAgain(client, [['twin-huddle', 'detail', 'h1'], ['twin-huddle', 'places', 'h1']]);
    expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, false, false]);
    client.clear();
  });

  it('reads the page on screen again, and does not start a second read while one is under way', async () => {
    const client = new QueryClient();
    const answers: Array<(value: string) => void> = [];
    const queryFn = jest.fn(() => new Promise<string>((resolve) => answers.push(resolve)));
    const observer = new QueryObserver(client, { queryKey: ['twin-ask', 'detail', 'a1'], queryFn });
    const stop = observer.subscribe(() => undefined);
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);

    // The page comes into view while its first read is still under way.
    const first = readAgain(client, [['twin-ask', 'detail', 'a1']]);
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(1);
    answers[0]('collecting');
    await first;

    const second = readAgain(client, [['twin-ask', 'detail', 'a1']]);
    await settle();
    expect(queryFn).toHaveBeenCalledTimes(2);
    answers[1]('choosing');
    await second;
    expect(client.getQueryData(['twin-ask', 'detail', 'a1'])).toBe('choosing');
    stop();
    client.clear();
  });
});

describe('the pages that read again', () => {
  const pages: Array<[string, string, string]> = [
    ['TwinHuddleListScreen', "useReadAgainOnFocus([['twin-huddle', 'list'], ['twin-huddle-series', 'list'], TWIN_HUDDLE_FILL_INVITES_QUERY_KEY]);", 'twin-huddle-list-screen'],
    [
      'TwinHuddleDetailScreen',
      "useReadAgainOnFocus([\n    ['twin-huddle', 'detail', id],\n    ['twin-huddle', 'places', id],\n    ['twin-huddle', 'money', id],\n    ['twin-huddle', 'fill', id],\n  ]);",
      'twin-huddle-detail-screen',
    ],
    ['TwinHuddleSeriesDetailScreen', "useReadAgainOnFocus([['twin-huddle-series', 'detail', id]]);", 'twin-huddle-series-detail-screen'],
    ['TwinAskListScreen', "useReadAgainOnFocus([['twin-ask', 'list']]);", 'twin-ask-list-screen'],
    ['TwinAskDetailScreen', "useReadAgainOnFocus([['twin-ask', 'detail', id]]);", 'twin-ask-detail-screen'],
    ['TwinFindListScreen', "useReadAgainOnFocus([['twin-find', 'list']]);", 'twin-find-list-screen'],
    ['TwinFindDetailScreen', "useReadAgainOnFocus([['twin-find', 'detail', id]]);", 'twin-find-detail-screen'],
  ];

  it.each(pages)('%s reads again when it comes into view and can be pulled', (name, call, testID) => {
    const page = screen(name);
    expect(page).toContain("import { useReadAgainOnFocus } from './useReadAgainOnFocus';");
    expect(page).toContain(call);
    const at = page.indexOf(`testID="${testID}"`);
    expect(at).toBeGreaterThan(0);
    expect(page.slice(page.lastIndexOf('<ScrollView', at), at)).toContain('refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}');
  });

  it('the keys read again are the ones those pages and their cards read', () => {
    expect(screen('TwinHuddleListScreen')).toContain('const plans = useInfiniteQuery(twinHuddleListQuery);');
    expect(read('src/screens/four-zone/twinHuddleListQuery.ts')).toContain("queryKey: ['twin-huddle', 'list'],");
    // M-43: the weekly plans, finds and invitations are one read each with 待我处理 and the tab (twinWaitingQueries.ts).
    expect(screen('TwinHuddleSeriesSection')).toContain('const series = useQuery(twinHuddleSeriesListQuery);');
    expect(read('src/screens/four-zone/twinWaitingQueries.ts')).toContain("queryKey: ['twin-huddle-series', 'list'],");
    expect(screen('TwinHuddleFillInvitesSection')).toContain('const invites = useQuery(twinHuddleFillInvitesQuery);');
    expect(read('src/screens/four-zone/twinWaitingQueries.ts')).toContain('queryKey: TWIN_HUDDLE_FILL_INVITES_QUERY_KEY,');
    expect(screen('TwinHuddleFillInviteScreen')).toContain("export const TWIN_HUDDLE_FILL_INVITES_QUERY_KEY = ['twin-huddle', 'fill-invites'] as const;");
    expect(screen('TwinHuddleDetailScreen')).toContain("queryKey: ['twin-huddle', 'detail', id]");
    expect(screen('TwinHuddlePlacesCard')).toContain("const key = ['twin-huddle', 'places', huddleId, stage];");
    expect(screen('TwinHuddleMoneyCard')).toContain("const key = ['twin-huddle', 'money', huddleId];");
    expect(screen('TwinHuddleFillCard')).toContain("const key = ['twin-huddle', 'fill', huddleId];");
    expect(screen('TwinHuddleSeriesDetailScreen')).toContain("queryKey: ['twin-huddle-series', 'detail', id]");
    expect(screen('TwinAskListScreen')).toContain('const asks = useInfiniteQuery(twinAskListQuery);');
    expect(read('src/screens/four-zone/twinAskListQuery.ts')).toContain("queryKey: ['twin-ask', 'list'],");
    expect(screen('TwinAskDetailScreen')).toContain("queryKey: ['twin-ask', 'detail', id]");
    expect(screen('TwinFindListScreen')).toContain('const finds = useInfiniteQuery(twinFindListQuery);');
    expect(read('src/screens/four-zone/twinWaitingQueries.ts')).toContain("queryKey: ['twin-find', 'list'],");
    expect(screen('TwinFindDetailScreen')).toContain("queryKey: ['twin-find', 'detail', id]");
  });

  it('when a page comes into view and when the app comes back to the front; the app-wide staleTime stays', () => {
    const hook = read('src/screens/four-zone/useReadAgainOnFocus.ts');
    expect(hook).toMatch(
      /useFocusEffect\(\n\s+useCallback\(\(\) => \{\n\s+void again\(\);\n\s+const front = AppState\.addEventListener\('change', \(state\) => \{\n\s+if \(state === 'active'\) void again\(\);\n\s+\}\);\n\s+return \(\) => front\.remove\(\);/,
    );
    expect(hook).toContain('void again().finally(() => setPulling(false));');
    expect(read('App.tsx')).toContain('queries: { staleTime: 5 * 60 * 1000, retry: 2 },');
  });

  it('M-20: with the keyboard up, one tap on the plan page reaches the button', () => {
    expect(screen('TwinHuddleDetailScreen')).toContain('testID="twin-huddle-detail-screen" keyboardShouldPersistTaps="handled">');
  });
});
