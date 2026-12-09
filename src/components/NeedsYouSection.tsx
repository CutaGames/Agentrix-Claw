/**
 * NeedsYouSection — the top of the M0 home 需要你 (needsYou.ts; behind EXPO_PUBLIC_MOBILE_M0=1). One card per decision,
 * every action done here: approve or reject a payment (SpendApprovalCard, with its own step-up), give another Agent's
 * sender a tier, copy a follow-up draft, mark a goal done. The 事项 list (computer approvals, twin review) stays below
 * it on the same screen. A source that is closed or failed shows nothing; the rest still shows.
 * M-28: the requests are the passport's read (AGENT_REQUESTS_QUERY_KEY), so a tier given in either place takes the
 * card away in both, and only the undecided ones are cards.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AgentCollaborationAudienceV1 } from '../../shared/types/agent-collaboration';
import { ownerFollowUpIntroductionWordsV1 } from '../../shared/types/owner-goals';
import { getApiConfig } from '../services/api';
import { mobileV6HttpTransport } from '../services/mobileV6Runtime';
import {
  AGENT_COLLABORATION_ENABLED,
  AGENT_COLLABORATION_FAILURE_COPY,
  AGENT_COLLABORATION_KIND_COPY,
  AGENT_COLLABORATION_TIER_CHOICES,
  AgentCollaborationError,
  agentCollaborationVerificationCopy,
  agentTierDoneWords,
  createMobileAgentCollaborationClient,
} from '../services/agentCollaboration';
import { OWNER_FOLLOW_UPS_ENABLED, createMobileOwnerGoalsClient, ownerFollowUpCopy } from '../services/ownerGoals';
import { SPEND_APPROVAL_CARD_ENABLED } from '../services/spendApproval';
import {
  NEEDS_YOU_QUERY_KEY,
  buildNeedsYou,
  leadNoReplyLine,
  needsYouHeadline,
  needsYouNewLine,
  needsYouSummary,
  readPendingSpendApprovals,
  undecidedAgentRequests,
  type NeedsYouCardV0,
} from '../services/needsYou';
import { TWIN_BACK_TO_NEEDS_YOU } from '../navigation/four-zone/twinBackTo';
import { INTRODUCTIONS_ENABLED } from '../services/introductions';
import { AGENT_REQUESTS_QUERY_KEY, readAgentRequests } from './AgentRequestsCard';
import { AgentTierChoice } from './AgentTierChoice';
import { SpendApprovalCard } from './SpendApprovalCard';
import { useAgentRequestsStore } from '../stores/agentRequestsStore';
import { useAuthStore } from '../stores/authStore';
import { useI18n } from '../stores/i18nStore';
import { needsYouNewPartsFor, useNeedsYouNewStore } from '../stores/needsYouNewStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';

const base = () => getApiConfig().baseUrl || 'https://api.agentrix.top/api';
const token = () => getApiConfig().token || useAuthStore.getState().token;
const deps = () => ({ transport: mobileV6HttpTransport, baseUrl: base(), token });

async function quiet<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

export function NeedsYouSection(props: { onRequestsLayout?: (y: number) => void }) {
  const { language } = useI18n();
  const lang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState('');
  // Shown with the line said after a tier is given here: the passport's requests are where a tier can be changed.
  const [changeTier, setChangeTier] = useState(false);
  const kept = useAgentRequestsStore((state) => state.keptStranger);
  const keepStranger = useAgentRequestsStore((state) => state.keepStranger);

  const query = useQuery({
    queryKey: NEEDS_YOU_QUERY_KEY,
    queryFn: async () => {
      const goals = createMobileOwnerGoalsClient(deps());
      const [approvals, followUps, goalList] = await Promise.all([
        SPEND_APPROVAL_CARD_ENABLED ? readPendingSpendApprovals({ ...deps(), token: token() }, Date.now()) : Promise.resolve(null),
        OWNER_FOLLOW_UPS_ENABLED ? quiet(() => goals.followUps()) : Promise.resolve(null),
        quiet(() => goals.list()),
      ]);
      return { approvals, followUps, goals: goalList };
    },
    retry: 0,
    staleTime: 15_000,
  });
  const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0 });
  const undecided = requests.data ? undecidedAgentRequests(requests.data.requests, requests.data.relationships, kept) : null;
  const cards = buildNeedsYou(
    { approvals: query.data?.approvals ?? null, requests: undecided, followUps: query.data?.followUps ?? null, goals: query.data?.goals ?? null, matters: null },
    Date.now(),
  );
  const firstRequest = cards.find((card) => card.kind === 'agent_request')?.key;

  const act = async (action: () => Promise<unknown>, done: string) => {
    setChangeTier(false);
    try {
      await action();
      setNotice(done);
    } catch {
      setNotice(lang === 'zh' ? '没成功，请稍后再试。' : 'That did not work. Please try again.');
    }
    await queryClient.invalidateQueries({ queryKey: NEEDS_YOU_QUERY_KEY });
  };

  // Leaving a sender a stranger writes nothing on the server, so this phone remembers it (agentRequestsStore).
  const decide = async (card: NeedsYouCardV0, choice: AgentCollaborationAudienceV1) => {
    const request = card.request!;
    setChangeTier(false);
    if (choice === 'stranger') {
      keepStranger(request.receiptId);
    } else {
      try {
        await createMobileAgentCollaborationClient(deps()).setTier(request.identity, choice);
      } catch (error) {
        setNotice(AGENT_COLLABORATION_FAILURE_COPY[error instanceof AgentCollaborationError ? error.failure : 'unavailable'][lang]);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: AGENT_REQUESTS_QUERY_KEY });
    }
    setNotice(agentTierDoneWords(request.counterpartName, choice)[lang]);
    setChangeTier(AGENT_COLLABORATION_ENABLED);
  };
  const openRequests = () =>
    navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinPassport', params: { focus: 'requests', back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } });

  // T7 r1 (10-16): with nothing to decide this said so in an inverted near-black banner, right above the 待我处理
  // list's own empty line. Now an empty answer shows nothing here (the list below says it once), loading is a quiet
  // line, and a real count is a calm card.
  const summary = query.isLoading ? null : cards.length > 0 ? needsYouSummary(cards, lang) : null;
  // C-103 #4 (A5-19 甲): then what the tab's number counts, kind by kind (「另有 N 件新的：…」), so the two numbers agree.
  const userId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const newParts = useNeedsYouNewStore((state) => needsYouNewPartsFor(state, userId));
  const shown = query.isLoading ? null : needsYouHeadline(summary, needsYouNewLine(newParts, lang, summary !== null), lang);
  return (
    <View style={styles.wrap} testID="needs-you">
      {query.isLoading ? (
        <Text style={styles.checking} testID="needs-you-checking">{lang === 'zh' ? '正在看有什么要你管…' : 'Checking what needs you…'}</Text>
      ) : null}
      {shown ? (
        <View style={styles.summary} testID="needs-you-summary">
          <Text style={styles.summaryText}>{shown}</Text>
        </View>
      ) : null}
      {cards.map((card) => {
        if (card.kind === 'spend_approval' && card.spend) {
          return <SpendApprovalCard key={card.key} approvalRef={card.id} initial={card.spend} testID="needs-you-approval" />;
        }
        return (
          <View
            key={card.key}
            style={styles.card}
            onLayout={card.key === firstRequest && props.onRequestsLayout ? (event) => props.onRequestsLayout?.(event.nativeEvent.layout.y) : undefined}
            testID={`needs-you-${card.kind}`}
          >
            <Text style={[styles.kind, KIND_COLOR[card.kind] ? { color: KIND_COLOR[card.kind] } : null]}>{KIND_LABEL[card.kind][lang]}</Text>
            {card.kind === 'agent_request' && card.request ? (
              <>
                <Text style={styles.title} selectable>{card.title}</Text>
                <Text style={styles.detail}>
                  {`${AGENT_COLLABORATION_KIND_COPY[card.request.kind][lang]} · ${agentCollaborationVerificationCopy(card.request)[lang]}`}
                  {card.request.proposedStartAt ? ` · ${new Date(card.request.proposedStartAt).toLocaleString()}` : ''}
                </Text>
                <Text style={styles.detail}>
                  {lang === 'zh'
                    ? '现在当陌生人对待：只能提问。定个档，对方才能约时间、发定金意向或文件。'
                    : 'Treated as a stranger for now: questions only. Give a tier to allow bookings, deposit intents or files.'}
                </Text>
                <AgentTierChoice
                  choices={AGENT_COLLABORATION_TIER_CHOICES}
                  current={null}
                  lang={lang}
                  onConfirm={(choice) => void decide(card, choice)}
                  testID={`needs-you-tier-${card.id}`}
                />
              </>
            ) : card.kind === 'goal_check_in' ? (
              <>
                <Text style={styles.title}>{card.title}</Text>
                <View style={styles.actions}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => void act(() => createMobileOwnerGoalsClient(deps()).update(card.id, { status: 'done' }), lang === 'zh' ? '已标为完成。' : 'Marked done.')}
                  >
                    <Text style={styles.primary}>{lang === 'zh' ? '标为完成' : 'Mark done'}</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.title} selectable>
                  {card.kind === 'lead_no_reply' ? leadNoReplyLine(card.title, lang) : followUpLine(card, lang)}
                </Text>
                {card.kind === 'lead_no_reply' ? (
                  // C-98 #2: like the web's 「去线索」, the lead itself is one tap away; back comes to 需要你.
                  <View style={styles.actions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinLeads', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } })}
                      testID={`needs-you-leads-${card.id}`}
                    >
                      <Text style={styles.primary}>{lang === 'zh' ? '去线索' : 'Open leads'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {card.kind === 'booking_soon' ? (
                  // O-24: the booking opens 收到的预约 on the phone (read only); back comes to 需要你.
                  // o16 review LOW-4 (coord): not on 「定金没付」: bookings with a deposit are not in that list (the server has no
                  // owner-side list of them), so the button could only ever say 「不在列表里」. The card's words stay.
                  <View style={styles.actions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinBookings', params: { ref: card.id, back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } })}
                      testID={`needs-you-bookings-${card.id}`}
                    >
                      <Text style={styles.primary}>{lang === 'zh' ? '看预约' : 'Open bookings'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {INTRODUCTIONS_ENABLED && (card.kind === 'b_no_reply' || card.kind === 'client_no_booking') ? (
                  // A5: the referral follow-ups open 转介, where the result is recorded.
                  <View style={styles.actions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinReferrals', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } })}
                      testID={`needs-you-referrals-${card.id}`}
                    >
                      <Text style={styles.primary}>{lang === 'zh' ? '去转介' : 'Open referrals'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {card.draft ? (
                  <View style={styles.actions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => void Clipboard.setStringAsync(card.draft![lang]).then(() => setNotice(lang === 'zh' ? '已复制跟进草稿。' : 'Follow-up copied.'))}
                    >
                      <Text style={styles.primary}>{lang === 'zh' ? '复制跟进草稿' : 'Copy follow-up'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            )}
          </View>
        );
      })}
      {notice ? (
        <View style={styles.noticeRow}>
          <Text style={styles.notice} accessibilityLiveRegion="polite" testID="needs-you-notice">{notice}</Text>
          {changeTier ? (
            <TouchableOpacity accessibilityRole="button" onPress={openRequests} style={styles.noticeButton} testID="needs-you-tier-change">
              <Text style={styles.primary}>{lang === 'zh' ? '改' : 'Change'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function followUpLine(card: NeedsYouCardV0, lang: 'zh' | 'en'): string {
  if (card.kind === 'b_no_reply' || card.kind === 'client_no_booking') return ownerFollowUpIntroductionWordsV1(card.kind)[lang];
  if (card.kind !== 'booking_soon' && card.kind !== 'deposit_unpaid') return card.title;
  const at = card.at ?? card.title;
  return ownerFollowUpCopy({ cardId: card.key, kind: card.kind, refId: card.id, agentAccountId: '', dueAt: at, startsAt: at }, (iso) => new Date(iso).toLocaleString())[lang];
}

const KIND_LABEL: Record<NeedsYouCardV0['kind'], { zh: string; en: string }> = {
  spend_approval: { zh: '要你批准', en: 'Needs your approval' },
  agent_request: { zh: '别人的 Agent 发来的', en: "From someone's Agent" },
  lead_no_reply: { zh: '线索两天没回', en: 'Lead waiting two days' },
  deposit_unpaid: { zh: '定金没付', en: 'Deposit not paid' },
  booking_soon: { zh: '24 小时内的预约', en: 'Booking within 24 hours' },
  b_no_reply: { zh: '转介的对方没回复', en: 'Referral not answered' },
  client_no_booking: { zh: '转介的客户还没约', en: 'Referred client has not booked' },
  goal_check_in: { zh: '该复盘了', en: 'Time to check in' },
  computer_approval: { zh: '电脑发来的审批', en: 'From your computer' },
  twin_review: { zh: '分身复核', en: 'Twin review' },
  twin_question: { zh: '分身答不上来的问题', en: 'A question your twin could not answer' },
  twin_lead: { zh: '访客留了联系方式', en: 'A visitor left a contact' },
  twin_huddle: { zh: '约个时间', en: 'Plan a time' },
  twin_ask: { zh: '朋友的问题等你回答', en: "A friend's question for you" },
  twin_series: { zh: '每周固定', en: 'Weekly plan' },
  twin_find: { zh: '帮我找人', en: 'Find someone' },
  twin_fill_invite: { zh: '有人带你去', en: 'A friend would like to bring you' },
  twin_fill: { zh: '约个时间 · 还缺人', en: 'Plan a time · short of people' },
  twin_money: { zh: '约个时间 · 记账单', en: 'Plan a time · bookkeeping sheet' },
  twin_referral: { zh: '转介', en: 'Referral' },
};

const KIND_COLOR: Partial<Record<NeedsYouCardV0['kind'], string>> = {
  agent_request: '#6d4fd8',
  lead_no_reply: '#b45309',
  deposit_unpaid: '#b45309',
  booking_soon: '#15803d',
  b_no_reply: '#b45309',
  client_no_booking: '#b45309',
};

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    wrap: { gap: 10, marginBottom: 4 },
    checking: { color: p.textMuted, fontSize: 13, lineHeight: 19 },
    summary: { backgroundColor: p.card, borderColor: p.accent, borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
    summaryText: { color: p.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    card: { backgroundColor: p.card, borderRadius: 16, padding: 13, gap: 4 },
    kind: { alignSelf: 'flex-start', fontSize: 11, fontWeight: '700', borderRadius: 10, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2, color: p.accent, backgroundColor: p.border },
    title: { color: p.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },
    detail: { color: p.textMuted, fontSize: 12.5, lineHeight: 18 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 },
    primary: { color: p.accent, fontSize: 14, fontWeight: '700' },
    noticeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    notice: { color: p.textMuted, fontSize: 13, flexShrink: 1 },
    noticeButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  });
