/**
 * 补充 — the owner's side of 人人都有分身 on the phone (owner 11-21「手机做全」; A3 / M-12): what the Web home (`/console/twin`)
 * lets the owner give the twin, with the same requests and the same words. One sentence of intro, one question at a
 * time, "tell it one thing", the topics it never answers, and asking it privately to hear what others would hear.
 * Every save answers with the whole new home, which goes straight into the query the twin home reads.
 *
 * Unlike the Web, an answered question can be changed in place; it is the same request with the same question id.
 * Bringing in articles, services, prices and bookings stays in the professional settings on the Web.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Linking, Text, TextInput, TouchableOpacity, View, type ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { DIGITAL_TWIN_EVERYONE_LIMITS_V1, type DigitalTwinEveryoneTwinViewV1 } from '../../../shared/types/digital-twin-everyone';
import {
  TWIN_EVERYONE_LEVEL_COPY,
  TWIN_EVERYONE_PUBLISH_ACTION,
  addTwinEveryoneNote,
  answerTwinEveryoneQuestion,
  askTwinEveryone,
  removeTwinEveryoneAnswer,
  removeTwinEveryoneNote,
  setTwinEveryoneBoundaries,
  setTwinEveryoneIntro,
  skipTwinEveryoneQuestion,
  twinEveryoneKnowledgePercent,
  type TwinEveryoneAskAnswer,
  type TwinEveryoneAskResult,
  type TwinEveryoneQuestionId,
} from '../../services/twinEveryoneEdit';
import {
  TWIN_EVERYONE_ASK_CAPTION,
  TWIN_EVERYONE_ASK_OUTCOME_COPY,
  TWIN_EVERYONE_ROUTES,
  twinEveryoneAddBoundary,
  twinEveryoneAskOutcome,
  twinEveryoneDraftKey,
  twinEveryoneGaveCopy,
  twinEveryoneNoteReady,
  twinEveryoneProWebUrl,
  twinEveryoneTeachPrefill,
  twinEveryoneTitle,
} from '../../services/twinEveryonePages';
import {
  TwinEveryoneButton,
  TwinEveryoneCheck,
  TwinEveryoneFrame,
  TwinEveryoneNoticeLine,
  useTwinEveryonePage,
  type TwinEveryoneCopy,
  type TwinEveryoneLang,
  type TwinEveryonePage,
} from './TwinEveryoneParts';

const LIMITS = DIGITAL_TWIN_EVERYONE_LIMITS_V1;
const SAVED: TwinEveryoneCopy = { zh: '记下了，马上生效。', en: 'Saved; it works right away.' };
const REMOVED: TwinEveryoneCopy = { zh: '已删除，它不会再用这条。', en: 'Deleted; it will not use this any more.' };
const USABLE_ON_CARD: TwinEveryoneCopy = { zh: '名片上也能用', en: 'Usable on the card' };
const PRIVATE_ONLY: TwinEveryoneCopy = { zh: '只私下用', en: 'Private only' };
const MAY_ANSWER_OTHERS: TwinEveryoneCopy = { zh: '名片公开以后，也可以用这条回答别人', en: 'Once the card is public, it may use this to answer others' };

const answerLanguage = (lang: TwinEveryoneLang): 'zh-CN' | 'en' => (lang === 'zh' ? 'zh-CN' : 'en');

interface SectionProps {
  page: TwinEveryonePage;
  twin: DigitalTwinEveryoneTwinViewV1;
}

export function TwinEveryoneEditScreen() {
  const page = useTwinEveryonePage();
  const scrollRef = useRef<ScrollView | null>(null);
  return (
    <TwinEveryoneFrame page={page} title={twinEveryoneTitle(page.twin?.displayName)} testID="twin-everyone-edit" scrollRef={scrollRef}>
      {(twin) => <EditBody page={page} twin={twin} scrollRef={scrollRef} />}
    </TwinEveryoneFrame>
  );
}

function EditBody({ page, twin, scrollRef }: SectionProps & { scrollRef: React.RefObject<ScrollView | null> }) {
  const { t, lang, styles } = page;
  const navigation = useNavigation<any>();
  const [note, setNote] = useState('');
  const [prefill, setPrefill] = useState('');
  const noteInput = useRef<TextInput | null>(null);
  const noteTop = useRef(0);
  /** "教它这件事": the question it could not answer starts the note, and the note box comes into view. */
  const teach = (question: string) => {
    const start = twinEveryoneTeachPrefill(question, lang);
    setPrefill(start);
    setNote(start);
    scrollRef.current?.scrollTo({ y: Math.max(0, noteTop.current - 12), animated: true });
    noteInput.current?.focus();
  };
  const published = twin.publicCard.state === 'published';
  const pending = twin.pendingQuestions.length;
  const level = Math.max(0, Math.min(3, Math.round(twin.knowledge.level))) as 0 | 1 | 2 | 3;
  const percent = twinEveryoneKnowledgePercent(twin.knowledge.points);
  return (
    <>
      <View style={styles.card} testID="twin-everyone-edit-summary">
        <Text style={[styles.pill, published ? styles.pillOn : null]} testID="twin-everyone-edit-visibility">
          {published ? t({ zh: '名片已公开', en: 'Card is public' }) : t({ zh: '只有你能用', en: 'Only you can use it' })}
        </Text>
        <Text style={styles.muted}>
          {t({ zh: '它只说你亲口说过、或你确认过的；不知道就说不知道，并转给你。', en: 'It only says what you told it or confirmed; when it doesn’t know, it says so and hands it to you.' })}
        </Text>
        {twin.stopped ? (
          <>
            <Text style={styles.warning} testID="twin-everyone-edit-stopped">
              {t({ zh: '分身已停用，现在不会回答任何人。可以在网页的专业设置里恢复。', en: 'The twin is stopped and answers nobody right now. You can resume it in professional settings on the web.' })}
            </Text>
            <TwinEveryoneButton styles={styles} label={t({ zh: '看分身状态', en: 'Open twin status' })} onPress={() => navigation.navigate('TwinStatus', { tab: 'status' })} testID="twin-everyone-edit-status" />
          </>
        ) : null}
        <View style={styles.spread}>
          <Text style={styles.cardTitle}>{t({ zh: '它懂你多少', en: 'How well it knows you' })}</Text>
          <Text style={styles.level} testID="twin-everyone-edit-level">
            {t(TWIN_EVERYONE_LEVEL_COPY[level])}
          </Text>
        </View>
        <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
        <Text style={styles.muted}>{t(twinEveryoneGaveCopy(twin.knowledge))}</Text>
      </View>

      <IntroCard page={page} twin={twin} />
      <QuestionCard page={page} twin={twin} />
      <AskCard page={page} twin={twin} onTeach={teach} />

      {pending > 0 ? (
        <View style={styles.card} testID="twin-everyone-edit-pending">
          <Text style={styles.cardTitle}>{t({ zh: `别人问过、它答不上来的（${pending}）`, en: `Questions it could not answer (${pending})` })}</Text>
          <Text style={styles.muted}>{t({ zh: '补一句，下次再有人问，它就答得上。', en: 'Add a line and it can answer the next person who asks.' })}</Text>
          <TwinEveryoneButton
            styles={styles}
            kind="primary"
            label={t({ zh: '去补一句', en: 'Answer them' })}
            onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.review)}
            testID="twin-everyone-edit-to-review"
          />
        </View>
      ) : null}

      <View onLayout={(event) => (noteTop.current = event.nativeEvent.layout.y)}>
        <NotesCard
          page={page}
          twin={twin}
          note={note}
          prefill={prefill}
          inputRef={noteInput}
          onChange={setNote}
          onSaved={() => {
            setNote('');
            setPrefill('');
          }}
        />
      </View>
      <BoundariesCard page={page} twin={twin} />

      <View style={styles.card} testID="twin-everyone-edit-card">
        <Text style={styles.cardTitle}>{published ? t({ zh: '你的名片', en: 'Your card' }) : t(TWIN_EVERYONE_PUBLISH_ACTION)}</Text>
        <Text style={styles.muted}>
          {published
            ? t({ zh: '名片已公开。看链接、分享或收回，都在名片页。', en: 'The card is public. The link, sharing and taking it back are on the card page.' })
            : t({
                zh: '公开以后，别人打开链接就能看到你的名字和介绍，并问它问题。公开前你会先看到别人看到的样子。',
                en: 'Once public, anyone with the link sees your name and intro and can ask it questions. You see what they will see before it goes public.',
              })}
        </Text>
        <TwinEveryoneButton
          styles={styles}
          label={published ? t({ zh: '打开名片页', en: 'Open the card page' }) : t({ zh: '去公开', en: 'Go to publish' })}
          onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.publish)}
          testID="twin-everyone-edit-to-publish"
        />
      </View>

      <Text style={styles.muted}>
        {t({ zh: '要带入文章和资料、写服务和报价、开预约，去网页上的专业设置。', en: 'To bring in articles and material, list services and prices or open bookings, use professional settings on the web.' })}
      </Text>
      <TwinEveryoneButton
        styles={styles}
        label={t({ zh: '在网页上打开专业设置', en: 'Open professional settings on the web' })}
        onPress={() => void Linking.openURL(twinEveryoneProWebUrl(twin)).catch(() => undefined)}
        testID="twin-everyone-edit-pro-web"
      />
    </>
  );
}

