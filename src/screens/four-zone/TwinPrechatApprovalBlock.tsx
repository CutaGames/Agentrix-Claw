/**
 * A5: 「让分身先问问」 on the phone's approval card, and the round the two twins had (the web's TwinPrechatApprovalBlock and
 * TwinPrechatRound). Drawn by the card only while the client has agreed and the build has EXPO_PUBLIC_TWIN_PRECHAT=1. A 404
 * (the server switch, or outside the list) hides it without a word. It reads the round first, since one may already exist,
 * then the owner's own settings: without 「让我的分身先去对一轮」 it only points to 分身先聊. One ask, one answer; nothing
 * polls. Approving and declining stay as they are, whatever happens here. Every twin is labelled AI; "needs the owner" is a
 * hand-over, not a no; the client's own sentence never appears; times are Singapore time; the receipt itself is never shown.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles } from '../../theme/useTheme';
import {
  TWIN_PRECHAT_FIXED_PHRASES_V0,
  TWIN_PRECHAT_INITIATOR_MANDATE_DENIED_V0,
  TWIN_PRECHAT_LIMITS_V0,
  TWIN_PRECHAT_NOTE_LEFT_OUT_V0,
  twinPrechatBasisLabelV0,
  twinPrechatOwnSpeakerLabelV0,
  twinPrechatSpeakerLabelV0,
  type TwinPrechatAnswerV0,
  type TwinPrechatBasisV0,
  type TwinPrechatClarifyAnswerV0,
  type TwinPrechatClarifyFieldV0,
  type TwinPrechatInitiatorRefusalV0,
  type TwinPrechatMessageV0,
  type TwinPrechatQuestionV0,
  type TwinPrechatRoundViewV0,
} from '../../../shared/types/twin-prechat';
import type { RepresentationDenialReasonV1 } from '../../../shared/types/representation-mandate';
import { IntroductionsError } from '../../services/introductions';
import { NEED_CATEGORY_LABELS, NEED_REGION_LABELS, NEED_WINDOW_LABELS, type Words } from '../../services/introductionWords';
import {
  TWIN_PRECHAT_CLARIFY_FIELD_WORDS,
  TWIN_PRECHAT_MANDATE_DENIED_WORDS,
  TWIN_PRECHAT_OUTCOME_WORDS,
  TWIN_PRECHAT_REFUSAL_WORDS,
  TWIN_PRECHAT_WORDS as W,
  twinPrechatCardRevWords,
  twinPrechatSlotText,
} from '../../services/twinPrechat';
import { mobileTwinPrechatClient } from '../../services/twinPrechatSession';
import { TwinEveryoneButton, makeTwinEveryoneStyles, type TwinEveryoneStyles } from './TwinEveryoneParts';

const P = TWIN_PRECHAT_FIXED_PHRASES_V0;
const CARD_REV = /^card\.r(\d+):/;
type T = (words: Words) => string;

const CLARIFY_VALUES: Readonly<Record<TwinPrechatClarifyFieldV0, Readonly<Record<string, Words | undefined>> | null>> = {
  category: NEED_CATEGORY_LABELS,
  region: NEED_REGION_LABELS,
  window: NEED_WINDOW_LABELS,
  note: null,
};

type State =
  | { kind: 'loading' }
  | { kind: 'hidden' }
  | { kind: 'unreadable' }
  | { kind: 'not_opted_in' }
  | { kind: 'ready' }
  | { kind: 'asking' }
  | { kind: 'refused'; code: TwinPrechatInitiatorRefusalV0 }
  | { kind: 'mandate_denied'; reason: RepresentationDenialReasonV1 }
  | { kind: 'ask_failed' }
  | { kind: 'round'; round: TwinPrechatRoundViewV0 };

const hiddenBy = (error: unknown) => error instanceof IntroductionsError && (error.failure === 'not_found' || error.failure === 'no_session');

function basisLine(basis: TwinPrechatBasisV0, t: T, facetRef?: string): string {
  const rev = facetRef ? CARD_REV.exec(facetRef) : null;
  const revWords = rev ? twinPrechatCardRevWords(Number(rev[1])) : null;
  return `${t(W.basisLead)}${t(twinPrechatBasisLabelV0(basis))}${revWords ? t({ zh: `（${revWords.zh}）`, en: ` (${revWords.en})` }) : ''}`;
}

function questionText(question: TwinPrechatQuestionV0, t: T): string {
  if (question.kind === 'fit') return t(P.askFit);
  if (question.kind === 'slots') return t(P.askSlots);
  return question.conditionRef ? `${t(P.askCondition)}${t({ zh: `（${question.conditionRef}）`, en: ` (${question.conditionRef})` })}` : t(P.askCondition);
}

function AnswerLines({ answer, t, lang, styles }: { answer: TwinPrechatAnswerV0; t: T; lang: 'zh' | 'en'; styles: TwinEveryoneStyles }) {
  if (answer.basis === 'needs_owner') {
    return (
      <View>
        {answer.conditionRef ? <Text style={styles.label}>{`${t(W.conditionLead)} ${answer.conditionRef}`}</Text> : null}
        <Text style={styles.body}>{t(P.needsOwner)}</Text>
        <Text style={styles.label}>{basisLine('needs_owner', t)}</Text>
      </View>
    );
  }
  if (answer.question === 'slots') {
    return (
      <View>
        <Text style={styles.body}>{t(P.slotsIntro)}</Text>
        {answer.slots.slice(0, TWIN_PRECHAT_LIMITS_V0.slotsMax).map((slot) => (
          <Text key={slot.startAt} style={styles.body} testID="twin-prechat-slot">
            {`${twinPrechatSlotText(slot, lang)}${t(W.singaporeTime)}`}
          </Text>
        ))}
        <Text style={styles.label}>{basisLine('published_slots', t)}</Text>
      </View>
    );
  }
  return (
    <View>
      {answer.question === 'condition' ? <Text style={styles.label}>{`${t(W.conditionLead)} ${answer.conditionRef}`}</Text> : null}
      <Text style={styles.body}>{answer.text}</Text>
      <Text style={styles.label}>{basisLine('owner_confirmed', t, answer.facetRef)}</Text>
    </View>
  );
}

function ClarifyLines({ answer, t, styles }: { answer: TwinPrechatClarifyAnswerV0; t: T; styles: TwinEveryoneStyles }) {
  const field = t(TWIN_PRECHAT_CLARIFY_FIELD_WORDS[answer.field]);
  if (answer.basis === 'needs_owner') {
    return (
      <View>
        <Text style={styles.label}>{field}</Text>
        <Text style={styles.body}>{t(P.needsOwner)}</Text>
        <Text style={styles.label}>{basisLine('needs_owner', t)}</Text>
      </View>
    );
  }
  const label = CLARIFY_VALUES[answer.field]?.[answer.value];
  return (
    <View>
      <Text style={styles.body}>{`${field}${t({ zh: '：', en: ': ' })}${label ? t(label) : answer.value}`}</Text>
      <Text style={styles.label}>{basisLine('need_card', t)}</Text>
    </View>
  );
}

/** One round, as the owner (the initiator) sees it. */
export function TwinPrechatRoundView({ round, peerName }: { round: TwinPrechatRoundViewV0; peerName: Words }) {
  const { t, language } = useI18n();
  const lang: 'zh' | 'en' = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const own = t(twinPrechatOwnSpeakerLabelV0());
  const other = t({ zh: twinPrechatSpeakerLabelV0(peerName.zh).zh, en: twinPrechatSpeakerLabelV0(peerName.en).en });
  const bubble = (m: TwinPrechatMessageV0, children: React.ReactNode) => (
    <View key={`${m.kind}-${m.seq}`} style={styles.item} testID="twin-prechat-message">
      <Text style={styles.label}>{m.side === round.side ? own : other}</Text>
      {children}
    </View>
  );
  return (
    <View style={styles.item} testID="twin-prechat-round">
      <Text style={styles.body}>{t(W.roundTitle)}</Text>
      <Text style={styles.cardTitle} testID="twin-prechat-outcome">{`${t(W.outcomeLead)}${t(TWIN_PRECHAT_OUTCOME_WORDS[round.summary.outcome])}`}</Text>
      {round.messages.map((m) => {
        if (m.kind === 'close') {
          return (
            <Text key={`${m.kind}-${m.seq}`} style={styles.muted} testID="twin-prechat-close">
              {t(m.reason === 'done' ? P.closeDone : P.closeOther)}
            </Text>
          );
        }
        if (m.kind === 'ask') {
          const need = m.needCard;
          return bubble(
            m,
            <>
              <Text style={styles.body}>{`${t(NEED_CATEGORY_LABELS[need.category])} · ${t(NEED_REGION_LABELS[need.region])} · ${t(NEED_WINDOW_LABELS[need.window])}`}</Text>
              {m.questions.map((question, index) => (
                <Text key={index} style={styles.body}>{`• ${questionText(question, t)}`}</Text>
              ))}
            </>,
          );
        }
        if (m.kind === 'answer') {
          return bubble(
            m,
            <>
              {m.answers.map((answer, index) => (
                <AnswerLines key={index} answer={answer} t={t} lang={lang} styles={styles} />
              ))}
              {m.clarify && m.clarify.length > 0 ? (
                <Text style={styles.body}>{`${t(W.clarifyLead)}${m.clarify.map((field) => t(TWIN_PRECHAT_CLARIFY_FIELD_WORDS[field])).join(t({ zh: '、', en: ', ' }))}`}</Text>
              ) : null}
            </>,
          );
        }
        const shown = m.answers.filter((answer) => answer.basis !== 'need_card' || answer.value !== TWIN_PRECHAT_NOTE_LEFT_OUT_V0);
        if (shown.length === 0) return null;
        return bubble(
          m,
          <>
            {shown.map((answer, index) => (
              <ClarifyLines key={index} answer={answer} t={t} styles={styles} />
            ))}
          </>,
        );
      })}
      {round.receiptSigned ? <Text style={styles.label}>{t(W.receiptSigned)}</Text> : null}
    </View>
  );
}

