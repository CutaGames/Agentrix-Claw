/**
 * 分身 → 转介 (A5): the owner's side of referrals on the phone, the same blocks and words as the web's 公开状态 page
 * (`IntroductionsSection`, `IntroductionLedgerPanel`, `CustomerFirstIntroductions`):
 * - 需要你: a customer-first referral the client agreed to waits for the owner's approval (「批准，转给 X」 / 「不转了」), and
 *   the follow-up cards;
 * - 先问客户的转介: each row the owner started, how the peer was told, a new link, 「我已发给他」, and 「发起一次转介」;
 * - 转介账: one book per peer, the three results, a mute the other side never sees;
 * - 转介 (the older kind): accept with a tier, confirm, end.
 * The client's consent page, the peer's answer and the client's progress page are on the web. Only in builds with
 * `EXPO_PUBLIC_INTRODUCTIONS=1`; opened from the twin home's 转介 row and from 需要你.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { AGENT_PASS_TIER_PRESETS_V1, type AgentPassTierPresetV1 } from '../../../shared/types/agent-pass';
import { INTRODUCTION_RESULTS_V1, type IntroductionLedgerV1, type IntroductionResultV1 } from '../../../shared/types/introduction-ledger';
import { l9CohortShowsIntroductionsV1, type IntroductionApproveResultV1, type IntroductionCfViewV1, type IntroductionContactViewV1 } from '../../../shared/types/introduction';
import { IntroductionsError, type IntroductionBuildCardLinkV1, type IntroductionCardV1 } from '../../services/introductions';
import { mobileIntroductionsClient } from '../../services/introductionsSession';
import {
  BUILD_CARD_WORDS,
  CF_STATUS_LABELS,
  INTRODUCTION_PRESET_LABELS,
  INTRODUCTION_RESULT_LABELS,
  INTRODUCTION_STATUS_LABELS,
  NEED_CATEGORY_LABELS,
  NEED_REGION_LABELS,
  NEED_WINDOW_LABELS,
  approvalPeerWords,
  buildCardQuestionWords,
  customerFirstTitle,
  introductionFollowUpWords,
  introductionPartyWords,
  introductionPurposeText,
  introductionStatusLabel,
  ledgerPairFacts,
  ledgerPairHintWords,
  ledgerPairHints,
  needCardLine,
  referralContactHref,
  referralFirstMessage,
  type LedgerNeedHint,
  type Words,
} from '../../services/introductionWords';
import { approvedNoticeWords, cfNoticeWords, muteWords, recordResultWords, renewProblem, withCustomerFirstRow, withLedgerEntry } from '../../services/referralSteps';
import { TWIN_PRECHAT_ENABLED } from '../../services/twinPrechat';
import { twinRelinkConfirmWords } from '../../services/twinRelinkWords';
import { TwinEveryoneButton, makeTwinEveryoneStyles, type TwinEveryoneStyles } from './TwinEveryoneParts';
import { REFERRALS_KEY, referralBlockHidden, referralKeys, useCustomerFirstReferrals, useReferralCohort, useSignedInUserId } from './referralQueries';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';
import { TwinPrechatApprovalBlock, TwinPrechatResponderBlock } from './TwinPrechatApprovalBlock';
import { ReferralMoneyBlock } from './TwinReferralMoney';

type T = (words: Words) => string;

function errorOf(error: unknown): IntroductionsError {
  return error instanceof IntroductionsError ? error : new IntroductionsError('unavailable');
}

function ApprovalCard({
  item,
  busy,
  failed,
  approved,
  onApprove,
  onDecline,
  styles,
  t,
}: {
  item: IntroductionCfViewV1;
  busy: boolean;
  failed: boolean;
  approved: IntroductionApproveResultV1 | null;
  onApprove: () => void;
  onDecline: () => void;
  styles: TwinEveryoneStyles;
  t: T;
}) {
  const peer = approvalPeerWords(item);
  const need = item.needCard;
  if (approved) {
    const notice = approvedNoticeWords(approved);
    const waLink = approved.waLink;
    return (
      <View style={styles.card} testID={`referral-approval-done-${item.id}`}>
        <Text style={styles.cardTitle}>{t(peer.done)}</Text>
        {notice ? <Text style={styles.body}>{t(notice)}</Text> : null}
        {waLink ? (
          <TwinEveryoneButton
            styles={styles}
            kind="primary"
            label={t({ zh: '用 WhatsApp 发给对方', en: 'Send it on WhatsApp' })}
            onPress={() => void Linking.openURL(waLink).catch(() => undefined)}
            testID={`referral-approval-wa-${item.id}`}
          />
        ) : null}
        <Text style={styles.muted}>{t({ zh: '对方接受以后，才会看到客户选的联系方式。', en: 'They see the client’s contact only after they accept.' })}</Text>
      </View>
    );
  }
  const line = (label: Words, value: string, testID?: string) => (
    <View style={styles.row}>
      <Text style={styles.label}>{t(label)}</Text>
      <Text style={[styles.body, styles.grow]} testID={testID}>
        {value}
      </Text>
    </View>
  );
  return (
    <View style={styles.card} testID={`referral-approval-${item.id}`}>
      <Text style={styles.cardTitle}>{t({ zh: '有一个转介等你批准', en: 'A referral is waiting for your approval' })}</Text>
      {line({ zh: '需求', en: 'Need' }, t(NEED_CATEGORY_LABELS[need.category]))}
      {line({ zh: '地区', en: 'Area' }, t(NEED_REGION_LABELS[need.region]))}
      {line({ zh: '时间', en: 'When' }, t(NEED_WINDOW_LABELS[need.window]))}
      {line({ zh: '说明', en: 'Note' }, need.note)}
      {line({ zh: '转给', en: 'To' }, t(peer.to), `referral-approval-peer-${item.id}`)}
      <Text style={styles.muted}>
        {t({ zh: '你批准以后，我们才会通知对方；对方接受以后，才会把客户选的联系方式给对方。', en: 'We tell them only after you approve, and they get the client’s contact only after they accept.' })}
      </Text>
      <View style={styles.row}>
        <TwinEveryoneButton styles={styles} kind="primary" label={t(peer.approve)} disabled={busy} onPress={onApprove} testID={`referral-approve-${item.id}`} />
        <TwinEveryoneButton styles={styles} label={t({ zh: '不转了', en: 'Do not hand over' })} disabled={busy} onPress={onDecline} testID={`referral-decline-${item.id}`} />
      </View>
      {failed ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {t({ zh: '没成功，请稍后再试。', en: 'That did not work. Please try again in a moment.' })}
        </Text>
      ) : null}
      {item.status === 'c_consented' && TWIN_PRECHAT_ENABLED ? <TwinPrechatApprovalBlock introductionId={item.id} peerName={item.b.displayName} /> : null}
    </View>
  );
}

/**
 * A5-23: after I accepted, the server's offer to make a card of my own (the web's IntroductionBuildCardPrompt). C-111 #3 ①:
 * drawn inside the row I accepted, since the foot of the page (where it was) is out of sight on a long list.
 */