function IntroCard({ page, twin }: SectionProps) {
  const { t, styles, busy, placeholderColor } = page;
  const [intro, setIntro] = useState(twin.intro);
  useEffect(() => setIntro(twin.intro), [twin.intro]);
  const changed = intro.trim() !== twin.intro.trim();
  const title = t({ zh: '用一句话介绍自己', en: 'Introduce yourself in one sentence' });
  const save = () => {
    Keyboard.dismiss();
    void page.apply('intro', () => setTwinEveryoneIntro(twin.agentAccountId, intro), { zh: '介绍已保存，马上生效。', en: 'Intro saved; it works right away.' });
  };
  return (
    <View style={styles.card} testID="twin-everyone-intro">
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.muted}>{t({ zh: '名片公开以后，别人第一眼看到的就是这句。', en: 'Once the card is public, this is the first thing people see.' })}</Text>
      <TextInput
        style={styles.input}
        value={intro}
        onChangeText={setIntro}
        multiline
        maxLength={LIMITS.introMaxChars}
        placeholder={t({ zh: '比如：我在上海做独立咖啡烘焙，周末开放工作室。', en: 'For example: I roast coffee in Shanghai and open my studio on weekends.' })}
        placeholderTextColor={placeholderColor}
        accessibilityLabel={title}
        textAlignVertical="top"
        testID="twin-everyone-intro-input"
      />
      <View style={styles.spread}>
        <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '保存', en: 'Save' })} disabled={busy !== null || !changed} onPress={save} testID="twin-everyone-intro-save" />
        <Text style={styles.label}>{`${intro.length}/${LIMITS.introMaxChars}`}</Text>
      </View>
      <TwinEveryoneNoticeLine page={page} section="intro" />
    </View>
  );
}

