/**
 * 人人都有分身 v1 on the phone: what the three pages (补充 / 复核 / 公开) decide and say (twinEveryonePages.ts), and the
 * rules the screens must keep, read from their source: one shared query, both languages, and for publishing the
 * order "see it as a visitor, then confirm with this phone's key" with no other way round it.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { DIGITAL_TWIN_NO_ANSWER_REASONS_V1, type DigitalTwinNoAnswerReasonV1 } from '../../../shared/types/digital-twin';
import {
  DIGITAL_TWIN_EVERYONE_G1_CODES_V1,
  DIGITAL_TWIN_EVERYONE_LIMITS_V1,
  digitalTwinEveryoneVisitorUsageV1,
  type DigitalTwinEveryoneHomeV1,
  type DigitalTwinEveryoneTwinViewV1,
} from '../../../shared/types/digital-twin-everyone';
import {
  DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1,
  DIGITAL_TWIN_EVERYONE_ASK_OUTCOMES_V1,
  DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1,
  digitalTwinEveryoneAskOutcomeV1,
  digitalTwinEveryoneNoteReadyV1,
  digitalTwinEveryoneTeachPrefillV1,
} from '../../../shared/types/digital-twin-everyone-ask';
import {
  TWIN_EVERYONE_ASK_CAPTION,
  TWIN_EVERYONE_ASK_OUTCOME_COPY,
  TWIN_EVERYONE_QUERY_KEY,
  TWIN_EVERYONE_ROOM_UNDER_FIELD,
  TWIN_EVERYONE_ROUTES,
  twinEveryoneAddBoundary,
  twinEveryoneAskOutcome,
  twinEveryoneAskedOn,
  twinEveryoneBlockedAction,
  twinEveryoneBlockedCopy,
  twinEveryoneDraftKey,
  twinEveryoneGaveCopy,
  twinEveryoneHomeRead,
  twinEveryoneNoteReady,
  twinEveryoneOwnerName,
  twinEveryoneProWebUrl,
  twinEveryonePublicCounts,
  twinEveryonePublishStep,
  twinEveryoneReviewToAnswer,
  twinEveryoneShareLink,
  twinEveryoneTeachPrefill,
  twinEveryoneTitle,
} from '../twinEveryonePages';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const SCREENS = 'src/screens/four-zone';
const parts = read(`${SCREENS}/TwinEveryoneParts.tsx`);
const editScreen = read(`${SCREENS}/TwinEveryoneEditScreen.tsx`);
const reviewScreen = read(`${SCREENS}/TwinEveryoneReviewScreen.tsx`);
const publishScreen = read(`${SCREENS}/TwinEveryonePublishScreen.tsx`);

const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const WEB = 'https://agentrix.example';

type Twin = DigitalTwinEveryoneTwinViewV1;

function card(over: Partial<Twin['publicCard']> = {}): Twin['publicCard'] {
  return { state: 'private', displayName: null, shareRoute: null, visitorAnswersLast24h: 0, visitorDailyCap: 30, canPublish: true, ...over };
}

function twin(over: Partial<Twin> = {}): Twin {
  return {
    agentAccountId: AGENT,
    profileState: 'active' as Twin['profileState'],
    stopped: false,
    displayName: '小林',
    intro: '我在上海做独立咖啡烘焙。',
    knowledge: { points: 6, level: 1, hasIntro: true, answeredQuestions: 2, notes: 1, linkedImports: 0 } as Twin['knowledge'],
    nextQuestion: null,
    answers: [],
    notes: [],
    boundaries: [],
    pendingQuestions: [],
    publicCard: card(),
    proSettingsRoute: '/console/twin/pro',
    ...over,
  };
}

describe('one cached home for the twin home and the three pages', () => {
  it('uses the query key the twin home reads, and the route names agreed on the board', () => {
    expect(TWIN_EVERYONE_QUERY_KEY).toEqual(['four-zone', 'twin-everyone']);
    expect(read(`${SCREENS}/TwinHomeScreen.tsx`)).toContain("queryKey: ['four-zone', 'twin-everyone']");
    expect(TWIN_EVERYONE_ROUTES).toEqual({ edit: 'TwinEveryoneEdit', review: 'TwinEveryoneReview', publish: 'TwinEveryonePublish' });
  });

  it('puts a home returned by a write into the shape that query holds', () => {
    const ready = { schemaVersion: 1, status: 'ready', twin: twin() } as unknown as DigitalTwinEveryoneHomeV1;
    expect(twinEveryoneHomeRead(ready)).toEqual({ kind: 'ready', home: ready });
    const noTwin = { schemaVersion: 1, status: 'no_twin', agentAccountId: null } as unknown as DigitalTwinEveryoneHomeV1;
    expect(twinEveryoneHomeRead(noTwin)).toEqual({ kind: 'ready', home: noTwin });
    const off = { schemaVersion: 1, status: 'unavailable', reasonCode: 'flag_off' } as unknown as DigitalTwinEveryoneHomeV1;
    expect(twinEveryoneHomeRead(off)).toEqual({ kind: 'absent' });
  });

  it('reads with the same options as the twin home and leaves room for the floating mic', () => {
    expect(parts).toContain('queryKey: TWIN_EVERYONE_QUERY_KEY, queryFn: () => fetchTwinEveryoneHome(), enabled: signedIn, retry: 0, staleTime: 30_000');
    expect(parts).toContain('queryClient.setQueryData(TWIN_EVERYONE_QUERY_KEY, twinEveryoneHomeRead(result.home))');
    expect(parts).toContain('paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET');
  });

  it('sends one write at a time and reads the home again when the page is behind the server', () => {
    expect(parts).toMatch(/if \(running\.current\) return null;\s*running\.current = true;/);
    expect(parts).toMatch(/problem\.reasonCode === 'version_conflict' \|\| problem\.reasonCode === 'idempotency_conflict'/);
    expect(parts).toContain('void queryClient.invalidateQueries({ queryKey: TWIN_EVERYONE_QUERY_KEY })');
  });

  it('reads the home again when a page comes into view or the app comes back to the front, never across a write', () => {
    // What visitors ask arrives without this phone doing anything (emulator, 11-22: 待复核 stayed at 0 until a restart).
    expect(parts).toMatch(/useFocusEffect\(\s*useCallback\(\(\) => \{\s*readAgain\(\);/);
    expect(parts).toMatch(/AppState\.addEventListener\('change', \(state\) => \{\s*if \(state === 'active'\) readAgain\(\);/);
    expect(parts).toContain('return () => front.remove();');
    // A read already on its way is not started twice; nothing is read while a write is out.
    expect(parts).toMatch(/if \(!signedIn \|\| running\.current\) return;\s*void queryClient\.invalidateQueries\(\{ queryKey: TWIN_EVERYONE_QUERY_KEY \}, \{ cancelRefetch: false \}\);/);
    // A read that left before a write cannot land on top of what the write returned.
    expect(parts).toMatch(/await queryClient\.cancelQueries\(\{ queryKey: TWIN_EVERYONE_QUERY_KEY \}\);\s*queryClient\.setQueryData\(TWIN_EVERYONE_QUERY_KEY, twinEveryoneHomeRead\(result\.home\)\);/);
  });
});

describe('补充: what the page says and when a save is worth sending', () => {
  it('titles the page with the name, spaced the house way', () => {
    expect(twinEveryoneTitle('小林')).toEqual({ zh: '小林的分身', en: '小林’s twin' });
    expect(twinEveryoneTitle(' Lin ')).toEqual({ zh: 'Lin 的分身', en: 'Lin’s twin' });
    expect(twinEveryoneTitle(null)).toEqual({ zh: '我的分身', en: 'My twin' });
    expect(twinEveryoneTitle('   ')).toEqual({ zh: '我的分身', en: 'My twin' });
  });

  it('does not take the stock Agent name for the owner’s name', () => {
    // The server falls back to the Agent's name, and an Agent made by one tap is called "My Agent".
    expect(twinEveryoneOwnerName('My Agent')).toBe('');
    expect(twinEveryoneOwnerName(' my  agent ')).toBe('');
    expect(twinEveryoneOwnerName('My Agent Lin')).toBe('My Agent Lin');
    // W-18: what pages call it, the same rule as the Web (shared/types/digital-twin-everyone.ts).
    expect(twinEveryoneOwnerName('我的 Agent')).toBe('');
    expect(twinEveryoneOwnerName('我的agent')).toBe('');
    expect(twinEveryoneOwnerName('我的 Agent 小林')).toBe('我的 Agent 小林');
    expect(twinEveryoneOwnerName(' 小林 ')).toBe('小林');
    expect(twinEveryoneOwnerName(null)).toBe('');
    expect(twinEveryoneTitle('My Agent')).toEqual({ zh: '我的分身', en: 'My twin' });
  });

  it('tells apart what it was never told, what it never answers and what it cannot answer just now', () => {
    expect(twinEveryoneAskOutcome({ marker: 'confirmed' })).toBe('confirmed');
    expect(twinEveryoneAskOutcome({ marker: 'inferred', decision: null })).toBe('inferred');
    const none = (noAnswerReason?: DigitalTwinNoAnswerReasonV1) => twinEveryoneAskOutcome({ marker: 'no_answer', decision: { noAnswerReason } });
    expect(twinEveryoneAskOutcome({ marker: 'no_answer' })).toBe('unknown');
    expect(none()).toBe('unknown');
    const groups: Record<'unknown' | 'unavailable' | 'off_limits', DigitalTwinNoAnswerReasonV1[]> = {
      unknown: ['insufficient_source', 'source_conflict'],
      unavailable: ['stale_projection', 'self_model_unavailable', 'model_outage', 'provider_unavailable'],
      off_limits: [
        'hard_boundary',
        'facet_denied',
        'consent_unknown',
        'mandate_unknown',
        'rights_unknown',
        'third_party_speech',
        'seed_policy_denied',
        'professional_advice_restricted',
        'price_or_contract_commitment',
        'privacy_or_third_party',
        'requires_human',
      ],
    };
    for (const [outcome, reasons] of Object.entries(groups)) {
      for (const reason of reasons) expect(none(reason)).toBe(outcome);
    }
    // Every reason the server can give has its place.
    expect([...groups.unknown, ...groups.unavailable, ...groups.off_limits].sort()).toEqual([...DIGITAL_TWIN_NO_ANSWER_REASONS_V1].sort());
    expect(TWIN_EVERYONE_ASK_OUTCOME_COPY.unknown).toEqual({ zh: '它不知道，会转给你', en: 'It doesn’t know; it hands this to you' });
    expect(TWIN_EVERYONE_ASK_OUTCOME_COPY.off_limits.zh).toBe('这类话题它不代答，会转给你');
    expect(TWIN_EVERYONE_ASK_OUTCOME_COPY.unavailable.zh).toBe('它现在答不了，过一会儿再问');
    // Telling it more only helps with what it was never told.
    expect(editScreen).toContain('const outcome = asked ? twinEveryoneAskOutcome(asked.answer.output) : null;');
    expect(editScreen).toContain('testID={`twin-everyone-ask-marker-${outcome}`}');
    expect(editScreen).toMatch(/\{outcome === 'unknown' \? \(\s*<TwinEveryoneButton [^\n]*testID="twin-everyone-ask-teach" \/>\s*\) : null\}/);
    expect(editScreen.match(/twin-everyone-ask-teach/g)).toHaveLength(1);
  });

  it('the Web home and the phone say the same about a private answer: one shared classification, one set of words', () => {
    expect(twinEveryoneAskOutcome).toBe(digitalTwinEveryoneAskOutcomeV1);
    expect(TWIN_EVERYONE_ASK_OUTCOME_COPY).toBe(DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1);
    expect(twinEveryoneTeachPrefill).toBe(digitalTwinEveryoneTeachPrefillV1);
    expect(twinEveryoneNoteReady).toBe(digitalTwinEveryoneNoteReadyV1);
    expect(Object.keys(DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1).sort()).toEqual([...DIGITAL_TWIN_EVERYONE_ASK_OUTCOMES_V1].sort());
    for (const copy of Object.values(DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1)) {
      expect(copy.zh.length).toBeGreaterThan(0);
      expect(copy.en.length).toBeGreaterThan(0);
    }
    const webHome = read('frontend/components/digital-twin/TwinEveryoneHome.tsx');
    expect(webHome).toContain('const askOutcome = asked ? digitalTwinEveryoneAskOutcomeV1(asked.answer) : null;');
    expect(webHome).toContain('{t(DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1[askOutcome])}');
    // The Web home used to offer "teach it" for every unanswered question, whatever the reason.
    expect(webHome).toMatch(/\{askOutcome === 'unknown' \? \(\s*<button [^\n]*data-testid="twin-everyone-ask-teach">/);
    expect(webHome.match(/twin-everyone-ask-teach/g)).toHaveLength(1);
    expect(webHome).not.toContain('MARKER_COPY');
    expect(webHome).not.toContain("marker === 'no_answer'");
    expect(webHome).toContain('disabled={!digitalTwinEveryoneNoteReadyV1(note, notePrefill) || busy !== null}');
  });

  it('under 私下问它一句 both say the owner hears private-only items too, which a visitor never does', () => {
    expect(TWIN_EVERYONE_ASK_CAPTION).toBe(DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1);
    expect(DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1.zh).toBe('它会用你给它的全部内容回答，连「只私下用」的也用；别人问时，它只用标为「名片上也能用」的。只有你能看到。');
    expect(DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1.en.length).toBeGreaterThan(0);
    const webHome = read('frontend/components/digital-twin/TwinEveryoneHome.tsx');
    expect(webHome).toContain('{t(DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1)}');
    expect(editScreen).toContain('{t(TWIN_EVERYONE_ASK_CAPTION)}');
    // The private ask answers from private-only items, so it never was "what others would hear".
    for (const source of [webHome, editScreen]) {
      expect(source).not.toContain('看看别人问它时会听到什么');
      expect(source).not.toContain('See what others would hear');
    }
  });

  it('finding 14: under a published card both count every visitor question, the unanswered ones too, as the daily cap does', () => {
    expect(digitalTwinEveryoneVisitorUsageV1(4, 30).zh).toBe(
      `过去 24 小时访客问了 4/30 个问题，答不上来的也算；同一个网络最多问 ${DIGITAL_TWIN_EVERYONE_LIMITS_V1.visitorPerNetworkDaily} 个。满了以后，访客会被请去给你留言。`,
    );
    expect(digitalTwinEveryoneVisitorUsageV1(4, 30).en).toContain('unanswered ones included');
    const webHome = read('frontend/components/digital-twin/TwinEveryoneHome.tsx');
    expect(webHome).toContain('{t(digitalTwinEveryoneVisitorUsageV1(card.visitorAnswersLast24h, card.visitorDailyCap))}');
    expect(publishScreen).toContain('{t(digitalTwinEveryoneVisitorUsageV1(card.visitorAnswersLast24h, card.visitorDailyCap))}');
    for (const source of [webHome, publishScreen]) expect(source).not.toContain('替你回答了 ${card.visitorAnswersLast24h}');
  });

  it('lists what the owner gave, as on the Web', () => {
    const some = { points: 6, level: 1, hasIntro: true, answeredQuestions: 3, notes: 2, linkedImports: 0 } as Twin['knowledge'];
    expect(twinEveryoneGaveCopy(some).zh).toBe('你给了它：一句介绍 · 3 道题 · 2 件事。给得越多，它越懂你；这不是考试分数。');
    expect(twinEveryoneGaveCopy(some).en).toBe('You gave it: an intro · 3 answers · 2 notes. The more you give, the better it knows you; this is not a test score.');
    const imports = { points: 2, level: 0, hasIntro: false, answeredQuestions: 0, notes: 0, linkedImports: 1 } as Twin['knowledge'];
    expect(twinEveryoneGaveCopy(imports).zh).toBe('你给了它：0 道题 · 0 件事 · 1 份资料。给得越多，它越懂你；这不是考试分数。');
    expect(twinEveryoneGaveCopy(imports).en).toContain('0 answers · 0 notes · 1 imports.');
  });

  it('starts a note from the question the twin could not answer, quoting only its start', () => {
    expect(twinEveryoneTeachPrefill('  你周末\n一般做什么？ ', 'zh')).toBe('关于「你周末 一般做什么？」：');
    expect(twinEveryoneTeachPrefill('What do you do at weekends?', 'en')).toBe('About "What do you do at weekends?": ');
    const long = twinEveryoneTeachPrefill('问'.repeat(200), 'zh');
    expect(long).toBe(`关于「${'问'.repeat(120)}…」：`);
    // Cut by character, never through the middle of one.
    const emoji = twinEveryoneTeachPrefill('😀'.repeat(130), 'en');
    expect(emoji).toBe(`About "${'😀'.repeat(120)}…": `);
  });

  it('does not save a note that is empty or only the prefilled start', () => {
    const prefill = twinEveryoneTeachPrefill('你周末一般做什么？', 'zh');
    expect(twinEveryoneNoteReady('', '')).toBe(false);
    expect(twinEveryoneNoteReady('   \n ', '')).toBe(false);
    expect(twinEveryoneNoteReady(prefill, prefill)).toBe(false);
    expect(twinEveryoneNoteReady(`${prefill} `, prefill)).toBe(false);
    expect(twinEveryoneNoteReady(`${prefill}周末在工作室烘豆子。`, prefill)).toBe(true);
    expect(twinEveryoneNoteReady('工作日晚上七点以后不回消息。')).toBe(true);
  });

  it('adds a never-answer topic the way the Web does: one line, at most 60 characters, no repeats, at most 20', () => {
    expect(twinEveryoneAddBoundary([], '  家里\n的事 ')).toEqual(['家里 的事']);
    expect(twinEveryoneAddBoundary(['家里的事'], '前东家')).toEqual(['家里的事', '前东家']);
    expect(twinEveryoneAddBoundary(['家里的事'], '   ')).toBeNull();
    expect(twinEveryoneAddBoundary(['家里的事'], ' 家里的事 ')).toBeNull();
    expect(twinEveryoneAddBoundary([], '话'.repeat(80))).toEqual(['话'.repeat(60)]);
    const full = Array.from({ length: 20 }, (_, index) => `话题${index}`);
    expect(twinEveryoneAddBoundary(full, '再加一个')).toBeNull();
    const before = ['家里的事'];
    twinEveryoneAddBoundary(before, '前东家');
    expect(before).toEqual(['家里的事']);
  });

  it('keeps one Idempotency-Key for the same words and takes a new one when they change', () => {
    let made = 0;
    const make = () => `key-${(made += 1)}`;
    const first = twinEveryoneDraftKey(null, '周末烘豆子', make);
    expect(first).toEqual({ text: '周末烘豆子', key: 'key-1' });
    // A retry after a failed save: same words, same key, so the server cannot add it twice.
    expect(twinEveryoneDraftKey(first, '周末烘豆子', make)).toBe(first);
    expect(made).toBe(1);
    expect(twinEveryoneDraftKey(first, '周末烘豆子。', make)).toEqual({ text: '周末烘豆子。', key: 'key-2' });
    expect(twinEveryoneDraftKey(undefined, 'x').key).toMatch(/\S{8,}/);
  });

  it('has every part of the Web home, and an answered question can be changed in place', () => {
    for (const id of [
      'twin-everyone-intro-save',
      'twin-everyone-question-save',
      'twin-everyone-question-skip',
      'twin-everyone-answers-toggle',
      'twin-everyone-ask-send',
      'twin-everyone-ask-teach',
      'twin-everyone-note-save',
      'twin-everyone-boundary-add',
      'twin-everyone-edit-to-review',
      'twin-everyone-edit-to-publish',
    ]) {
      expect(editScreen).toContain(`testID="${id}"`);
    }
    expect(editScreen).toContain('testID={`twin-everyone-answer-edit-${answer.questionId}`}');
    expect(editScreen).toContain('testID={`twin-everyone-answer-remove-${answer.questionId}`}');
    for (const write of [
      'setTwinEveryoneIntro(',
      'answerTwinEveryoneQuestion(',
      'skipTwinEveryoneQuestion(',
      'removeTwinEveryoneAnswer(',
      'addTwinEveryoneNote(',
      'removeTwinEveryoneNote(',
      'setTwinEveryoneBoundaries(',
      'askTwinEveryone(',
    ]) {
      expect(editScreen).toContain(write);
    }
    // Deleting asks first; a note is only saved once the owner wrote something of their own.
    expect(editScreen.match(/Alert\.alert\(/g)).toHaveLength(3);
    expect(editScreen).toContain('!twinEveryoneNoteReady(note, prefill)');
    // The page never patches its own copy of the home: the shared hook stores what the server returned.
    expect(editScreen).not.toContain('setQueryData');
  });

  it('saves a never-answer topic the moment it is added, and asks before taking one away', () => {
    // No list waiting for its own save button: a topic that only looked added would go on being answered.
    expect(editScreen).not.toContain('twin-everyone-boundaries-save');
    expect(editScreen).toContain('const topics = twin.boundaries;');
    expect(editScreen).toMatch(/const add = async \(\) => \{\s*if \(!withDraft\) return;\s*const done = await page\.apply\('boundaries', \(\) => setTwinEveryoneBoundaries\(twin\.agentAccountId, withDraft\)/);
    expect(editScreen).toMatch(/const remove = \(topic: string\) =>\s*Alert\.alert\([\s\S]*?style: 'cancel'[\s\S]*?setTwinEveryoneBoundaries\(\s*twin\.agentAccountId,\s*topics\.filter\(\(entry\) => entry !== topic\),?\s*\)/);
    expect(editScreen.match(/setTwinEveryoneBoundaries\(/g)).toHaveLength(2);
  });
});

describe('typing: the page ends where the keyboard starts', () => {
  it('makes the room in the shared frame with the shared hook, and keeps the row that saves in view', () => {
    // The measuring and the two sums are in hooks/useKeyboardRoom and services/keyboardRoom (keyboardRoom.test.ts).
    expect(parts).toContain("import { useKeyboardRoom } from '../../hooks/useKeyboardRoom';");
    expect(parts).toContain('const keyboard = useKeyboardRoom(list, TWIN_EVERYONE_ROOM_UNDER_FIELD);');
    expect(TWIN_EVERYONE_ROOM_UNDER_FIELD).toBe(124);
    expect(parts).toContain('ref={keyboard.shell}');
    expect(parts).toContain('onLayout={keyboard.measure}');
    expect(parts).toContain('style={[styles.screen, keyboard.room > 0 ? { paddingBottom: keyboard.room } : null]}');
    expect(parts).toContain('onScroll={keyboard.onScroll}');
    // The stack's header height is in pixels on Android (react-native-screens 4.16), so nothing here is built on it.
    expect(parts).not.toMatch(/useHeaderHeight\(|<KeyboardAvoidingView/);
    // Buttons work with the keyboard open; a field focused while it is open is moved up too; iOS insets the list itself.
    expect(parts).toContain('keyboardShouldPersistTaps="handled"');
    expect(parts).toContain('onFocus={keyboard.onFieldFocus}');
    expect(parts).toContain('automaticallyAdjustKeyboardInsets');
  });
});

describe('复核: answering what visitors asked', () => {
  it('shows the day a visitor asked on this phone’s calendar', () => {
    expect(twinEveryoneAskedOn('2026-11-20T12:00:00.000Z')).toBe('2026-11-20');
    expect(twinEveryoneAskedOn('not a time')).toBe('');
    expect(twinEveryoneAskedOn('')).toBe('');
  });

  it('saves the answer as a note that carries the question’s reviewRef, and only real words', () => {
    expect(reviewScreen).toContain('addTwinEveryoneNote(twin.agentAccountId, { text: open.text, facet, reviewRef: open.reviewRef }, kept.key)');
    expect(reviewScreen).toContain('!twinEveryoneNoteReady(answering.text, answering.prefill)');
    expect(reviewScreen).toContain('twinEveryoneTeachPrefill(item.question, lang)');
    expect(reviewScreen).toContain('testID="twin-everyone-review-empty"');
    expect(reviewScreen).not.toContain('setQueryData');
  });
});

describe('公开: which step the page shows', () => {
  it('offers the form only when the card can be published here', () => {
    expect(twinEveryonePublishStep(twin(), true)).toBe('form');
    // A build without the phone key cannot confirm it is the owner: the Web does that step.
    expect(twinEveryonePublishStep(twin(), false)).toBe('web_build');
    const blocked = twin({ publicCard: card({ canPublish: false, blockedBy: 'twin_stop' }) });
    expect(twinEveryonePublishStep(blocked, true)).toBe('blocked');
    const regulated = twin({ regulated: { ceaIdentity: null, agencyReviewDigest: 'a'.repeat(64), agencyReviewedOn: null, frozen: false } });
    expect(twinEveryonePublishStep(regulated, true)).toBe('web_regulated');
    // What stands in the way is said before where to go.
    const regulatedBlocked = twin({ ...regulated, publicCard: card({ canPublish: false, blockedBy: DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing }) });
    expect(twinEveryonePublishStep(regulatedBlocked, false)).toBe('blocked');
  });

  it('shows a published card in every build, so its link and taking it back always work', () => {
    const published = twin({ publicCard: card({ state: 'published', displayName: '小林', shareRoute: `/share/agent/${AGENT}`, canPublish: false }) });
    expect(twinEveryonePublishStep(published, true)).toBe('published');
    expect(twinEveryonePublishStep(published, false)).toBe('published');
  });

  it('says why a card is blocked and where that is dealt with', () => {
    expect(twinEveryoneBlockedCopy('twin_stop').zh).toBe('分身停用时不能公开。');
    expect(twinEveryoneBlockedAction('twin_stop')).toBe('status');
    for (const code of [DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing, DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaCheckPending, DIGITAL_TWIN_EVERYONE_G1_CODES_V1.agencyReviewMissing]) {
      expect(twinEveryoneBlockedAction(code)).toBe('web');
      expect(twinEveryoneBlockedCopy(code).zh).not.toBe(twinEveryoneBlockedCopy(undefined).zh);
    }
    expect(twinEveryoneBlockedCopy(DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing).zh).toContain('网页');
    expect(twinEveryoneBlockedCopy('twin_everyone:revoked').zh).toContain('撤销');
    expect(twinEveryoneBlockedAction('twin_everyone:revoked')).toBeNull();
    expect(twinEveryoneBlockedCopy('something_new')).toEqual({ zh: '公开名片暂时没有开放。', en: 'Public cards are not open yet.' });
    expect(twinEveryoneBlockedAction(undefined)).toBeNull();
  });

  it('counts only what is marked usable on the card', () => {
    const counted = twinEveryonePublicCounts({
      answers: [{ facet: 'public' }, { facet: 'private' }, { facet: 'public' }] as Twin['answers'],
      notes: [{ facet: 'private' }, { facet: 'public' }] as Twin['notes'],
    });
    expect(counted).toEqual({ answers: 2, notes: 1 });
    expect(twinEveryonePublicCounts(twin())).toEqual({ answers: 0, notes: 0 });
  });
});

describe('公开: the link of a published card', () => {
  const published = twin({ publicCard: card({ state: 'published', displayName: '小林', shareRoute: `/share/agent/${AGENT}`, canPublish: false }) });

  it('has no link while the card is private', () => {
    expect(twinEveryoneShareLink(twin(), WEB)).toBeNull();
  });

  it('hands out the public page with where it was shared from, and nothing else', () => {
    const link = twinEveryoneShareLink(published, `${WEB}/`);
    expect(link?.page).toBe(`${WEB}/share/agent/${AGENT}`);
    const shared = new URL(link?.shared ?? '');
    expect(`${shared.origin}${shared.pathname}`).toBe(link?.page);
    expect(Array.from(shared.searchParams.entries()).sort()).toEqual([
      ['ch', 'mobile'],
      ['via', 'twin_card'],
    ]);
    const qr = new URL(link?.qr ?? '');
    expect(`${qr.origin}${qr.pathname}`).toBe(link?.page);
    expect(qr.searchParams.get('ch')).toBe('qr');
    expect(qr.searchParams.get('via')).toBe('twin_card');
  });

  it('E362 ② / B1: 分享 opens the twin home\'s share page for this card, which sends the words of the one builder in twinCard.ts', () => {
    expect(publishScreen).toContain("const openShare = () => navigation.navigate('TwinShare', { agentAccountId: twin.agentAccountId, shareRoute: card.shareRoute });");
    expect(publishScreen).toContain("<TwinEveryoneButton styles={styles} label={t({ zh: '分享', en: 'Share' })} onPress={openShare} testID=\"twin-everyone-card-share\" />");
    expect(publishScreen).not.toMatch(/Share\.share\(|twinCardShareMessage/);
    expect(read(`${SCREENS}/TwinShareScreen.tsx`)).toContain('Share.share({ message: twinCardShareMessage(lang, poster.shareLink, line) })');
    expect(read('src/services/twinEveryonePages.ts')).not.toMatch(/ShareMessage\(|的 AI 分身|AI twin/);
  });

  it('opens the professional settings on the Web', () => {
    expect(twinEveryoneProWebUrl(twin(), `${WEB}/`)).toBe(`${WEB}/console/twin/pro`);
  });
});

describe('公开: the order the screen must keep (D16, owner 10-07)', () => {
  it('O-16: the form is in every four-zone build; without the phone key it says the 10-minute rule and offers the web', () => {
    expect(publishScreen).toContain('export const TWIN_EVERYONE_PUBLISH_ON_PHONE = MOBILE_M0_ENABLED;');
    expect(publishScreen).toContain('const PHONE_KEY_BUILD = PHONE_DEVICE_KEY_ENABLED;');
    expect(publishScreen).toContain('twinEveryonePublishStep(twin, TWIN_EVERYONE_PUBLISH_ON_PHONE)');
    // Registering a phone key is offered only where the build can hold one; elsewhere the web is the way after 10 minutes.
    expect(publishScreen).toContain('{phoneKey === false && PHONE_KEY_BUILD ? (');
    expect(publishScreen).toContain('{phoneKey === false && !PHONE_KEY_BUILD ? (');
    expect(publishScreen).toContain('testID="twin-everyone-publish-recent-web"');
    // Still no e-mail code on this page (E310).
    expect(publishScreen).not.toMatch(/mobileStepUpClient|StepUpSheet/);
    expect(read(`${SCREENS}/TwinStatusScreen.tsx`)).toContain('export const TWIN_REPUBLISH_ON_PHONE = MOBILE_M0_ENABLED && PHONE_DEVICE_KEY_ENABLED;');
  });

  it('publishes only what was previewed: one call, made from the preview, behind the preview card', () => {
    expect(publishScreen.match(/\bpublishTwinEveryone\(/g)).toHaveLength(1);
    expect(publishScreen).toContain('publishTwinEveryone(twin.agentAccountId, preview, { stepUp: await deviceKeyStepUpDeps(prompt) })');
    expect(publishScreen).toMatch(/const confirm = async \(\) => \{\s*if \(!preview\) return;/);
    const previewBranch = publishScreen.indexOf('{preview ? (');
    const confirmButton = publishScreen.indexOf('testID="twin-everyone-publish-confirm"');
    const lookButton = publishScreen.indexOf('testID="twin-everyone-publish-look"');
    expect(previewBranch).toBeGreaterThan(0);
    expect(confirmButton).toBeGreaterThan(previewBranch);
    expect(lookButton).toBeGreaterThan(confirmButton);
    // The only handler on the confirm button is `confirm`, and nothing else on the page calls it.
    expect(publishScreen.match(/confirm\(\)/g)).toHaveLength(1);
  });

  it('asks for the name and the statement before the preview, and a change afterwards needs a new look', () => {
    expect(publishScreen).toContain('disabled={busy !== null || !name.trim() || !attested}');
    expect(publishScreen).toContain('previewTwinEveryonePublish(twin.agentAccountId, { displayName: name, adultAttested: attested })');
    expect(publishScreen).toMatch(/onChangeText=\{\(value\) => \{\s*setName\(value\);\s*forget\(\);/);
    expect(publishScreen).toMatch(/onChange=\{\(value\) => \{\s*setAttested\(value\);\s*forget\(\);/);
    expect(publishScreen).toContain('DIGITAL_TWIN_EVERYONE_UNVERIFIED_LABEL_V1');
    expect(publishScreen).toContain('DIGITAL_TWIN_EVERYONE_ATTESTATION_V1');
  });

  it('starts the name on the card from the owner’s own name, never from the stock Agent name', () => {
    expect(publishScreen.match(/card\.displayName \?\? twinEveryoneOwnerName\(twin\.displayName\)/g)).toHaveLength(2);
    expect(publishScreen).not.toContain("twin.displayName ?? ''");
    // An empty box says what goes in it; the preview stays shut until there is a name (the test above).
    expect(publishScreen).toMatch(/placeholder=\{t\(\{ zh: '[^']+', en: '[^']+' \}\)\}\s*placeholderTextColor=\{placeholderColor\}\s*accessibilityLabel=\{nameLabel\}/);
  });

  it('confirms with this phone’s key only: no e-mail code sheet, and nothing signs the owner out', () => {
    expect(publishScreen).not.toMatch(/StepUpSheet/);
    expect(publishScreen).not.toMatch(/logout|signOut|clearAuth/i);
    expect(publishScreen).toContain("navigation.navigate('My', { screen: 'MyDevices', initial: false, params: { tab: 'devices' } })");
    expect(publishScreen).toContain('twinEveryoneIdentityCopy(published.problem)');
  });

  it('takes the card back only after the owner confirms, and shows the change on the other twin screens', () => {
    expect(publishScreen).toMatch(/const withdraw = \(\) =>\s*Alert\.alert\([\s\S]*?unpublishTwinEveryone\(twin\.agentAccountId\)/);
    expect(publishScreen.match(/unpublishTwinEveryone\(/g)).toHaveLength(1);
    expect(publishScreen).toContain("for (const key of ['twin-status', 'twin-public-card', 'twin-overview'])");
    expect(publishScreen.match(/refreshTwinViews\(page\)/g)).toHaveLength(2);
  });
});

describe('all three pages', () => {
  const files: Array<[string, string]> = [
    ['TwinEveryoneParts.tsx', parts],
    ['TwinEveryoneEditScreen.tsx', editScreen],
    ['TwinEveryoneReviewScreen.tsx', reviewScreen],
    ['TwinEveryonePublishScreen.tsx', publishScreen],
  ];

  it.each(files)('%s says everything in both languages', (_name, source) => {
    const zh = source.match(/\bzh: /g) ?? [];
    const en = source.match(/\ben: /g) ?? [];
    expect(zh.length).toBeGreaterThan(0);
    expect(en.length).toBe(zh.length);
  });

  it.each(files)('%s adds no navigation of its own and does not touch sign-in', (_name, source) => {
    // Routes are registered by the navigation owner; guests are stopped before these pages (navigation/accountOnly).
    expect(source).not.toMatch(/from '\.\.\/\.\.\/navigation\//);
    expect(source).not.toMatch(/LoginScreen|services\/auth'/);
  });

  it('exports the three screens under the names handed over on the board', () => {
    expect(editScreen).toContain('export function TwinEveryoneEditScreen()');
    expect(reviewScreen).toContain('export function TwinEveryoneReviewScreen()');
    expect(publishScreen).toContain('export function TwinEveryonePublishScreen()');
  });
});

describe('公开: what the usage line promises (C-23 M-10 ③)', () => {
  it('says how many questions one network may ask, from the shared limit, in both lines and both languages', () => {
    const perNetwork = '${DIGITAL_TWIN_EVERYONE_LIMITS_V1.visitorPerNetworkDaily}';
    const limit = DIGITAL_TWIN_EVERYONE_LIMITS_V1.visitorPerNetworkDaily;
    expect(digitalTwinEveryoneVisitorUsageV1(12, 30).zh).toContain(`同一个网络最多问 ${limit} 个。满了以后，访客会被请去给你留言。`);
    expect(digitalTwinEveryoneVisitorUsageV1(12, 30).en).toContain(`at most ${limit} from one network. After that, visitors are asked to leave you a message.`);
    expect(publishScreen).toContain('{t(digitalTwinEveryoneVisitorUsageV1(card.visitorAnswersLast24h, card.visitorDailyCap))}');
    expect(publishScreen).toContain(`次，同一个网络最多问 ${perNetwork} 次；满了以后，访客会被请去给你留言。`);
    expect(publishScreen).toContain(`${perNetwork} from any one network; after that, visitors are asked to leave you a message.`);
    expect(publishScreen).not.toContain('个访客问题；满了以后');
  });
});

describe('复核 opened from 需要你 (W-20)', () => {
  const questions = [
    { reviewRef: 'r-1', question: 'Do you have pets?' },
    { reviewRef: 'r-2', question: 'What do you do on weekends?' },
  ];

  it('finds the question that was tapped, and nothing once it has left the list', () => {
    expect(twinEveryoneReviewToAnswer(questions, 'r-2')).toBe(questions[1]);
    expect(twinEveryoneReviewToAnswer(questions, 'r-3')).toBeNull();
    for (const value of [undefined, null, '', 2]) expect(twinEveryoneReviewToAnswer(questions, value)).toBeNull();
  });

  it('opens that question ready to answer once, then clears the request', () => {
    const screen = read(`${SCREENS}/TwinEveryoneReviewScreen.tsx`);
    expect(screen).toContain('const answer: unknown = useRoute<any>().params?.answer;');
    const effect = screen.slice(screen.indexOf('  useEffect(() => {'), screen.indexOf('  }, [answer]);'));
    expect(effect).toContain('const item = twinEveryoneReviewToAnswer(twin.pendingQuestions, answer);');
    expect(effect).toContain('if (item) start(item);');
    expect(effect).toContain('navigation.setParams({ answer: undefined });');
  });
});