function BuildCardOffer({ id, offer, styles, t }: { id: string; offer: IntroductionBuildCardLinkV1; styles: TwinEveryoneStyles; t: T }) {
  return (
    <View style={styles.item} testID={`referral-build-card-${id}`}>
      <Text style={styles.cardTitle}>{t(BUILD_CARD_WORDS.title)}</Text>
      <Text style={styles.body}>{t(BUILD_CARD_WORDS.why)}</Text>
      <Text style={styles.body} testID={`referral-build-card-question-${id}`}>
        {t(buildCardQuestionWords(offer.seedCategory))}
      </Text>
      <TwinEveryoneButton
        styles={styles}
        kind="primary"
        label={t(BUILD_CARD_WORDS.go)}
        onPress={() => void Linking.openURL(offer.url).catch(() => undefined)}
        testID={`referral-build-card-open-${id}`}
      />
      <Text style={styles.muted}>{t({ zh: '网页那边可能要重新登录。', en: 'You may need to sign in again on the web.' })}</Text>
      <Text style={styles.muted}>{t(BUILD_CARD_WORDS.noRush)}</Text>
    </View>
  );
}

/** After a peer accepted: the client's contact and the first message to send, as the web shows them. */
function ReferralContact({ item, view, styles, t, onCopied }: { item: IntroductionCfViewV1; view: IntroductionContactViewV1; styles: TwinEveryoneStyles; t: T; onCopied: () => void }) {
  const message = t(referralFirstMessage(item.needCard.category, view.noticeUrl, view.introducerName));
  const href = referralContactHref(view.contact, message, t({ zh: '关于你的需求', en: 'About your request' }));
  return (
    <View style={styles.item} testID={`referral-cf-contact-view-${item.id}`}>
      <Text style={styles.cardTitle} selectable>
        {view.contact.value}
      </Text>
      <Text style={styles.muted}>
        {t({ zh: '请用下面这条消息作为第一条消息发给客户：它带着客户的进度页链接，客户可以随时撤回或删除。', en: 'Please send the message below as your first message to the client: it carries their progress page, where they can take it back or delete it at any time.' })}
      </Text>
      <Text style={styles.linkBox} selectable>
        {message}
      </Text>
      <View style={styles.row}>
        <TwinEveryoneButton
          styles={styles}
          kind="primary"
          label={view.contact.kind === 'email' ? t({ zh: '写邮件', en: 'Write an e-mail' }) : t({ zh: '在 WhatsApp 联系', en: 'Message on WhatsApp' })}
          onPress={() => void Linking.openURL(href).catch(() => undefined)}
          testID={`referral-cf-reach-${item.id}`}
        />
        <TwinEveryoneButton
          styles={styles}
          label={t({ zh: '复制这条消息', en: 'Copy the message' })}
          onPress={() => void Clipboard.setStringAsync(message).then(onCopied, () => undefined)}
          testID={`referral-cf-copy-${item.id}`}
        />
      </View>
    </View>
  );
}