function QuestionCard({ page, twin }: SectionProps) {
  const { t, lang, styles, busy, placeholderColor } = page;
  const question = twin.nextQuestion;
  const questionId = question?.questionId ?? null;
  const defaultUsable = question?.defaultFacet === 'public';
  const [text, setText] = useState('');
  const [usable, setUsable] = useState(defaultUsable);
  const draft = useRef<{ text: string; key: string } | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  const [editing, setEditing] = useState<{ questionId: TwinEveryoneQuestionId; text: string; usable: boolean } | null>(null);
  const editDraft = useRef<{ text: string; key: string } | null>(null);
  // Only a different question clears the box; the same question read again keeps what was typed.
  useEffect(() => {
    setText('');
    setUsable(defaultUsable);
    draft.current = null;
  }, [questionId, defaultUsable]);
  // With every question answered the list is what there is to do here, so it starts open.
  const shown = open ?? !question;

  const save = async () => {
    if (!question) return;
    Keyboard.dismiss();
    const facet = usable ? 'public' : 'private';
    const kept = twinEveryoneDraftKey(draft.current, `${question.questionId}\n${facet}\n${text}`);
    draft.current = kept;
    const done = await page.apply(
      'question',
      () => answerTwinEveryoneQuestion(twin.agentAccountId, { questionId: question.questionId, text, facet, language: answerLanguage(lang) }, kept.key),
      SAVED,
    );
    if (done) {
      draft.current = null;
      setText('');
    }
  };
  const another = () => {
    if (!question) return;
    Keyboard.dismiss();
    void page.apply('question', () => skipTwinEveryoneQuestion(twin.agentAccountId, question.questionId));
  };
  const saveEdit = async () => {
    if (!editing) return;
    Keyboard.dismiss();
    const facet = editing.usable ? 'public' : 'private';
    const kept = twinEveryoneDraftKey(editDraft.current, `${editing.questionId}\n${facet}\n${editing.text}`);
    editDraft.current = kept;
    const done = await page.apply(
      'answers',
      () => answerTwinEveryoneQuestion(twin.agentAccountId, { questionId: editing.questionId, text: editing.text, facet, language: answerLanguage(lang) }, kept.key),
      SAVED,
    );
    if (done) {
      editDraft.current = null;
      setEditing(null);
    }
  };
  const remove = (id: TwinEveryoneQuestionId) =>
    Alert.alert(
      t({ zh: '删除这条回答？', en: 'Delete this answer?' }),
      t({ zh: '删除后它不会再用这条。这道题以后还会再问你。', en: 'It will stop using it. The question will come back later.' }),
      [
        { text: t({ zh: '先不删', en: 'Keep it' }), style: 'cancel' },
        {
          text: t({ zh: '删除', en: 'Delete' }),
          style: 'destructive',
          onPress: () => {
            if (editing?.questionId === id) setEditing(null);
            void page.apply('answers', () => removeTwinEveryoneAnswer(twin.agentAccountId, id), REMOVED);
          },
        },
      ],
    );

  return (
    <View style={styles.card} testID="twin-everyone-question">
      <Text style={styles.cardTitle}>{t({ zh: '答一道题', en: 'Answer one question' })}</Text>
      {question ? (
        <>
          <Text style={styles.body} testID="twin-everyone-question-prompt">
            {lang === 'zh' ? question.prompt['zh-CN'] : question.prompt.en}
          </Text>
          {question.splitLines ? <Text style={styles.muted}>{t({ zh: '一行写一条。', en: 'One entry per line.' })}</Text> : null}
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            multiline
            placeholder={t({ zh: '你的回答', en: 'Your answer' })}
            placeholderTextColor={placeholderColor}
            accessibilityLabel={t({ zh: '你的回答', en: 'Your answer' })}
            textAlignVertical="top"
            testID="twin-everyone-question-input"
          />
          <TwinEveryoneCheck styles={styles} checked={usable} onChange={setUsable} label={t(MAY_ANSWER_OTHERS)} testID="twin-everyone-question-usable" />
          <View style={styles.row}>
            <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '保存这条', en: 'Save this' })} disabled={busy !== null || !text.trim()} onPress={() => void save()} testID="twin-everyone-question-save" />
            <TwinEveryoneButton styles={styles} label={t({ zh: '换一道', en: 'Another one' })} disabled={busy !== null} onPress={another} testID="twin-everyone-question-skip" />
          </View>
        </>
      ) : (
        <Text style={styles.muted} testID="twin-everyone-question-done">
          {t({ zh: '题都答完了。想改哪条，在下面改。', en: 'All questions are answered. Change any of them below.' })}
        </Text>
      )}
      <TwinEveryoneNoticeLine page={page} section="question" />

      {twin.answers.length > 0 ? (
        <>
          <TouchableOpacity style={styles.link} onPress={() => setOpen(!shown)} accessibilityRole="button" accessibilityState={{ expanded: shown }} testID="twin-everyone-answers-toggle">
            <Text style={styles.linkText}>
              {t({ zh: `你答过的 ${twin.answers.length} 道题`, en: `${twin.answers.length} answered` })} {shown ? '▾' : '▸'}
            </Text>
          </TouchableOpacity>
          {shown
            ? twin.answers.map((answer) => {
                const edit = editing?.questionId === answer.questionId ? editing : null;
                return (
                  <View key={answer.questionId} style={styles.item} testID={`twin-everyone-answer-${answer.questionId}`}>
                    <Text style={styles.label}>{lang === 'zh' ? answer.prompt['zh-CN'] : answer.prompt.en}</Text>
                    {edit ? (
                      <>
                        <TextInput
                          style={styles.input}
                          value={edit.text}
                          onChangeText={(value) => setEditing({ ...edit, text: value })}
                          multiline
                          accessibilityLabel={t({ zh: '你的回答', en: 'Your answer' })}
                          textAlignVertical="top"
                          testID={`twin-everyone-answer-input-${answer.questionId}`}
                        />
                        <TwinEveryoneCheck styles={styles} checked={edit.usable} onChange={(value) => setEditing({ ...edit, usable: value })} label={t(MAY_ANSWER_OTHERS)} testID={`twin-everyone-answer-usable-${answer.questionId}`} />
                        <View style={styles.row}>
                          <TwinEveryoneButton
                            styles={styles}
                            kind="primary"
                            label={t({ zh: '保存', en: 'Save' })}
                            disabled={busy !== null || !edit.text.trim() || (edit.text === answer.text && edit.usable === (answer.facet === 'public'))}
                            onPress={() => void saveEdit()}
                            testID={`twin-everyone-answer-save-${answer.questionId}`}
                          />
                          <TwinEveryoneButton styles={styles} label={t({ zh: '先不改', en: 'Leave it' })} disabled={busy !== null} onPress={() => setEditing(null)} testID={`twin-everyone-answer-cancel-${answer.questionId}`} />
                        </View>
                      </>
                    ) : (
                      <>
                        <Text style={styles.body}>{answer.text}</Text>
                        <Text style={[styles.pill, answer.facet === 'public' ? styles.pillOn : null]}>{answer.facet === 'public' ? t(USABLE_ON_CARD) : t(PRIVATE_ONLY)}</Text>
                        <View style={styles.row}>
                          <TwinEveryoneButton
                            styles={styles}
                            label={t({ zh: '改', en: 'Change' })}
                            disabled={busy !== null}
                            onPress={() => {
                              editDraft.current = null;
                              setEditing({ questionId: answer.questionId, text: answer.text, usable: answer.facet === 'public' });
                            }}
                            testID={`twin-everyone-answer-edit-${answer.questionId}`}
                          />
                          <TwinEveryoneButton styles={styles} kind="danger" label={t({ zh: '删除', en: 'Delete' })} disabled={busy !== null} onPress={() => remove(answer.questionId)} testID={`twin-everyone-answer-remove-${answer.questionId}`} />
                        </View>
                      </>
                    )}
                  </View>
                );
              })
            : null}
          <TwinEveryoneNoticeLine page={page} section="answers" />
        </>
      ) : null}
    </View>
  );
}