/**
 * A5-12: the peer's side, read only (the web's TwinPrechatResponderView): the round the referrer's twin and mine had, shown
 * on a referral sent my way once the referrer approved it. Nothing while there is none, and nothing on a 404.
 */
export function TwinPrechatResponderBlock({ introductionId }: { introductionId: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const [round, setRound] = useState<TwinPrechatRoundViewV0 | null>(null);
  useEffect(() => {
    let live = true;
    mobileTwinPrechatClient()
      .round(introductionId)
      .then(
        (value) => live && setRound(value),
        () => live && setRound(null),
      );
    return () => {
      live = false;
    };
  }, [introductionId]);
  if (!round) return null;
  return (
    <View testID={`twin-prechat-responder-${introductionId}`}>
      <Text style={styles.muted}>{t(W.responderNote)}</Text>
      <TwinPrechatRoundView round={round} peerName={W.referrer} />
    </View>
  );
}

export function TwinPrechatApprovalBlock({ introductionId, peerName }: { introductionId: string; peerName: string | null }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const navigation = useNavigation<any>();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const name = peerName?.trim();
  const peer: Words = name ? { zh: name, en: name } : W.peerFallback;

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    const client = mobileTwinPrechatClient();
    try {
      const round = await client.round(introductionId);
      if (round) return setState({ kind: 'round', round });
      const profile = await client.profile();
      return setState({ kind: profile.initiatorOptIn ? 'ready' : 'not_opted_in' });
    } catch (error) {
      return setState({ kind: hiddenBy(error) ? 'hidden' : 'unreadable' });
    }
  }, [introductionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const ask = async () => {
    setState({ kind: 'asking' });
    const client = mobileTwinPrechatClient();
    try {
      const outcome = await client.start(introductionId);
      if (outcome.started === true) return setState({ kind: 'round', round: outcome.round });
      if (outcome.code === TWIN_PRECHAT_INITIATOR_MANDATE_DENIED_V0) return setState({ kind: 'mandate_denied', reason: outcome.mandateReason });
      if (outcome.code === 'already_ran') {
        const existing = await client.round(introductionId).catch(() => null);
        if (existing) return setState({ kind: 'round', round: existing });
      }
      return setState({ kind: 'refused', code: outcome.code });
    } catch (error) {
      return setState({ kind: hiddenBy(error) ? 'hidden' : 'ask_failed' });
    }
  };

  if (state.kind === 'hidden') return null;
  if (state.kind === 'round') return <TwinPrechatRoundView round={state.round} peerName={peer} />;
  const toSettings = (
    <TwinEveryoneButton styles={styles} label={t(W.toSettings)} onPress={() => navigation.navigate('TwinPrechatSettings')} testID={`twin-prechat-to-settings-${introductionId}`} />
  );
  const canAsk = state.kind === 'ready' || state.kind === 'asking' || state.kind === 'refused' || state.kind === 'mandate_denied' || state.kind === 'ask_failed';
  return (
    <View style={styles.item} testID={`twin-prechat-approval-${introductionId}`}>
      {state.kind === 'loading' ? <Text style={styles.muted}>{t(W.loading)}</Text> : null}
      {state.kind === 'unreadable' ? (
        <>
          <Text style={styles.problem}>{t(W.unreadable)}</Text>
          <TwinEveryoneButton styles={styles} label={t(W.retry)} onPress={() => void load()} />
        </>
      ) : null}
      {state.kind === 'not_opted_in' ? (
        <>
          <Text style={styles.body} testID="twin-prechat-not-opted-in">
            {t(W.notOptedIn)}
          </Text>
          {toSettings}
        </>
      ) : null}
      {canAsk ? (
        <>
          <TwinEveryoneButton
            styles={styles}
            label={state.kind === 'asking' ? t(W.asking) : t(W.ask)}
            disabled={state.kind === 'asking'}
            onPress={() => void ask()}
            testID={`twin-prechat-ask-${introductionId}`}
          />
          <Text style={styles.muted}>{t(W.stillYours)}</Text>
        </>
      ) : null}
      {state.kind === 'refused' ? (
        <>
          <Text style={styles.body} testID="twin-prechat-refusal">
            {t(TWIN_PRECHAT_REFUSAL_WORDS[state.code])}
          </Text>
          {state.code === 'initiator_not_opted_in' ? toSettings : null}
        </>
      ) : null}
      {state.kind === 'mandate_denied' ? (
        <Text style={styles.body} testID="twin-prechat-refusal">
          {`${t(W.mandateLead)}${t(TWIN_PRECHAT_MANDATE_DENIED_WORDS[state.reason])}`}
        </Text>
      ) : null}
      {state.kind === 'ask_failed' ? <Text style={styles.problem}>{t(W.askFailed)}</Text> : null}
    </View>
  );
}