function ResultButtons({ id, busy, onPick, styles, t }: { id: string; busy: boolean; onPick: (id: string, result: IntroductionResultV1) => void; styles: TwinEveryoneStyles; t: T }) {
  return (
    <View style={styles.row} accessibilityLabel={t({ zh: '记下结果', en: 'Record the result' })}>
      {INTRODUCTION_RESULTS_V1.map((result) => (
        <TwinEveryoneButton key={result} styles={styles} label={t(INTRODUCTION_RESULT_LABELS[result])} disabled={busy} onPress={() => onPick(id, result)} testID={`referral-result-${result}-${id}`} />
      ))}
    </View>
  );
}

export function TwinReferralsScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();
  const { pulling, onPull } = useReadAgainOnFocus([REFERRALS_KEY]);

  const cohort = useReferralCohort();
  const shown = cohort.data ? l9CohortShowsIntroductionsV1(cohort.data) : false;
  const inCohort = cohort.data?.inCohort === true;
  const customerFirst = useCustomerFirstReferrals(shown);
  const ledger = useQuery({
    queryKey: [...referralKeys.ledger, userId],
    queryFn: () => mobileIntroductionsClient().ledger(),
    enabled: shown && inCohort,
    retry: 0,
  });
  // A peer outside the L9 list: an accepted referral leaves their list, so its result is recorded here (the web's
  // IntroductionRecipientResults). Inside the list the ledger does it.
  const recipient = useQuery({
    queryKey: [...referralKeys.recipient, userId],
    queryFn: () => mobileIntroductionsClient().recipientRows(),
    enabled: shown && !inCohort,
    retry: 0,
  });
  const older = useQuery({
    queryKey: [...referralKeys.list, userId],
    queryFn: () => mobileIntroductionsClient().list(),
    enabled: shown,
    retry: 0,
  });

  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Words | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [approved, setApproved] = useState<Record<string, { item: IntroductionCfViewV1; result: IntroductionApproveResultV1 }>>({});
  const [preset, setPreset] = useState<AgentPassTierPresetV1>('client');
  // The client's contact, kept on this page only after the owner asked for it (never cached with the lists).
  const [contacts, setContacts] = useState<Record<string, IntroductionContactViewV1>>({});
  // A5-23: after I accept, the server may offer "make a card of your own" (the web's IntroductionBuildCardPrompt).
  const [buildCards, setBuildCards] = useState<Record<string, IntroductionBuildCardLinkV1>>({});
  const offerAfterAccept = async (id: string) => {
    const offer = await mobileIntroductionsClient().buildCardOffer(id);
    if (offer) setBuildCards((current) => ({ ...current, [id]: offer }));
  };

  const cfKey = [...referralKeys.customerFirst, userId];
  const ledgerKey = [...referralKeys.ledger, userId];
  const putRow = (row: IntroductionCfViewV1) => queryClient.setQueryData<IntroductionCfViewV1[]>(cfKey, (current) => withCustomerFirstRow(current, row));
  const readAll = () => queryClient.invalidateQueries({ queryKey: REFERRALS_KEY });

  const step = async (run: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await run();
    } finally {
      setBusy(false);
      void readAll();
    }
  };

  const approve = (item: IntroductionCfViewV1) =>
    step(async () => {
      setFailedId(null);
      try {
        const result = await mobileIntroductionsClient().approve(item.id);
        setApproved((current) => ({ ...current, [item.id]: { item, result } }));
        putRow(result.introduction);
      } catch {
        setFailedId(item.id);
      }
    });
  const decline = (item: IntroductionCfViewV1) =>
    step(async () => {
      setFailedId(null);
      try {
        putRow(await mobileIntroductionsClient().declineApproval(item.id));
        setNote({ zh: '好的，这次不转了。', en: 'Okay, not handing this one over.' });
      } catch {
        setFailedId(item.id);
      }
    });
  const renew = (item: IntroductionCfViewV1) =>
    step(async () => {
      try {
        const result = await mobileIntroductionsClient().renewReceiveLink(item.id);
        putRow(result.introduction);
        if (result.waLink) void Linking.openURL(result.waLink).catch(() => undefined);
        setNote({ zh: '已生成新链接，旧链接不再有效。', en: 'A new link was made; the old one no longer works.' });
      } catch (error) {
        setNote(renewProblem(errorOf(error).status));
      }
    });
  // C-120 (A5-49): a new link stops the old one at once, so ask first, like 「换链接」 on the other pages (QA-7).
  const askRenew = (item: IntroductionCfViewV1): void => {
    const words = twinRelinkConfirmWords(null);
    Alert.alert(t(words.title), t(words.body), [
      { text: t(words.keep), style: 'cancel' },
      { text: t(words.go), style: 'destructive', onPress: () => void renew(item) },
    ]);
  };
  const noticeSent = (item: IntroductionCfViewV1) =>
    step(async () => {
      try {
        putRow(await mobileIntroductionsClient().markNoticeSent(item.id));
        setNote({ zh: '好了。', en: 'Done' });
      } catch {
        setNote({ zh: '没成功。', en: 'Did not work.' });
      }
    });
  const record = (id: string, result: IntroductionResultV1) =>
    step(async () => {
      try {
        const entry = await mobileIntroductionsClient().recordResult(id, result);
        queryClient.setQueryData<IntroductionLedgerV1>(ledgerKey, (book) => (book ? withLedgerEntry(book, entry) : book));
        setNote(recordResultWords(null));
      } catch (error) {
        setNote(recordResultWords(errorOf(error)));
      }
    });
  const mute = (id: string, muted: boolean) =>
    step(async () => {
      try {
        await mobileIntroductionsClient().setMute(id, muted);
        setNote(muteWords(muted, true));
      } catch {
        setNote(muteWords(muted, false));
      }
    });
  const respond = (item: IntroductionCfViewV1, decision: 'accept' | 'decline') =>
    step(async () => {
      try {
        putRow(await mobileIntroductionsClient().respond(item.id, decision));
        setNote({ zh: '好了。', en: 'Done' });
        if (decision === 'accept') await offerAfterAccept(item.id);
      } catch {
        setNote({ zh: '没成功。', en: 'Did not work.' });
      }
    });
  const revealContact = (item: IntroductionCfViewV1) =>
    step(async () => {
      try {
        const view = await mobileIntroductionsClient().contact(item.id);
        setContacts((current) => ({ ...current, [item.id]: view }));
      } catch {
        setNote({ zh: '联系方式已经不可用（客户撤回了，或已过期）。', en: 'The contact is no longer available (the client took it back, or it expired).' });
      }
    });
  const olderStep = (run: () => Promise<void>) =>
    step(async () => {
      try {
        await run();
        setNote({ zh: '好了。', en: 'Done' });
      } catch {
        setNote({ zh: '没成功。', en: 'Did not work.' });
      }
    });

  const cfItems = customerFirst.data ?? [];
  const waiting = cfItems.filter((item) => item.role === 'introducer' && item.status === 'c_consented' && !approved[item.id]);
  const approvedList = Object.values(approved);
  const book = ledger.data ?? null;
  const followUps = book ? book.followUps : [];
  const needById = useMemo(
    () => new Map<string, LedgerNeedHint>(cfItems.map((item) => [item.id, { category: item.needCard.category, region: item.needCard.region }] as const)),
    [cfItems],
  );
  const pairHints = useMemo(() => (book ? ledgerPairHints(book.pairs, needById).map((hint) => (hint ? ledgerPairHintWords(hint) : null)) : []), [book, needById]);
  // As the web list: the rows sent my way always, the ones I started only while I may start one (on the L9 list).
  const mine = cfItems.filter((item) => item.role === 'introduced' || inCohort);
  const olderItems: IntroductionCardV1[] = older.data ?? [];
  const nothingForYou = waiting.length === 0 && approvedList.length === 0 && followUps.length === 0;

  const loading = cohort.isLoading;
  const hidden = !loading && ((cohort.data && !shown) || (cohort.isError && referralBlockHidden(cohort.error)));
  const failed = !loading && cohort.isError && !referralBlockHidden(cohort.error);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}
      testID="twin-referrals"
    >
      <Text style={styles.title} accessibilityRole="header">
        {t({ zh: '转介', en: 'Referrals' })}
      </Text>
      <Text style={styles.muted}>
        {t({ zh: '客户先同意，你再批准，对方接受之后才会看到客户的联系方式。', en: 'The client agrees first, then you approve, and the other person sees the client’s contact only after accepting.' })}
      </Text>
      {loading ? <ActivityIndicator testID="twin-referrals-loading" /> : null}
      {hidden ? (
        <View style={styles.card} testID="twin-referrals-closed">
          <Text style={styles.body}>{t({ zh: '转介现在还没有对你开放。', en: 'Referrals are not open to you yet.' })}</Text>
        </View>
      ) : null}
      {failed ? (
        <View style={styles.card} testID="twin-referrals-failed">
          <Text style={styles.body}>{t({ zh: '暂时读不到。', en: 'Cannot load this right now.' })}</Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void cohort.refetch()} testID="twin-referrals-retry" />
        </View>
      ) : null}

      {shown ? (
        <>
          {/* As the web: 需要你 and the ledger are for an owner on the L9 list; outside it only the rows sent my way show. */}
          {inCohort ? (
            <Text style={styles.cardTitle} accessibilityRole="header" testID="referrals-needs-you">
              {t({ zh: '需要你', en: 'Needs you' })}
            </Text>
          ) : null}
          {customerFirst.isLoading || (inCohort && ledger.isLoading) ? <ActivityIndicator /> : null}
          {inCohort && !customerFirst.isLoading && !ledger.isLoading && nothingForYou ? (
            <Text style={styles.muted} testID="referrals-needs-you-empty">
              {t({ zh: '现在没有要你做的事。', en: 'Nothing for you to do right now.' })}
            </Text>
          ) : null}
          {waiting.map((item) => (
            <ApprovalCard
              key={item.id}
              item={item}
              busy={busy}
              failed={failedId === item.id}
              approved={null}
              onApprove={() => void approve(item)}
              onDecline={() => void decline(item)}
              styles={styles}
              t={t}
            />
          ))}
          {approvedList.map(({ item, result }) => (
            <ApprovalCard key={item.id} item={item} busy={busy} failed={false} approved={result} onApprove={() => undefined} onDecline={() => undefined} styles={styles} t={t} />
          ))}
          {followUps.map((card) => {
            const words = introductionFollowUpWords(card.kind, card.counterpartName ?? t({ zh: '对方', en: 'They' }));
            if (!words) return null;
            return (
              <View key={`${card.kind}:${card.introductionId}`} style={styles.card} testID={`referral-follow-up-${card.kind}`}>
                <Text style={styles.body}>{t(words)}</Text>
                {card.kind === 'client_no_booking' ? <ResultButtons id={card.introductionId} busy={busy} onPick={(id, result) => void record(id, result)} styles={styles} t={t} /> : null}
              </View>
            );
          })}

          {customerFirst.data && (mine.length > 0 || inCohort) ? (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header" testID="referrals-customer-first">
                {t({ zh: '先问客户的转介', en: 'Referrals the client agrees to first' })}
              </Text>
              {mine.length === 0 ? <Text style={styles.muted}>{t({ zh: '现在没有。', en: 'Nothing yet.' })}</Text> : null}
              {mine.map((item) => {
                const introducer = item.role === 'introducer';
                return (
                  <View key={item.id} style={styles.card} testID={`referral-cf-${item.id}`}>
                    <Text style={styles.cardTitle}>{t(customerFirstTitle(item))}</Text>
                    <Text style={styles.body}>{needCardLine(item.needCard, t)}</Text>
                    <Text style={styles.muted}>{item.needCard.note}</Text>
                    <Text style={styles.label} testID={`referral-cf-status-${item.id}`}>
                      {t(CF_STATUS_LABELS[item.status][introducer ? 'introducer' : 'introduced'])}
                    </Text>
                    {introducer && item.status === 'a_approved' && item.b.kind === 'guest' ? (
                      <>
                        <Text style={styles.muted} testID={`referral-cf-notice-${item.id}`}>
                          {t(cfNoticeWords(item.notice))}
                        </Text>
                        <View style={styles.row}>
                          <TwinEveryoneButton
                            styles={styles}
                            label={item.notice === 'sent' ? t({ zh: '重新生成链接', en: 'Make a new link' }) : t({ zh: '重新生成链接并通知', en: 'Make a new link and tell them' })}
                            disabled={busy}
                            onPress={() => askRenew(item)}
                            testID={`referral-cf-renew-${item.id}`}
                          />
                          {item.notice === 'whatsapp_link' ? (
                            <TwinEveryoneButton styles={styles} label={t({ zh: '我已发给他', en: 'I sent it' })} disabled={busy} onPress={() => void noticeSent(item)} testID={`referral-cf-sent-${item.id}`} />
                          ) : null}
                        </View>
                      </>
                    ) : null}
                    {!introducer && TWIN_PRECHAT_ENABLED && item.approvedAt !== null ? <TwinPrechatResponderBlock introductionId={item.id} /> : null}
                    {/* A5-12: a peer with an account answers here, and reads the client's contact only after accepting (the web's list). */}
                    {!introducer && item.status === 'a_approved' ? (
                      <View style={styles.row}>
                        <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '接受', en: 'Accept' })} disabled={busy} onPress={() => void respond(item, 'accept')} testID={`referral-cf-accept-${item.id}`} />
                        <TwinEveryoneButton styles={styles} label={t({ zh: '婉拒', en: 'Decline' })} disabled={busy} onPress={() => void respond(item, 'decline')} testID={`referral-cf-decline-${item.id}`} />
                      </View>
                    ) : null}
                    {!introducer && item.status === 'active' && item.contactAvailable ? (
                      contacts[item.id] ? (
                        <ReferralContact item={item} view={contacts[item.id]} styles={styles} t={t} onCopied={() => setNote({ zh: '已复制这条消息。', en: 'Message copied.' })} />
                      ) : (
                        <TwinEveryoneButton styles={styles} label={t({ zh: '看客户的联系方式', en: 'Show the client’s contact' })} disabled={busy} onPress={() => void revealContact(item)} testID={`referral-cf-contact-${item.id}`} />
                      )
                    ) : null}
                    {/* C-111 #3 ①: right under the row just accepted, not at the foot of a long page. */}
                    {!introducer && buildCards[item.id] ? <BuildCardOffer id={item.id} offer={buildCards[item.id]} styles={styles} t={t} /> : null}
                    {/* A-5 (T-17, T-18): once it started, the receipt, 「我要分成」 and the linked orders, both sides, test mode. */}
                    {item.status === 'active' || item.status === 'closed' ? <ReferralMoneyBlock introductionId={item.id} active={item.status === 'active'} styles={styles} t={t} /> : null}
                  </View>
                );
              })}
              {inCohort ? (
                <TwinEveryoneButton
                  styles={styles}
                  kind="primary"
                  label={t({ zh: '发起一次转介', en: 'Start a referral' })}
                  onPress={() => navigation.navigate('TwinReferralStart')}
                  testID="referrals-start"
                />
              ) : null}
            </>
          ) : null}
          {customerFirst.isError && !referralBlockHidden(customerFirst.error) ? (
            <View style={styles.card}>
              <Text style={styles.body}>{t({ zh: '暂时读不到。', en: 'Cannot load this right now.' })}</Text>
              <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void customerFirst.refetch()} />
            </View>
          ) : null}

          {inCohort && (book || (ledger.isError && !referralBlockHidden(ledger.error))) ? (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header" testID="referrals-ledger">
                {t({ zh: '转介账', en: 'Referral ledger' })}
              </Text>
              <Text style={styles.muted}>
                {t({ zh: '你和对方看到的是同一本账：只记状态和结果，不记客户的信息。', en: 'You and they see the same book. It holds statuses and results only, never client details.' })}
              </Text>
              {ledger.isError ? (
                <View style={styles.card}>
                  <Text style={styles.body}>{t({ zh: '暂时读不到。', en: 'Cannot load this right now.' })}</Text>
                  <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void ledger.refetch()} />
                </View>
              ) : null}
              {book && book.pairs.length === 0 ? (
                <Text style={styles.body} testID="referrals-ledger-empty">
                  {t({ zh: '还没有转介记录。转介成功后会记在这里，对方也看得到。', en: 'No referrals yet. Once one goes through it is recorded here, and they can see it too.' })}
                </Text>
              ) : null}
              {book?.pairs.map((pair, index) => (
                <View key={`${index}:${pair.counterpartName ?? ''}`} style={styles.card} testID="referrals-ledger-pair">
                  <Text style={styles.cardTitle}>{pair.counterpartName ?? t({ zh: '一位同行', en: 'A peer' })}</Text>
                  {pairHints[index] ? <Text style={styles.label}>{t(pairHints[index] as Words)}</Text> : null}
                  <Text style={styles.body}>{t(ledgerPairFacts(pair))}</Text>
                  {pair.entries.map((entry) => (
                    <View key={entry.id} style={styles.item} testID={`referrals-ledger-entry-${entry.id}`}>
                      <Text style={styles.body}>
                        {entry.direction === 'sent' ? t({ zh: '你转给了对方', en: 'You sent this one' }) : t({ zh: '对方转给了你', en: 'They sent this one' })}
                        {' · '}
                        {t(introductionStatusLabel(entry.direction, entry.status))} · {t({ zh: '更新于', en: 'Updated' })} {entry.updatedAt.slice(0, 10)}
                      </Text>
                      {entry.myResult ? (
                        <Text style={styles.body} testID={`referrals-ledger-mine-${entry.id}`}>
                          {t({ zh: `你记的：${t(INTRODUCTION_RESULT_LABELS[entry.myResult])}`, en: `You recorded: ${t(INTRODUCTION_RESULT_LABELS[entry.myResult])}` })}
                        </Text>
                      ) : null}
                      {entry.canRecordResult ? (
                        <>
                          <Text style={styles.body}>{t({ zh: '记下结果：', en: 'Record the result:' })}</Text>
                          <ResultButtons id={entry.id} busy={busy} onPick={(id, result) => void record(id, result)} styles={styles} t={t} />
                        </>
                      ) : null}
                      {entry.theirResult ? (
                        <Text style={styles.body}>{t({ zh: `对方记的：${t(INTRODUCTION_RESULT_LABELS[entry.theirResult])}`, en: `They recorded: ${t(INTRODUCTION_RESULT_LABELS[entry.theirResult])}` })}</Text>
                      ) : entry.myResult ? (
                        <Text style={styles.muted} testID={`referrals-ledger-theirs-none-${entry.id}`}>
                          {t({ zh: '对方还没记。', en: 'They have not recorded one yet.' })}
                        </Text>
                      ) : null}
                      {entry.direction === 'received' ? (
                        <>
                          <TwinEveryoneButton
                            styles={styles}
                            label={entry.muted ? t({ zh: '恢复这位的转介提醒', en: 'Turn their referral alerts back on' }) : t({ zh: '不再提醒这位的转介', en: 'Stop referral alerts from them' })}
                            disabled={busy}
                            onPress={() => void mute(entry.id, !entry.muted)}
                            testID={`referrals-ledger-mute-${entry.id}`}
                          />
                          <Text style={styles.muted}>{t({ zh: '静音只影响提醒；对方不会知道。', en: 'Muting only stops alerts. They are not told.' })}</Text>
                        </>
                      ) : null}
                    </View>
                  ))}
                </View>
              ))}
            </>
          ) : null}

          {olderItems.length > 0 ? (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header" testID="referrals-older">
                {t({ zh: '其他转介', en: 'Other referrals' })}
              </Text>
              {olderItems.map((item) => (
                <View key={item.id} style={styles.card} testID={`referral-older-${item.id}`}>
                  <Text style={styles.cardTitle}>{t(introductionPartyWords(item))}</Text>
                  <Text style={styles.body}>{introductionPurposeText(item.purpose, t)}</Text>
                  <Text style={styles.label}>
                    {item.shareBps === 0
                      ? t(INTRODUCTION_STATUS_LABELS[item.status])
                      : t({
                          zh: `分成 ${(item.shareBps / 100).toFixed(item.shareBps % 100 === 0 ? 0 : 1)}% · ${t(INTRODUCTION_STATUS_LABELS[item.status])}`,
                          en: `Share ${(item.shareBps / 100).toFixed(item.shareBps % 100 === 0 ? 0 : 1)}% · ${t(INTRODUCTION_STATUS_LABELS[item.status])}`,
                        })}
                  </Text>
                  {item.role === 'introduced' && item.status === 'proposed' ? (
                    <>
                      <Text style={styles.label}>{t({ zh: '档位', en: 'Tier' })}</Text>
                      <View style={styles.row}>
                        {AGENT_PASS_TIER_PRESETS_V1.map((value) => {
                          const words = INTRODUCTION_PRESET_LABELS[value];
                          if (!words) return null;
                          return (
                            <TouchableOpacity
                              key={value}
                              onPress={() => setPreset(value)}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: preset === value, checked: preset === value }}
                              testID={`referral-older-tier-${value}`}
                            >
                              <Text style={[styles.pill, preset === value ? styles.pillOn : null]}>{t(words)}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      <View style={styles.row}>
                        <TwinEveryoneButton
                          styles={styles}
                          kind="primary"
                          label={t({ zh: '接受', en: 'Accept' })}
                          disabled={busy}
                          onPress={() =>
                            void olderStep(async () => {
                              await mobileIntroductionsClient().decide(item.id, 'accept', preset);
                              await offerAfterAccept(item.id);
                            })
                          }
                          testID={`referral-older-accept-${item.id}`}
                        />
                        <TwinEveryoneButton
                          styles={styles}
                          label={t({ zh: '拒绝', en: 'Decline' })}
                          disabled={busy}
                          onPress={() => void olderStep(() => mobileIntroductionsClient().decide(item.id, 'decline'))}
                          testID={`referral-older-decline-${item.id}`}
                        />
                      </View>
                    </>
                  ) : null}
                  {item.role === 'invited' && item.status === 'b_accepted' ? (
                    <TwinEveryoneButton
                      styles={styles}
                      kind="primary"
                      label={t({ zh: '确认这次转介', en: 'Confirm this referral' })}
                      disabled={busy}
                      onPress={() => void olderStep(() => mobileIntroductionsClient().confirmAccount(item.id))}
                      testID={`referral-older-confirm-${item.id}`}
                    />
                  ) : null}
                  {buildCards[item.id] ? <BuildCardOffer id={item.id} offer={buildCards[item.id]} styles={styles} t={t} /> : null}
                  {/* A-5: as the web's L9OrdersPanel, for the introducer and the introduced once it started. */}
                  {item.role !== 'invited' && (item.status === 'active' || item.status === 'closed') ? (
                    <ReferralMoneyBlock introductionId={item.id} active={item.status === 'active'} styles={styles} t={t} />
                  ) : null}
                  {item.role !== 'invited' && item.status === 'active' ? (
                    <TwinEveryoneButton
                      styles={styles}
                      label={t({ zh: '结束转介', en: 'End referral' })}
                      disabled={busy}
                      onPress={() => void olderStep(() => mobileIntroductionsClient().close(item.id))}
                      testID={`referral-older-close-${item.id}`}
                    />
                  ) : null}
                  {book && item.role === 'introduced' ? (
                    <>
                      <TwinEveryoneButton
                        styles={styles}
                        label={t({ zh: '不再提醒这位的转介', en: 'Stop referral alerts from them' })}
                        disabled={busy}
                        onPress={() => void mute(item.id, true)}
                        testID={`referral-older-mute-${item.id}`}
                      />
                      <Text style={styles.muted}>{t({ zh: '静音只影响提醒；对方不会知道。', en: 'Muting only stops alerts. They are not told.' })}</Text>
                    </>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          {!inCohort && recipient.data && recipient.data.length > 0 ? (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header" testID="referrals-recipient">
                {t({ zh: '你接受的转介', en: 'Referrals you accepted' })}
              </Text>
              <Text style={styles.muted}>
                {t({ zh: '约上了还是没约上，记一下就好。转给你的人也看得到你记的结果。', en: 'Booked or not, just note it. The person who sent this to you can see the result you record.' })}
              </Text>
              {recipient.data.map((row) => (
                <View key={row.id} style={styles.card} testID={`referral-recipient-${row.id}`}>
                  <Text style={styles.cardTitle}>{t({ zh: `你在 ${row.acceptedAt.slice(0, 10)} 接受了一次转介`, en: `You accepted a referral on ${row.acceptedAt.slice(0, 10)}` })}</Text>
                  <Text style={styles.label}>{t(introductionStatusLabel('received', row.status))}</Text>
                  {row.myResult ? (
                    <Text style={styles.body}>{t({ zh: `你记的：${t(INTRODUCTION_RESULT_LABELS[row.myResult])}`, en: `You recorded: ${t(INTRODUCTION_RESULT_LABELS[row.myResult])}` })}</Text>
                  ) : null}
                  {row.canRecordResult ? (
                    <>
                      <Text style={styles.body}>{t({ zh: '记下结果：', en: 'Record the result:' })}</Text>
                      <ResultButtons id={row.id} busy={busy} onPick={(id, result) => void record(id, result)} styles={styles} t={t} />
                    </>
                  ) : null}
                </View>
              ))}
            </>
          ) : null}

          {note ? (
            <Text style={styles.ok} accessibilityLiveRegion="polite" testID="referrals-note">
              {t(note)}
            </Text>
          ) : null}

          {inCohort ? (
            <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('TwinPeers')} accessibilityRole="button" testID="referrals-open-peers">
              <Text style={styles.cardTitle}>{t({ zh: '信得过的同行', en: 'Trusted peers' })}</Text>
              <Text style={styles.muted}>{t({ zh: '名单 · 转介设置 · 你的分身想转介的客户 · 给同行写一条转介消息', en: 'Your list · referral settings · clients your twin would pass on · a message to a peer' })}</Text>
            </TouchableOpacity>
          ) : null}
          {inCohort && TWIN_PRECHAT_ENABLED ? (
            <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('TwinPrechatSettings')} accessibilityRole="button" testID="referrals-open-prechat">
              <Text style={styles.cardTitle}>{t({ zh: '分身先聊', en: 'Twins talk first' })}</Text>
              <Text style={styles.muted}>{t({ zh: '客户同意以后、你批准之前，两边的分身先对一轮', en: 'After the client agrees and before you approve, the two twins check first' })}</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.muted}>
            {t({ zh: '客户同意、同行接受和客户看进度的页面在网页上，链接发给对方就能打开。', en: 'The client’s consent page, the peer’s answer and the client’s progress page are on the web; the links you send open there.' })}
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}
