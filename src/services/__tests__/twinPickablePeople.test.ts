/**
 * C-32 M-24: A had 「验收乙」「验收丙」 in 关系簿 from swapping cards, yet 问朋友 said 「关系簿里还没有能问的人」 and 帮我找人
 * only said so after the topic and question were filled in. The people one can pick are those given a tier after their
 * Agent sent a request, kept apart from 关系簿. Whether people who swapped cards should be pickable is the owner's call;
 * these are the parts that do not wait for it: ① say who can be picked and where, with a button there; ② 帮我找人 says
 * it on entry; ③ 关系簿 means one thing only. C-34 follow-ups: 每周固定 can't be sent either and now says so like 帮我找人;
 * 「去分档」 opens Agent 护照 on the requests, and only once someone's Agent has asked.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  TWIN_NO_ONE_TO_PICK_LEAD,
  TWIN_NO_REQUESTS_YET_WORDS,
  TWIN_UNNAMED_FRIEND_WORDS,
  twinFriendPickLabels,
  twinNoOneToPickWords,
  twinTierPlaceWords,
  twinViewPeopleNamed,
} from '../twinPickablePeople';
import { twinFindMeetUnavailableWords } from '../twinFindView';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const screen = (name: string) => read(`src/screens/four-zone/${name}.tsx`);

const FORMS = [
  { name: 'TwinAskStartScreen', use: `<TwinNoOneToPick verb="ask" friendsKey={['twin-ask', 'friends']} byName testID="twin-ask-no-friends" />`, key: "queryKey: ['twin-ask', 'friends']" },
  { name: 'TwinHuddleStartScreen', use: `<TwinNoOneToPick verb="plan" friendsKey={['twin-huddle', 'friends']} byName testID="twin-huddle-no-friends" />`, key: "queryKey: ['twin-huddle', 'friends']" },
  { name: 'TwinHuddleSeriesStartScreen', use: `<TwinNoOneToPick verb="weekly" friendsKey={['twin-huddle', 'friends']} testID="twin-huddle-series-no-friends" />`, key: "queryKey: ['twin-huddle', 'friends']" },
  { name: 'TwinFindStartScreen', use: `<TwinNoOneToPick verb="find" friendsKey={['twin-find', 'friends']} testID="twin-find-no-friends" />`, key: "queryKey: ['twin-find', 'friends']" },
];

describe('who can be picked (M-24)', () => {
  it('① says who can be picked and where a tier is given, on the phone when this build shows requests, otherwise on the web', () => {
    const phone = twinNoOneToPickWords('ask', true);
    expect(phone.lead.zh).toBe('还没有能问的人。');
    expect(phone.who.zh).toBe(
      '能选的有两种人：用邀请链接加的朋友，对方同意以后就能选；还有你分过档的人：对方的 Agent 给你发来请求后，在「Agent 护照 → 别人的 Agent 发来的请求」里给他分档。交换名片记进关系簿的人暂时选不了。',
    );
    expect(phone.who.en).toContain("under Agent passport → Requests from other people's Agents.");
    const web = twinNoOneToPickWords('plan', false);
    expect(web.lead.zh).toBe('还没有能约的人。');
    expect(web.who.zh).toContain('在网页「设置 → 隐私 → 别人的 Agent 发来的请求」里给他分档');
    expect(TWIN_NO_ONE_TO_PICK_LEAD.find.zh).toBe('还没有能托的朋友，这一项现在发不出去。');
    expect(TWIN_NO_ONE_TO_PICK_LEAD.weekly.zh).toBe('还没有能约的人，这一项现在发不出去。');
    expect(TWIN_NO_REQUESTS_YET_WORDS.zh).toBe('还没有人的 Agent 给你发过请求，所以现在没有能分档的人。');
  });

  it.each(FORMS)('① $name shows it when no one can be picked, and reads that same list again on return', ({ name, use, key }) => {
    const source = screen(name);
    expect(source).toContain(use);
    expect(source).toContain(key);
  });

  it('① 「去分档」 shows only once someone has asked, in builds that show requests on the phone, and both lists read again on return', () => {
    const notice = screen('TwinNoOneToPick');
    expect(notice).toContain('useReadAgainOnFocus([props.friendsKey, AGENT_REQUESTS_QUERY_KEY]);');
    expect(notice).toContain('const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0, enabled: AGENT_COLLABORATION_ENABLED });');
    expect(notice).toContain('const asked = requests.data !== undefined && requests.data.requests.length > 0;');
    expect(notice).toContain('const words = twinNoOneToPickWords(props.verb, AGENT_COLLABORATION_ENABLED);');
    expect(notice).toMatch(/\{requests\.data !== undefined && !asked \? \(\n\s+<Text style=\{styles\.muted\} testID=\{`\$\{props\.testID\}-no-requests`\}>\n\s+\{t\(TWIN_NO_REQUESTS_YET_WORDS\)\}/);
    expect(notice).toMatch(/\{asked \? \(\n\s+<TouchableOpacity\n\s+style=\{styles\.button\}\n\s+onPress=\{\(\) => navigation\.navigate\('TwinPassport', \{ focus: 'requests' \}\)\}/);
    expect(notice.match(/<TouchableOpacity/g)).toHaveLength(1);
    const card = read('src/components/AgentRequestsCard.tsx');
    expect(card).toContain("export const AGENT_REQUESTS_QUERY_KEY = ['four-zone', 'agent-collaboration'] as const;");
    expect(card).toContain('const query = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0 });');
    expect(card).toContain('<View style={styles.card} onLayout={props.onLayout} testID="agent-requests-card">');
  });

  it('C-86 #3 (FR-3): a person with no name is worded in the reader’s language, numbered when there are several, and every friend list uses it', () => {
    const zh = (words: { zh: string; en: string }) => words.zh;
    const en = (words: { zh: string; en: string }) => words.en;
    const list = [
      { friendRef: 'rel:a', label: '老王' },
      { friendRef: 'rel:b', label: '' },
      { friendRef: 'rel:c', label: '  ' },
    ];
    expect(twinFriendPickLabels(list, zh).map((friend) => friend.label)).toEqual(['老王', '没设名字的朋友 1', '没设名字的朋友 2']);
    expect(twinFriendPickLabels([{ friendRef: 'rel:b', label: '' }], en).map((friend) => friend.label)).toEqual(['Friend with no name set']);
    expect(twinFriendPickLabels(list, zh)[0]).toBe(list[0]);
    expect(TWIN_UNNAMED_FRIEND_WORDS.zh).toBe('没设名字的朋友');
    for (const name of ['TwinHuddleStartScreen', 'TwinHuddleSeriesStartScreen', 'TwinAskStartScreen', 'TwinFindStartScreen', 'TwinFindDetailScreen', 'TwinHuddleFillCard']) {
      const source = screen(name);
      expect([name, (source.match(/select: \(list\) => twinFriendPickLabels\(list, t\)/g) ?? []).length]).toEqual([name, 1]);
      expect([name, (source.match(/\.friends\(\)/g) ?? []).length]).toEqual([name, 1]);
    }
  });

  it('FR-8: a page that lists people words the ones with no name the same way, and leaves any other view alone', () => {
    const zh = (words: { zh: string; en: string }) => words.zh;
    const view = { id: 'h-1', role: 'initiator', people: [{ ref: 'rel:a', label: '老王' }, { ref: 'rel:b', label: '' }] };
    expect(twinViewPeopleNamed(view, zh)).toEqual({ ...view, people: [{ ref: 'rel:a', label: '老王' }, { ref: 'rel:b', label: '没设名字的朋友' }] });
    expect(view.people[1].label).toBe('');
    const invited = { id: 'h-1', role: 'invited', initiatorName: '' };
    expect(twinViewPeopleNamed(invited, zh)).toBe(invited);
    const counted = { id: 'a-1', people: 3 };
    expect(twinViewPeopleNamed(counted, zh)).toBe(counted);
    expect(twinViewPeopleNamed(null, zh)).toBeNull();
    for (const [name, query] of [
      ['TwinHuddleDetailScreen', 'mobileTwinHuddleClient().get(id), select: (view) => twinViewPeopleNamed(view, t) });'],
      ['TwinHuddleSeriesDetailScreen', 'mobileTwinHuddleSeriesClient().get(id), select: (view) => twinViewPeopleNamed(view, t) });'],
      ['TwinAskDetailScreen', 'mobileTwinAskClient().get(id), select: (view) => twinViewPeopleNamed(view, t) });'],
      ['TwinFindDetailScreen', 'mobileTwinFindClient().get(id), select: (view) => twinViewPeopleNamed(view, t) });'],
    ]) {
      expect([name, screen(name).includes(query)]).toEqual([name, true]);
    }
  });

  it('C-34 ② Agent 护照 opened from 「去分档」 lands on the requests and keeps them in view until the owner scrolls', () => {
    const passport = screen('TwinPassportScreen');
    expect(passport).toContain("const toRequests = useRoute<PassportRoute>().params?.focus === 'requests';");
    expect(passport).toContain('{AGENT_COLLABORATION_ENABLED ? <AgentRequestsCard onLayout={toRequests ? landOnRequests : undefined} /> : null}');
    expect(passport).toContain('if (!ownerScrolled.current) scroll.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - 12), animated: false });');
    expect(passport).toMatch(/<ScrollView\n\s+ref=\{scroll\}\n\s+onScrollBeginDrag=\{\(\) => \{\n\s+ownerScrolled\.current = true;/);
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toContain("TwinPassport: { tab?: string; ref?: string; focus?: 'requests' } | undefined;");
  });

  it('C-34 ① 每周固定 says it at the top on entry, and 「邀请他们」 says it before anything else', () => {
    const source = screen('TwinHuddleSeriesStartScreen');
    const notice = source.indexOf('<TwinNoOneToPick verb="weekly"');
    expect(notice).toBeGreaterThan(source.indexOf("zh: '发起每周固定'"));
    expect(notice).toBeLessThan(source.indexOf('<TwinHuddleOptInNotice />'));
    expect(source.match(/<TwinNoOneToPick /g)).toHaveLength(1);
    expect(source).toContain('const nobody = friends.data !== undefined && friends.data.length === 0;');
    expect(source).toMatch(/const submit = \(\): void => \{\n\s+if \(nobody\) \{\n\s+setProblem\(TWIN_NO_ONE_TO_PICK_LEAD\.weekly\);\n\s+return;/);
  });

  it('② 帮我找人 says it at the top on entry, and 「去问」 says no one can be asked before anything else', () => {
    const source = screen('TwinFindStartScreen');
    const notice = source.indexOf('<TwinNoOneToPick verb="find"');
    expect(notice).toBeGreaterThan(source.indexOf('{t(TWIN_FIND_HOW_WORDS)}'));
    expect(notice).toBeLessThan(source.indexOf("zh: '话题'"));
    expect(source.match(/<TwinNoOneToPick /g)).toHaveLength(1);
    expect(source).toContain('const nobody = friends.data !== undefined && friends.data.length === 0;');
    expect(source).toMatch(/const submit = \(\): void => \{\n\s+if \(nobody\) \{\n\s+setProblem\(TWIN_NO_ONE_TO_PICK_LEAD\.find\);\n\s+return;/);
  });

  it('③ nothing in plans, asks and finds calls the people with a tier 关系簿 any more', () => {
    const files = [
      ...['TwinAskStartScreen', 'TwinHuddleStartScreen', 'TwinHuddleSeriesStartScreen', 'TwinFindStartScreen', 'TwinFindDetailScreen', 'TwinAskSettingsScreen'].map(
        (name) => `src/screens/four-zone/${name}.tsx`,
      ),
      ...['twinFindView', 'twinHuddleSeriesView', 'twinHuddleView', 'twinAskView'].map((name) => `src/services/${name}.ts`),
    ];
    for (const file of files) {
      const source = read(file);
      expect({ file, zh: /zh: ['`][^'`]*关系簿/.test(source), en: /en: ['`"][^'`"]*relationship book/i.test(source) }).toEqual({ file, zh: false, en: false });
    }
    expect(twinFindMeetUnavailableWords('asker', '阿强').zh).toBe('阿强已经不在你分过档的人里，这里没法替你约。');
    expect(screen('TwinAskSettingsScreen')).toContain('zh: `档位就是你在${twinTierPlaceWords(AGENT_COLLABORATION_ENABLED).zh}里给对方分的档。');
    expect(twinTierPlaceWords(true).zh).toBe('「Agent 护照 → 别人的 Agent 发来的请求」');
  });
});
