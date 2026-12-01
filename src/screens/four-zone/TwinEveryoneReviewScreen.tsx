/**
 * 复核 — the visitors' questions a one-tap twin could not answer (owner 11-21「手机做全」; A3 / M-12). The server lists
 * at most five from the last 14 days (`pendingQuestions`); the owner answers one with a line of their own, which is
 * saved as a note that carries the question's `reviewRef`, so the question leaves the list and the twin can answer
 * the next person. Same request as「补一句」on the Web home. 需要你 opens it with `answer` (a `reviewRef`), and that
 * question starts out ready to answer (W-20).
 *
 * The other item kinds of the professional review queue are not here; they stay on the Web.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Linking, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  DIGITAL_TWIN_EVERYONE_LIMITS_V1,
  type DigitalTwinEveryonePendingQuestionV1,
  type DigitalTwinEveryoneTwinViewV1,
} from '../../../shared/types/digital-twin-everyone';
import { addTwinEveryoneNote } from '../../services/twinEveryoneEdit';
import {
  TWIN_EVERYONE_ROUTES,
  twinEveryoneAskedOn,
  twinEveryoneDraftKey,
  twinEveryoneNoteReady,
  twinEveryoneProWebUrl,
  twinEveryoneReviewToAnswer,
  twinEveryoneTeachPrefill,
} from '../../services/twinEveryonePages';
import { TwinEveryoneButton, TwinEveryoneCheck, TwinEveryoneFrame, TwinEveryoneNoticeLine, useTwinEveryonePage, type TwinEveryonePage } from './TwinEveryoneParts';

const LIMITS = DIGITAL_TWIN_EVERYONE_LIMITS_V1;

export function TwinEveryoneReviewScreen() {
  const page = useTwinEveryonePage();
  return (
    <TwinEveryoneFrame
      page={page}
      title={{ zh: '别人问过、它答不上来的', en: 'Questions it could not answer' }}
      lead={{
        zh: `最近 ${LIMITS.pendingQuestionsWindowDays} 天里别人问过、它答不上来的问题，最多列 ${LIMITS.pendingQuestionsMax} 条。补一句，下次再有人问，它就答得上。`,
        en: `Questions from the last ${LIMITS.pendingQuestionsWindowDays} days that it could not answer, ${LIMITS.pendingQuestionsMax} at most. Add a line and it can answer the next person who asks.`,
      }}
      testID="twin-everyone-review"
    >
      {(twin) => <ReviewBody page={page} twin={twin} />}
    </TwinEveryoneFrame>
  );
}

interface OpenAnswer {
  reviewRef: string;
  text: string;
  prefill: string;
  onlyPrivate: boolean;
}

function ReviewBody({ page, twin }: { page: TwinEveryonePage; twin: DigitalTwinEveryoneTwinViewV1 }) {
  const { t, lang, styles, busy, placeholderColor } = page;
  const navigation = useNavigation<any>();
  const answer: unknown = useRoute<any>().params?.answer;
  const [open, setOpen] = useState<OpenAnswer | null>(null);
  const draft = useRef<{ text: string; key: string } | null>(null);
  const published = twin.publicCard.state === 'published';

  const start = (item: DigitalTwinEveryonePendingQuestionV1) => {
    const prefill = twinEveryoneTeachPrefill(item.question, lang);
    draft.current = null;
    setOpen({ reviewRef: item.reviewRef, text: prefill, prefill, onlyPrivate: false });
  };
  const save = async () => {
    if (!open) return;
    Keyboard.dismiss();
    const facet = open.onlyPrivate ? 'private' : 'public';
    const kept = twinEveryoneDraftKey(draft.current, `${open.reviewRef}\n${facet}\n${open.text}`);
    draft.current = kept;
    const done = await page.apply(
      `review-${open.reviewRef}`,
      () => addTwinEveryoneNote(twin.agentAccountId, { text: open.text, facet, reviewRef: open.reviewRef }, kept.key),
      { zh: '记下了，马上生效。这个问题不再列在这里。', en: 'Saved; it works right away. This question is no longer listed here.' },
      // The answered question leaves the list, so the confirmation is shown above it.
      'review',
    );
    if (done) {
      draft.current = null;
      setOpen(null);
    }
  };
  // Opened once per tap in 需要你: the parameter is cleared, so 「先不补」 or coming back later does not open it again.
  useEffect(() => {
    if (answer === undefined) return;
    const item = twinEveryoneReviewToAnswer(twin.pendingQuestions, answer);
    if (item) start(item);
    navigation.setParams({ answer: undefined });
  }, [answer]);

  return (
    <>
      <TwinEveryoneNoticeLine page={page} section="review" />
      {twin.pendingQuestions.length === 0 ? (
        <View style={styles.card} testID="twin-everyone-review-empty">
          <Text style={styles.body}>{t({ zh: '现在没有它答不上来的问题。', en: 'Nothing is waiting right now.' })}</Text>
          <Text style={styles.muted}>
            {published
              ? t({ zh: '有人问到它不知道的事，问题会列在这里。', en: 'When someone asks something it does not know, the question shows up here.' })
              : t({ zh: '名片还没公开，别人现在问不到它。公开以后，有人问到它不知道的事，问题会列在这里。', en: 'The card is not public yet, so nobody can ask it. Once it is, questions it cannot answer show up here.' })}
          </Text>
          {published ? null : (
            <TwinEveryoneButton styles={styles} label={t({ zh: '去公开', en: 'Go to publish' })} onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.publish)} testID="twin-everyone-review-to-publish" />
          )}
        </View>
      ) : null}

      {twin.pendingQuestions.map((item, index) => {
        const answering = open?.reviewRef === item.reviewRef ? open : null;
        const askedOn = twinEveryoneAskedOn(item.askedAt);
        return (
          <View key={item.reviewRef} style={styles.card} testID={`twin-everyone-review-item-${index}`}>
            <Text style={styles.body} selectable>
              {item.question}
            </Text>
            {askedOn ? <Text style={styles.label}>{t({ zh: `${askedOn} 有人问`, en: `Asked on ${askedOn}` })}</Text> : null}
            {answering ? (
              <>
                <TextInput
                  style={styles.input}
                  value={answering.text}
                  onChangeText={(value) => setOpen({ ...answering, text: value })}
                  multiline
                  autoFocus
                  maxLength={LIMITS.noteMaxChars}
                  placeholderTextColor={placeholderColor}
                  accessibilityLabel={t({ zh: '补一句', en: 'Answer it' })}
                  textAlignVertical="top"
                  testID={`twin-everyone-review-input-${index}`}
                />
                <TwinEveryoneCheck
                  styles={styles}
                  checked={answering.onlyPrivate}
                  onChange={(value) => setOpen({ ...answering, onlyPrivate: value })}
                  label={t({ zh: '只私下用（名片上不说）', en: 'Private only (never on the card)' })}
                  testID={`twin-everyone-review-private-${index}`}
                />
                {answering.onlyPrivate ? (
                  <Text style={styles.muted}>
                    {t({ zh: '只私下用的话，它不会拿来回答访客；这个问题仍会从这里去掉。', en: 'A private line is never used to answer visitors; the question still leaves this list.' })}
                  </Text>
                ) : null}
                <View style={styles.row}>
                  <TwinEveryoneButton
                    styles={styles}
                    kind="primary"
                    label={t({ zh: '记下', en: 'Save' })}
                    disabled={busy !== null || !twinEveryoneNoteReady(answering.text, answering.prefill)}
                    onPress={() => void save()}
                    testID={`twin-everyone-review-save-${index}`}
                  />
                  <TwinEveryoneButton styles={styles} label={t({ zh: '先不补', en: 'Not now' })} disabled={busy !== null} onPress={() => setOpen(null)} testID={`twin-everyone-review-cancel-${index}`} />
                </View>
              </>
            ) : (
              <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '补一句', en: 'Answer it' })} disabled={busy !== null} onPress={() => start(item)} testID={`twin-everyone-review-answer-${index}`} />
            )}
            <TwinEveryoneNoticeLine page={page} section={`review-${item.reviewRef}`} />
          </View>
        );
      })}

      <TwinEveryoneButton
        styles={styles}
        label={t({ zh: '去补充更多', en: 'Tell it more' })}
        onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.edit)}
        testID="twin-everyone-review-to-edit"
      />
      <Text style={styles.muted}>
        {t({ zh: '专业设置里其他要你确认的内容，在网页上处理。', en: 'Other things to confirm in professional settings are handled on the web.' })}
      </Text>
      <TwinEveryoneButton
        styles={styles}
        label={t({ zh: '在网页上打开专业设置', en: 'Open professional settings on the web' })}
        onPress={() => void Linking.openURL(twinEveryoneProWebUrl(twin)).catch(() => undefined)}
        testID="twin-everyone-review-pro-web"
      />
    </>
  );
}