function AskCard({ page, twin, onTeach }: SectionProps & { onTeach: (question: string) => void }) {
  const { t, lang, styles, busy, placeholderColor } = page;
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<{ question: string; answer: TwinEveryoneAskAnswer } | null>(null);
  const draft = useRef<{ text: string; key: string } | null>(null);
  const ask = async () => {
    const asking = question.trim();
    if (!asking) return;
    Keyboard.dismiss();
    // A failure keeps the question in the box and a retry sends the same key; an answer empties the box, as on the Web,
    // unless something else was typed while it thought, and what is asked next is a new question.
    const kept = twinEveryoneDraftKey(draft.current, asking);
    draft.current = kept;
    let result: TwinEveryoneAskResult | null;
    try {
      result = await page.run('ask', () => askTwinEveryone(twin.agentAccountId, asking, answerLanguage(lang), kept.key));
    } catch {
      result = { kind: 'failed', reason: 'unexpected' };
    }
    if (!result) return;
    if (result.kind !== 'answered') {
      page.fail('ask', result);
      return;
    }
    draft.current = null;
    setQuestion((current) => (current.trim() === asking ? '' : current));
    setAsked({ question: asking, answer: result.answer });
  };
  const outcome = asked ? twinEveryoneAskOutcome(asked.answer.output) : null;
  return (
    <View style={styles.card} testID="twin-everyone-ask">
      <Text style={styles.cardTitle}>{t({ zh: '私下问它一句', en: 'Ask it privately' })}</Text>
      <Text style={styles.muted}>{t(TWIN_EVERYONE_ASK_CAPTION)}</Text>
      <TextInput
        style={styles.inputLine}
        value={question}
        onChangeText={setQuestion}
        placeholder={t({ zh: '比如：你周末一般做什么？', en: 'For example: what do you usually do at weekends?' })}
        placeholderTextColor={placeholderColor}
        accessibilityLabel={t({ zh: '私下问它一句', en: 'Ask it privately' })}
        returnKeyType="send"
        onSubmitEditing={() => void ask()}
        editable={!twin.stopped}
        testID="twin-everyone-ask-input"
      />
      <TwinEveryoneButton
        styles={styles}
        kind="primary"
        label={busy === 'ask' ? t({ zh: '想一想…', en: 'Thinking…' }) : t({ zh: '问', en: 'Ask' })}
        disabled={busy !== null || twin.stopped || !question.trim()}
        onPress={() => void ask()}
        testID="twin-everyone-ask-send"
      />
      {twin.stopped ? <Text style={styles.muted}>{t({ zh: '分身停用时不能问它。', en: 'A stopped twin cannot be asked.' })}</Text> : null}
      <TwinEveryoneNoticeLine page={page} section="ask" />
      {asked && outcome ? (
        <View style={styles.item} testID="twin-everyone-ask-answer">
          <Text style={styles.label}>{t({ zh: `你问：${asked.question}`, en: `You asked: ${asked.question}` })}</Text>
          <Text style={[styles.pill, outcome === 'confirmed' ? styles.pillOn : null]} testID={`twin-everyone-ask-marker-${outcome}`}>
            {t(TWIN_EVERYONE_ASK_OUTCOME_COPY[outcome])}
          </Text>
          {asked.answer.text ? (
            <Text style={styles.body} selectable>
              {asked.answer.text}
            </Text>
          ) : null}
          {/* Only what it was never told can be taught: a topic it never answers stays that way whatever the note says. */}
          {outcome === 'unknown' ? (
            <TwinEveryoneButton styles={styles} label={t({ zh: '教它这件事', en: 'Teach it this' })} disabled={busy !== null} onPress={() => onTeach(asked.question)} testID="twin-everyone-ask-teach" />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function NotesCard({
  page,
  twin,
  note,
  prefill,
  inputRef,
  onChange,
  onSaved,
}: SectionProps & { note: string; prefill: string; inputRef: React.RefObject<TextInput | null>; onChange: (text: string) => void; onSaved: () => void }) {
  const { t, styles, busy, placeholderColor } = page;
  const [onlyPrivate, setOnlyPrivate] = useState(false);
  const draft = useRef<{ text: string; key: string } | null>(null);
  const full = twin.notes.length >= LIMITS.notesMax;
  const title = t({ zh: '告诉它一件事', en: 'Tell it one thing' });
  const save = async () => {
    Keyboard.dismiss();
    const facet = onlyPrivate ? 'private' : 'public';
    const kept = twinEveryoneDraftKey(draft.current, `${facet}\n${note}`);
    draft.current = kept;
    const done = await page.apply('notes', () => addTwinEveryoneNote(twin.agentAccountId, { text: note, facet }, kept.key), SAVED);
    if (done) {
      draft.current = null;
      setOnlyPrivate(false);
      onSaved();
    }
  };
  const remove = (noteId: string) =>
    Alert.alert(t({ zh: '删除这件事？', en: 'Delete this note?' }), t({ zh: '删除后它不会再用这条。', en: 'It will stop using it.' }), [
      { text: t({ zh: '先不删', en: 'Keep it' }), style: 'cancel' },
      { text: t({ zh: '删除', en: 'Delete' }), style: 'destructive', onPress: () => void page.apply('notes', () => removeTwinEveryoneNote(twin.agentAccountId, noteId), REMOVED) },
    ]);
  return (
    <View style={styles.card} testID="twin-everyone-notes">
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.muted}>{t({ zh: '你写的话马上生效，随时能删。', en: 'What you write works at once and can be deleted any time.' })}</Text>
      <TextInput
        ref={inputRef}
        style={styles.input}
        value={note}
        onChangeText={onChange}
        multiline
        maxLength={LIMITS.noteMaxChars}
        placeholder={t({ zh: '比如：工作日晚上七点以后不回消息。', en: 'For example: I don’t reply to messages after 7pm on weekdays.' })}
        placeholderTextColor={placeholderColor}
        accessibilityLabel={title}
        textAlignVertical="top"
        testID="twin-everyone-note-input"
      />
      <TwinEveryoneCheck styles={styles} checked={onlyPrivate} onChange={setOnlyPrivate} label={t({ zh: '只私下用（名片上不说）', en: 'Private only (never on the card)' })} testID="twin-everyone-note-private" />
      <View style={styles.spread}>
        <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '记下', en: 'Save' })} disabled={busy !== null || full || !twinEveryoneNoteReady(note, prefill)} onPress={() => void save()} testID="twin-everyone-note-save" />
        <Text style={styles.label}>{`${note.length}/${LIMITS.noteMaxChars}`}</Text>
      </View>
      {full ? (
        <Text style={styles.warning} testID="twin-everyone-notes-full">
          {t({ zh: `最多记 ${LIMITS.notesMax} 件事，先删掉几件再加。`, en: `At most ${LIMITS.notesMax} notes; delete a few first.` })}
        </Text>
      ) : null}
      <TwinEveryoneNoticeLine page={page} section="notes" />
      {twin.notes.map((item) => (
        <View key={item.noteId} style={styles.item} testID={`twin-everyone-note-${item.noteId}`}>
          <Text style={styles.body}>{item.text}</Text>
          <View style={styles.spread}>
            <Text style={[styles.pill, item.facet === 'public' ? styles.pillOn : null]}>{item.facet === 'public' ? t(USABLE_ON_CARD) : t(PRIVATE_ONLY)}</Text>
            <TwinEveryoneButton styles={styles} kind="danger" label={t({ zh: '删除', en: 'Delete' })} disabled={busy !== null} onPress={() => remove(item.noteId)} testID={`twin-everyone-note-remove-${item.noteId}`} />
          </View>
        </View>
      ))}
    </View>
  );
}

function BoundariesCard({ page, twin }: SectionProps) {
  const { t, styles, busy, placeholderColor } = page;
  const topics = twin.boundaries;
  const [draft, setDraft] = useState('');
  const withDraft = twinEveryoneAddBoundary(topics, draft);
  const title = t({ zh: '这些话题它不替你回答', en: 'Topics it never answers for you' });
  // Each change is saved as it is made. The Web keeps a list with its own save button; on a phone a topic that only
  // looked added, on a page left without saving, would go on being answered (seen in the emulator, 11-21).
  const add = async () => {
    if (!withDraft) return;
    const done = await page.apply('boundaries', () => setTwinEveryoneBoundaries(twin.agentAccountId, withDraft), { zh: '加上了，马上生效。', en: 'Added; it works right away.' });
    if (done) setDraft('');
  };
  // Taking a topic away lets the twin answer it again, so it asks first.
  const remove = (topic: string) =>
    Alert.alert(t({ zh: `去掉「${topic}」？`, en: `Remove “${topic}”?` }), t({ zh: '去掉以后，它可以回答这个话题。', en: 'After that it may answer this topic.' }), [
      { text: t({ zh: '留着', en: 'Keep it' }), style: 'cancel' },
      {
        text: t({ zh: '去掉', en: 'Remove' }),
        style: 'destructive',
        onPress: () =>
          void page.apply(
            'boundaries',
            () =>
              setTwinEveryoneBoundaries(
                twin.agentAccountId,
                topics.filter((entry) => entry !== topic),
              ),
            { zh: '去掉了，马上生效。', en: 'Removed; it works right away.' },
          ),
      },
    ]);
  return (
    <View style={styles.card} testID="twin-everyone-boundaries">
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.muted}>
        {t({ zh: '钱、健康、法律、别人的隐私，它本来就不代答。你还可以加别的。', en: 'Money, health, legal matters and other people’s privacy are already off-limits. Add your own.' })}
      </Text>
      {topics.length > 0 ? (
        <View style={styles.row}>
          {topics.map((topic) => (
            <View key={topic} style={styles.chip} testID="twin-everyone-boundary">
              <Text style={styles.chipText}>{topic}</Text>
              <TouchableOpacity
                style={styles.chipRemove}
                onPress={() => remove(topic)}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={t({ zh: `去掉「${topic}」`, en: `Remove “${topic}”` })}
              >
                <Text style={styles.chipRemoveText}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        <TextInput
          style={[styles.inputLine, styles.inputGrow]}
          value={draft}
          onChangeText={setDraft}
          maxLength={LIMITS.boundaryMaxChars}
          placeholder={t({ zh: '比如：家里的事', en: 'For example: my family' })}
          placeholderTextColor={placeholderColor}
          accessibilityLabel={title}
          returnKeyType="done"
          onSubmitEditing={() => void add()}
          editable={busy === null}
          testID="twin-everyone-boundary-input"
        />
        <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '加上', en: 'Add' })} disabled={busy !== null || !withDraft} onPress={() => void add()} testID="twin-everyone-boundary-add" />
      </View>
      {topics.length >= LIMITS.boundariesMax ? (
        <Text style={styles.muted}>{t({ zh: `最多 ${LIMITS.boundariesMax} 个话题。`, en: `At most ${LIMITS.boundariesMax} topics.` })}</Text>
      ) : null}
      <TwinEveryoneNoticeLine page={page} section="boundaries" />
    </View>
  );
}
