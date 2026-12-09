/**
 * M-29 / M-31: with 「朋友问我时，分身先替我答」 or 「让分身替我商量」 on, the settings page says why the twin still answers no
 * one: the 代表范围 lacks something (named as the web form names it, opened on the web) or no tier has a topic open.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  REPRESENTATION_ACTIONS,
  REPRESENTATION_AUDIENCES,
  REPRESENTATION_CHANNELS,
  REPRESENTATION_MANDATE_SCHEMA_VERSION,
  REPRESENTATION_MODES,
  evaluateRepresentationMandateV1,
  type RepresentationMandateTermsV1,
  type RepresentationMandateV1,
} from '../../../shared/types/representation-mandate';
import { digitalTwinEveryoneMandateTermsV1 } from '../../../shared/types/digital-twin-everyone';
import { TWIN_ASK_MANDATE_TOPIC_V0, type TwinAskSharingV0 } from '../../../shared/types/twin-ask';
import {
  TWIN_REPRESENTATION_CHECKS,
  twinPrechatTopicNote,
  twinRepresentationGap,
  twinRepresentationGapWords,
  twinRepresentationMissingWords,
  twinRepresentationWidenableOnPhone,
  type TwinRepresentationMissing,
  type TwinRepresentationUse,
} from '../twinRepresentationGap';
import { TWIN_ASK_NO_TIER_OPEN_WORDS, twinAskNoTierOpen } from '../twinAskView';
import { getTwinStatusWebUrl } from '../webHandoff';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.parse('2026-11-22T05:00:00.000Z');
const FROM = '2026-11-21T00:00:00.000Z';
const USES: TwinRepresentationUse[] = ['ask', 'huddle'];

function mandate(terms: Partial<RepresentationMandateTermsV1> = {}, extra: Partial<RepresentationMandateV1> = {}): RepresentationMandateV1 {
  return {
    schemaVersion: REPRESENTATION_MANDATE_SCHEMA_VERSION,
    agentAccountId: 'agent-1',
    grantRef: 'grant-1',
    grantVersion: 1,
    status: 'active',
    revocationEpoch: 0,
    terms: { ...digitalTwinEveryoneMandateTermsV1(FROM), ...terms },
    ...extra,
  };
}

const AGENTS_A2A: Partial<RepresentationMandateTermsV1> = { audiences: ['public', 'agent'], channels: ['web', 'a2a'] };

describe('M-29: what the 代表范围 still lacks for friends', () => {
  it('a one-tap twin covers visitors on its page only: the ask hint names 对谁 and 在哪里, the plan hint 替你接预约 too', () => {
    const oneTap = mandate();
    const ask = twinRepresentationGap(oneTap, 'ask', NOW);
    expect(ask).toEqual({ kind: 'missing', missing: [{ field: 'audiences', value: 'agent' }, { field: 'channels', value: 'a2a' }] });
    const huddle = twinRepresentationGap(oneTap, 'huddle', NOW);
    expect(huddle).toEqual({
      kind: 'missing',
      missing: [{ field: 'actions', value: 'appointment' }, { field: 'audiences', value: 'agent' }, { field: 'channels', value: 'a2a' }],
    });
    if (ask.kind === 'ok' || huddle.kind === 'ok') throw new Error('expected a gap');

    const askWords = twinRepresentationGapWords('ask', ask);
    expect(askWords.title.zh).toBe('分身现在还不能替你答');
    expect(askWords.detail.zh).toContain('现在还少：对谁「别的 Agent」、在哪里「Agent 之间（A2A）」。');
    // O-16 (1.5.4): the phone widens these itself, so the hint opens the phone's 公开状态, not the web.
    expect(askWords.detail.zh).toContain('到「分身 → 公开状态 → 代表范围」的「放宽」里一项一项加上，每一项都会先给你看会放宽什么，你点「确认扩大」才生效。');
    expect(askWords.action.zh).toBe('去放宽代表范围');
    expect(askWords.onPhone).toBe(true);
    // Money or answer modes the phone cannot add: still the web.
    const modes = twinRepresentationGapWords('ask', { kind: 'missing', missing: [{ field: 'modes', value: 'text' }] });
    expect(modes.detail.zh).toContain('这几项手机上还加不了，请到网页「公开状态 → 代表范围」点「修改范围」');
    expect(modes.action.zh).toBe('去网页修改范围');
    expect(modes.onPhone).toBeUndefined();
    expect(twinRepresentationWidenableOnPhone([{ field: 'actions', value: 'deposit' }])).toBe(false);
    expect(twinRepresentationWidenableOnPhone([{ field: 'topics' }, { field: 'actions', value: 'appointment' }])).toBe(true);
    expect(twinRepresentationWidenableOnPhone([])).toBe(false);
    expect(askWords.detail.en).toContain('Who it serves: Other Agents; Where: Agent to Agent (A2A)');

    const huddleWords = twinRepresentationGapWords('huddle', huddle);
    expect(huddleWords.title.zh).toBe('分身现在还不能替你商量');
    expect(huddleWords.detail.zh).toContain('朋友约你时');
    expect(huddleWords.detail.zh).toContain('能替你做的事「替你接预约」、对谁「别的 Agent」、在哪里「Agent 之间（A2A）」');
  });

  it('with the two boxes ticked, as on staging at 12:13, friends get answers; planning still needs 替你接预约', () => {
    expect(twinRepresentationGap(mandate(AGENTS_A2A), 'ask', NOW)).toEqual({ kind: 'ok' });
    expect(twinRepresentationGap(mandate(AGENTS_A2A), 'huddle', NOW)).toEqual({ kind: 'missing', missing: [{ field: 'actions', value: 'appointment' }] });
    expect(twinRepresentationGap(mandate({ ...AGENTS_A2A, actions: ['answer', 'appointment', 'lead', 'handoff'] }), 'huddle', NOW)).toEqual({ kind: 'ok' });
  });

  it('topics limited to a list: the web can only open them all again, so that is what it names', () => {
    const gap = twinRepresentationGap(mandate({ ...AGENTS_A2A, topics: ['facet-topic-1'] }), 'ask', NOW);
    expect(gap).toEqual({ kind: 'missing', missing: [{ field: 'topics' }] });
    expect(twinRepresentationGap(mandate({ ...AGENTS_A2A, topics: [TWIN_ASK_MANDATE_TOPIC_V0] }), 'ask', NOW)).toEqual({ kind: 'ok' });
    if (gap.kind === 'ok') throw new Error('expected a gap');
    expect(twinRepresentationGapWords('ask', gap).detail.zh).toContain('能谈的话题「你公开的全部话题」');
  });

  it('none, revoked, not started or ended: says which, and lists everything a new one needs', () => {
    const everything: TwinRepresentationMissing[] = [
      { field: 'actions', value: 'answer' },
      { field: 'modes', value: 'text' },
      { field: 'audiences', value: 'agent' },
      { field: 'channels', value: 'a2a' },
    ];
    expect(twinRepresentationGap(null, 'ask', NOW)).toEqual({ kind: 'none', missing: everything });
    expect(twinRepresentationGap(mandate(AGENTS_A2A, { status: 'revoked' }), 'ask', NOW)).toEqual({ kind: 'inactive', missing: everything });
    expect(twinRepresentationGap(mandate({ ...AGENTS_A2A, validFrom: '2026-11-23T00:00:00.000Z' }), 'ask', NOW).kind).toBe('inactive');
    const ended = twinRepresentationGap(mandate({ ...AGENTS_A2A, validUntil: '2026-11-22T00:00:00.000Z' }), 'ask', NOW);
    expect(ended).toEqual({ kind: 'expired', missing: everything });

    const none = twinRepresentationGap(null, 'ask', NOW);
    if (none.kind === 'ok' || ended.kind === 'ok') throw new Error('expected a gap');
    const noneWords = twinRepresentationGapWords('ask', none);
    expect(noneWords.detail.zh).toContain('可你还没有设代表范围');
    expect(noneWords.detail.zh).toContain('包括：能替你做的事「按你公开的内容回答问题」、回答方式「文字」、对谁「别的 Agent」、在哪里「Agent 之间（A2A）」。');
    expect(noneWords.action.zh).toBe('去网页设代表范围');
    expect(twinRepresentationGapWords('ask', ended).detail.zh).toContain('可你的代表范围已经过期');
  });

  it('says nothing is wrong exactly when the contract evaluator, which the backend uses, lets the twin answer', () => {
    const cases: RepresentationMandateV1[] = [
      mandate(),
      mandate(AGENTS_A2A),
      mandate({ ...AGENTS_A2A, actions: ['answer', 'appointment'] }),
      mandate({ ...AGENTS_A2A, modes: ['voice'] }),
      mandate({ ...AGENTS_A2A, topics: ['facet-topic-1'] }),
      mandate({ ...AGENTS_A2A, topics: ['twin_huddle'] }),
      mandate({ audiences: ['agent'], channels: ['a2a'], actions: ['appointment'] }),
      mandate(AGENTS_A2A, { status: 'revoked' }),
      mandate({ ...AGENTS_A2A, validUntil: '2026-11-22T00:00:00.000Z' }),
    ];
    for (const use of USES) {
      for (const item of cases) {
        const allowed = evaluateRepresentationMandateV1(item, { ...TWIN_REPRESENTATION_CHECKS[use], agentAccountId: item.agentAccountId, at: new Date(NOW).toISOString() }).allowed;
        const gap = twinRepresentationGap(item, use, NOW);
        expect({ use, terms: item.terms, ok: gap.kind === 'ok' }).toEqual({ use, terms: item.terms, ok: allowed });
        if (gap.kind !== 'ok') expect(gap.missing.length).toBeGreaterThan(0);
      }
    }
  });

  it('asks for what passGates asks the backend mandate port for, in both services', () => {
    const callIn = (relative: string): string => {
      const source = read(relative);
      const start = source.indexOf('this.mandates.check({');
      expect(start).toBeGreaterThan(-1);
      return source.slice(start, source.indexOf('});', start));
    };
    const services: Record<TwinRepresentationUse, string> = {
      ask: 'backend/src/modules/twin-ask/twin-ask.service.ts',
      huddle: 'backend/src/modules/twin-huddle/twin-huddle.service.ts',
      // prechat asks through twinPrechatMandateRequestV0 (checked in its own block below), not this.mandates.check({.
      prechat: '',
    };
    for (const use of USES) {
      const call = callIn(services[use]);
      const check = TWIN_REPRESENTATION_CHECKS[use];
      for (const key of ['action', 'mode', 'audience', 'channel', 'dataClass'] as const) expect(call).toContain(`${key}: '${check[key]}'`);
      expect(call).toContain(use === 'ask' ? 'topic: TWIN_ASK_MANDATE_TOPIC_V0' : `topic: '${check.topic}'`);
    }
    expect(TWIN_REPRESENTATION_CHECKS.ask.topic).toBe(TWIN_ASK_MANDATE_TOPIC_V0);
  });

  it('names every box and button exactly as the web form shows them, so the owner finds them there', () => {
    const web = read('frontend/lib/digital-twin/mandate-form.ts') + read('frontend/components/digital-twin/TwinMandateSettings.tsx') + read('frontend/components/digital-twin/TwinStatusPage.tsx');
    const items: TwinRepresentationMissing[] = [
      ...REPRESENTATION_ACTIONS.map((value) => ({ field: 'actions' as const, value })),
      ...REPRESENTATION_MODES.map((value) => ({ field: 'modes' as const, value })),
      ...REPRESENTATION_AUDIENCES.map((value) => ({ field: 'audiences' as const, value })),
      ...REPRESENTATION_CHANNELS.map((value) => ({ field: 'channels' as const, value })),
      { field: 'topics' },
    ];
    for (const item of items) {
      const words = twinRepresentationMissingWords([item]);
      const zh = /^(.+)「(.+)」$/.exec(words.zh);
      const enAt = words.en.indexOf(': ');
      expect(zh).not.toBeNull();
      for (const label of [zh![1], zh![2]]) expect(web).toContain(`zh: '${label}'`);
      for (const label of [words.en.slice(0, enAt), words.en.slice(enAt + 2)]) expect(web).toContain(`en: '${label}'`);
    }
    for (const label of ['公开状态', '代表范围', '修改范围', '确认扩大']) expect(web).toContain(`zh: '${label}'`);
    for (const label of ['Visibility', 'What your twin may do for you', 'Change the scope', 'Confirm widening']) expect(web).toContain(`en: '${label}'`);
  });

  it('opens 分身 → 公开状态 on the web, a page the web has', () => {
    expect(getTwinStatusWebUrl('agent-1', 'https://agentrix.top/')).toBe('https://agentrix.top/agents/agent-1/twin/status');
    expect(getTwinStatusWebUrl('bad id/..', 'https://agentrix.top')).toBeNull();
    expect(fs.existsSync(path.join(__dirname, '../../..', 'frontend/pages/agents/[agentId]/twin/status.tsx'))).toBe(true);
  });
});

describe('M-31: no tier has a topic open', () => {
  const tiers = (open: Array<{ topics: string[]; available?: boolean }>): TwinAskSharingV0 =>
    ({ tiers: open.map((tier, index) => ({ tier: ['family', 'close', 'work', 'public'][index], topics: tier.topics, available: tier.available ?? true })) }) as unknown as TwinAskSharingV0;

  it('true only once the tiers are read and none that can open topics has one', () => {
    expect(twinAskNoTierOpen(undefined)).toBe(false);
    expect(twinAskNoTierOpen(tiers([{ topics: [] }, { topics: [] }, { topics: [] }, { topics: [] }]))).toBe(true);
    expect(twinAskNoTierOpen(tiers([{ topics: ['food'] }, { topics: [] }, { topics: [] }, { topics: [] }]))).toBe(false);
    expect(twinAskNoTierOpen(tiers([{ topics: ['food'], available: false }, { topics: [] }, { topics: [] }, { topics: [] }]))).toBe(true);
  });

  it('points at the section by the heading it has on the page', () => {
    const screen = read('src/screens/four-zone/TwinAskSettingsScreen.tsx');
    expect(screen).toContain("zh: '每一档朋友能问哪些话题'");
    expect(TWIN_ASK_NO_TIER_OPEN_WORDS.zh).toContain('「每一档朋友能问哪些话题」');
    expect(TWIN_ASK_NO_TIER_OPEN_WORDS.en).toContain('"Which topics each tier may ask about"');
    expect(screen).toContain("en: 'Which topics each tier may ask about'");
  });
});

describe('M-29 / M-31 on the settings pages', () => {
  it('both hints sit right under 「朋友问我时，分身先替我答」, and 「去开话题」 scrolls to the tiers', () => {
    const screen = read('src/screens/four-zone/TwinAskSettingsScreen.tsx');
    const switchAt = screen.indexOf('testID="twin-ask-opt-in"');
    const capAt = screen.indexOf('twin-ask-cap-');
    const mandateHint = screen.indexOf('<TwinRepresentationHint use="ask" on={current.optIn} />');
    const tierHint = screen.indexOf('{current.optIn && twinAskNoTierOpen(sharing.data) ? (');
    expect(switchAt).toBeGreaterThan(-1);
    expect(mandateHint).toBeGreaterThan(switchAt);
    expect(tierHint).toBeGreaterThan(mandateHint);
    expect(capAt).toBeGreaterThan(tierHint);
    expect(screen).toContain('onPress={onShowTiers} testID="twin-ask-no-tier-open"');
    expect(screen).toContain('list.current?.scrollTo({ y: tiersAt.current, animated: true })');
    expect(screen).toContain('tiersAt.current = event.nativeEvent.layout.y;');
    expect(screen).toContain('listRef={list}');
    expect(read('src/screens/four-zone/TwinFormFrame.tsx')).toContain('const list = props.listRef ?? own;');
  });

  it('the plan hint sits right under 「让分身替我商量」', () => {
    const screen = read('src/screens/four-zone/TwinHuddleSettingsScreen.tsx');
    const switchAt = screen.indexOf('testID="twin-huddle-opt-in"');
    const hint = screen.indexOf('<TwinRepresentationHint use="huddle" on={current.optIn} />');
    expect(switchAt).toBeGreaterThan(-1);
    expect(hint).toBeGreaterThan(switchAt);
    expect(screen.indexOf('twin-huddle-cap-')).toBeGreaterThan(hint);
  });

  it('the hint reads the mandate as 公开状态 does, again when the app comes back, and opens the web page', () => {
    const hint = read('src/screens/four-zone/TwinRepresentationHint.tsx');
    const key = "['four-zone', 'twin-mandate', agentAccountId]";
    expect(hint).toContain(`queryKey: ${key}, queryFn: () => readTwinMandate(agentAccountId)`);
    expect(read('src/screens/four-zone/TwinMandateSection.tsx')).toContain(`const key = ${key};`);
    expect(hint).toContain("if (state === 'active') void queryClient.invalidateQueries({ queryKey: " + key + ' });');
    expect(hint).toContain('Linking.openURL(getTwinStatusWebUrl(agentAccountId) ?? getTwinWebUrl(agentAccountId))');
    // O-16: what the phone can widen itself opens the phone's 公开状态 (TwinMandateSection lives there).
    expect(hint).toContain("words.onPhone\n          ? navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinStatus', params: { tab: 'status' }, initial: false } })");
    expect(hint).toContain("if (!canRead || read.data?.kind !== 'ready') return null;");
  });
});

describe('C-121 F1 item 3 (T-15): 分身先聊 needs 对别的 Agent and A2A in each side’s 代表范围', () => {
  it('asks for what the backend asks for both sides of a round (twinPrechatMandateRequestV0, answer kind)', () => {
    const shared = read('shared/types/twin-prechat.ts');
    const start = shared.indexOf('export function twinPrechatMandateRequestV0');
    const body = shared.slice(start, shared.indexOf('\n}\n', start));
    const check = TWIN_REPRESENTATION_CHECKS.prechat;
    for (const key of ['mode', 'audience', 'channel', 'dataClass'] as const) expect(body).toContain(`${key}: '${check[key]}'`);
    expect(body).toContain("action: input.kind === 'slots' ? 'appointment' : 'answer'");
    expect(check.action).toBe('answer');
    expect(check.topic).toBeUndefined();
  });

  it('as on staging C (no mandate) and D (answer only, no Agent / A2A): names what to set up on the web, or add on the phone', () => {
    const none = twinRepresentationGap(null, 'prechat', NOW);
    expect(none.kind).toBe('none');
    const oneTap = twinRepresentationGap(mandate(), 'prechat', NOW);
    expect(oneTap).toEqual({ kind: 'missing', missing: [{ field: 'audiences', value: 'agent' }, { field: 'channels', value: 'a2a' }] });
    const words = twinRepresentationGapWords('prechat', oneTap as Exclude<typeof oneTap, { kind: 'ok' }>);
    expect(words.title.zh).toBe('分身现在还不能和同行的分身先聊');
    expect(words.detail.zh).toContain('对谁「别的 Agent」、在哪里「Agent 之间（A2A）」');
    expect(words.detail.zh).toContain('同行那边也要开');
    // O-16 (1.5.4): both boxes can be added on the phone.
    expect(words.detail.zh).toContain('「分身 → 公开状态 → 代表范围」的「放宽」');
    expect(words.action.zh).toBe('去放宽代表范围');
    expect(words.onPhone).toBe(true);
  });

  it('is fine once both boxes are ticked, and a topic list does not count against it (the topic is the referral’s)', () => {
    expect(twinRepresentationGap(mandate(AGENTS_A2A), 'prechat', NOW)).toEqual({ kind: 'ok' });
    expect(twinRepresentationGap(mandate({ ...AGENTS_A2A, topics: ['photo_video'] }), 'prechat', NOW)).toEqual({ kind: 'ok' });
    // ask and huddle still judge topics.
    expect(twinRepresentationGap(mandate({ ...AGENTS_A2A, topics: ['photo_video'] }), 'ask', NOW)).toEqual({ kind: 'missing', missing: [{ field: 'topics' }] });
  });

  it('C-121 review L5: with a topic list and nothing else missing, a neutral note says the topic is the referral’s kind of need', () => {
    const note = twinPrechatTopicNote(mandate({ ...AGENTS_A2A, topics: ['photo_video'] }), NOW);
    expect(note?.title.zh).toBe('分身先聊只谈你开放的话题');
    expect(note?.detail.zh).toContain('话题是那条转介的需求类别');
    expect(note?.detail.zh).toContain('网页「公开状态 → 代表范围」');
    expect(note?.detail.zh.replace(/[「」]/g, '')).not.toMatch(/[A-Za-z]/);
    // No note: every topic open, no mandate, or a gap that the gap hint already names.
    expect(twinPrechatTopicNote(mandate(AGENTS_A2A), NOW)).toBeNull();
    expect(twinPrechatTopicNote(null, NOW)).toBeNull();
    expect(twinPrechatTopicNote(mandate({ topics: ['photo_video'] }), NOW)).toBeNull();
    const hint = read('src/screens/four-zone/TwinRepresentationHint.tsx');
    expect(hint).toContain("use === 'prechat' ? twinPrechatTopicNote(read.data.mandate) : null");
  });

  it('sits right under the two 分身先聊 switches, only while one is on, and never widens on the phone', () => {
    const screen = read('src/screens/four-zone/TwinPrechatSettingsScreen.tsx');
    const responder = screen.indexOf('testID="twin-prechat-responder-opt-in"');
    const hint = screen.indexOf('<TwinRepresentationHint use="prechat" on={form.initiatorOptIn || form.responderOptIn} />');
    expect(responder).toBeGreaterThan(-1);
    expect(hint).toBeGreaterThan(responder);
    expect(screen.indexOf('testID="twin-prechat-daily-cap"')).toBeGreaterThan(hint);
    expect(screen).not.toMatch(/services\/twinMandate|mandate\/preview/);
  });
});
