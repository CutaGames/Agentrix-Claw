/**
 * 转介 → 发起一次转介 (A5): the web's start form (`CustomerFirstIntroductions`) on the phone. The owner writes what the client
 * needs (kind, area, when, one line) and whom it goes to; the answer is the client's consent link, shown this once, which
 * the owner copies, shares or sends on WhatsApp. The client then opens it on the web, leaves a contact and agrees.
 * A licensed-trade account (`/l9/regulated/me`) can only pick an agreed entry of its own peer list
 * (`POST /peers/:id/introduce`); the server reads that person's name and contact from the entry.
 * W-38: the one line is checked with the shared rule first and the page names the words it stopped at.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Share, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { getRandomBytes } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useThemedStyles } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { useAgentPassport } from '../../hooks/useAgentPassport';
import {
  INTRODUCTION_NEED_CATEGORIES_V1,
  INTRODUCTION_NEED_REGIONS_V1,
  INTRODUCTION_NEED_WINDOWS_V1,
  normalizeIntroductionContactV1,
  type IntroductionContactKindV1,
  type IntroductionNeedCategoryV1,
  type IntroductionNeedRegionV1,
  type IntroductionNeedWindowV1,
} from '../../../shared/types/introduction';
import { IntroductionsError, newGuestRef } from '../../services/introductions';
import { mobileIntroductionsClient } from '../../services/introductionsSession';
import { NEED_CATEGORY_LABELS, NEED_REGION_LABELS, NEED_WINDOW_LABELS, type Words } from '../../services/introductionWords';
import { NEED_NOTE_MAX, PEER_LISTED_ONLY, PEER_ONLY, needNoteProblem, peerContactProblem, startProblem, whatsappShareUrl, withCustomerFirstRow } from '../../services/referralSteps';
import { TwinFormFrame } from './TwinFormFrame';
import { TwinEveryoneButton, makeTwinEveryoneStyles, type TwinEveryoneStyles } from './TwinEveryoneParts';
import { REFERRALS_KEY, referralKeys, useSignedInUserId } from './referralQueries';

function Choices<K extends string>({
  values,
  labels,
  selected,
  onPick,
  styles,
  t,
  testID,
}: {
  values: readonly K[];
  labels: Record<K, Words>;
  selected: K | null;
  onPick: (value: K) => void;
  styles: TwinEveryoneStyles;
  t: (words: Words) => string;
  testID: string;
}) {
  return (
    <View style={styles.row}>
      {values.map((value) => (
        <TouchableOpacity
          key={value}
          onPress={() => onPick(value)}
          accessibilityRole="radio"
          accessibilityState={{ selected: selected === value, checked: selected === value }}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          testID={`${testID}-${value}`}
        >
          <Text style={[styles.pill, selected === value ? styles.pillOn : null]}>{t(labels[value])}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function TwinReferralStartScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  // The referral names the owner's Agent by its external id, as the web does (agentUniqueId).
  const passport = useAgentPassport(agentAccountId || undefined);
  const agentRef = passport.state.kind === 'ready' ? passport.state.data.agentRef : null;

  const regulated = useQuery({
    queryKey: [...referralKeys.regulated, userId],
    queryFn: () => mobileIntroductionsClient().regulated(),
    enabled: !!userId,
    retry: 0,
    staleTime: 5 * 60_000,
  });
  // A licensed-trade account may only refer to an agreed entry of its list (L9.2 G7a).
  const licensed = regulated.data === true;
  const peers = useQuery({
    queryKey: [...referralKeys.peers, userId],
    queryFn: () => mobileIntroductionsClient().peers(),
    enabled: !!userId,
    retry: 0,
  });
  const listed = (peers.data ?? []).filter((entry) => entry.status === 'listed');
  // A5-14: anyone else may also pick an agreed peer (POST /peers/:id/introduce takes any owner's list): a peer who linked the
  // invitation to their account then gets it in their own App. 「另填一位」 is the web's typed form.
  const [typed, setTyped] = useState(false);
  const fromPeerList = licensed || (!typed && listed.length > 0);

  const [category, setCategory] = useState<IntroductionNeedCategoryV1>('education');
  const [region, setRegion] = useState<IntroductionNeedRegionV1>('sg_central');
  const [window_, setWindow] = useState<IntroductionNeedWindowV1>('this_week');
  const [note, setNote] = useState('');
  const [peerName, setPeerName] = useState('');
  const [peerKind, setPeerKind] = useState<IntroductionContactKindV1>('phone');
  const [peerContact, setPeerContact] = useState('');
  const [peerId, setPeerId] = useState<string | null>(null);
  const [problem, setProblem] = useState<Words | null>(null);
  const [busy, setBusy] = useState(false);
  const [consentUrl, setConsentUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const chosenPeer = peerId ?? listed[0]?.id ?? null;

  const submit = async () => {
    if (busy) return;
    setProblem(null);
    const trimmed = note.trim();
    // Money words are refused for a licensed-trade account only, as the server does.
    const noteProblem = needNoteProblem(trimmed, { peerList: licensed });
    if (noteProblem) return setProblem(noteProblem);
    const needCard = { category, region, window: window_, note: trimmed };
    if (fromPeerList) {
      if (!chosenPeer) return setProblem(licensed ? PEER_ONLY : PEER_LISTED_ONLY);
    } else {
      if (!agentRef) return setProblem({ zh: '找不到你的分身，请稍后再试。', en: 'Your twin was not found. Please try again in a moment.' });
      const contact = normalizeIntroductionContactV1(peerKind, peerContact);
      if (contact.ok === false) return setProblem(peerContactProblem(contact.reasonCode));
      if (peerName.trim().length === 0) return setProblem({ zh: '请写下对方的名字。', en: 'Please write their name.' });
    }
    setBusy(true);
    try {
      const client = mobileIntroductionsClient();
      if (fromPeerList) {
        const result = await client.introducePeer(chosenPeer as string, needCard);
        setConsentUrl(result.consentUrl);
      } else {
        const contact = normalizeIntroductionContactV1(peerKind, peerContact);
        if (contact.ok === false) return undefined;
        const result = await client.propose({
          agentId: agentRef as string,
          peerName: peerName.trim(),
          peerContact: contact.value,
          needCard,
          guestRef: newGuestRef((bytes) => bytes.set(getRandomBytes(bytes.length))),
        });
        setConsentUrl(result.consentUrl);
        // W-41: the new row is on the referrals page at once, before its list is read again.
        queryClient.setQueryData([...referralKeys.customerFirst, userId], (current: Parameters<typeof withCustomerFirstRow>[0]) => withCustomerFirstRow(current, result.introduction));
      }
      setNote('');
      setPeerName('');
      setPeerContact('');
      void queryClient.invalidateQueries({ queryKey: REFERRALS_KEY });
    } catch (error) {
      setProblem(startProblem(error instanceof IntroductionsError ? error : new IntroductionsError('unavailable'), fromPeerList, licensed));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const copy = async (url: string) => {
    try {
      await Clipboard.setStringAsync(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (consentUrl) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]} testID="referral-start-done">
        <Text style={styles.title} accessibilityRole="header">
          {t({ zh: '给客户的链接', en: 'The link for the client' })}
        </Text>
        <Text style={styles.body}>
          {t({ zh: '把这个链接发给客户。链接只显示这一次，客户打开后自己填联系方式并同意。', en: 'Send this link to the client. It is shown only this once; the client opens it, types a contact and agrees.' })}
        </Text>
        <Text style={styles.linkBox} selectable testID="referral-start-link">
          {consentUrl}
        </Text>
        <View style={styles.row}>
          <TwinEveryoneButton styles={styles} kind="primary" label={copied ? t({ zh: '已复制', en: 'Copied' }) : t({ zh: '复制链接', en: 'Copy the link' })} onPress={() => void copy(consentUrl)} testID="referral-start-copy" />
          <TwinEveryoneButton
            styles={styles}
            label={t({ zh: '用 WhatsApp 发给客户', en: 'Send it on WhatsApp' })}
            onPress={() => void Linking.openURL(whatsappShareUrl(consentUrl)).catch(() => undefined)}
            testID="referral-start-wa"
          />
          <TwinEveryoneButton styles={styles} label={t({ zh: '分享', en: 'Share' })} onPress={() => void Share.share({ message: consentUrl }).catch(() => undefined)} testID="referral-start-share" />
        </View>
        <TwinEveryoneButton
          styles={styles}
          label={t({ zh: '我已保存', en: 'I have saved it' })}
          onPress={() => {
            setConsentUrl(null);
            setCopied(false);
          }}
          testID="referral-start-saved"
        />
        <Text style={styles.muted}>
          {t({ zh: '客户同意以后，「转介 → 需要你」里会出现「有一个转介等你批准」。', en: 'Once the client agrees, “A referral is waiting for your approval” shows under Referrals → Needs you.' })}
        </Text>
      </ScrollView>
    );
  }

  return (
    <TwinFormFrame style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]} testID="referral-start">
      <Text style={styles.title} accessibilityRole="header">
        {licensed ? t({ zh: '从你的同行名单里选', en: 'Choose from your peer list' }) : t({ zh: '发起一次转介', en: 'Start a referral' })}
      </Text>
      <Text style={styles.muted}>
        {t({ zh: '客户先同意，你再批准，对方接受之后才会看到客户的联系方式。', en: 'The client agrees first, then you approve, and the other person sees the client’s contact only after accepting.' })}
      </Text>
      {regulated.isLoading ? <ActivityIndicator /> : null}
      {!licensed && regulated.data !== undefined && listed.length > 0 ? (
        <View style={styles.row} testID="referral-start-who-kind">
          <TouchableOpacity onPress={() => setTyped(false)} accessibilityRole="radio" accessibilityState={{ selected: !typed, checked: !typed }} testID="referral-start-from-list">
            <Text style={[styles.pill, !typed ? styles.pillOn : null]}>{t({ zh: '从你的同行名单里选', en: 'Choose from your peer list' })}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setTyped(true)} accessibilityRole="radio" accessibilityState={{ selected: typed, checked: typed }} testID="referral-start-typed">
            <Text style={[styles.pill, typed ? styles.pillOn : null]}>{t({ zh: '另填一位', en: 'Someone else' })}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {fromPeerList ? (
        <View style={styles.card}>
          <Text style={styles.muted}>
            {licensed
              ? t({ zh: '只能转给你名单里、对方已同意的经纪。对方的名字和联系方式从名单里读，不用再填。', en: 'You can only refer to an agent on your list who has agreed. Their name and contact come from the list, so there is nothing to type.' })
              : t({ zh: '名单里对方已同意的同行。对方的名字和联系方式从名单里读，不用再填；对方用账号同意过的，转介会直接到他的 App。', en: 'The peers on your list who agreed. Their name and contact come from the list, so there is nothing to type; one who agreed with their account gets it in their own App.' })}
          </Text>
          {peers.isLoading ? <ActivityIndicator /> : null}
          {peers.isError ? <Text style={styles.problem}>{t({ zh: '暂时读不到你的同行名单，请稍后再试。', en: 'Your peer list cannot be read right now. Please try again later.' })}</Text> : null}
          {peers.data && listed.length === 0 ? (
            <Text style={styles.body} testID="referral-start-no-peers">
              {t({ zh: '你的名单里还没有已同意的同行。先在同行名单里邀请对方，对方同意后才能转给他。', en: 'No one on your peer list has agreed yet. Invite them from your peer list first; once they agree you can refer to them.' })}
            </Text>
          ) : null}
          {listed.length > 0 ? (
            <>
              <Text style={styles.label}>{t({ zh: '转给谁', en: 'Who it goes to' })}</Text>
              <View style={styles.row}>
                {listed.map((entry) => (
                  <TouchableOpacity
                    key={entry.id}
                    onPress={() => setPeerId(entry.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: chosenPeer === entry.id, checked: chosenPeer === entry.id }}
                    testID={`referral-start-peer-${entry.id}`}
                  >
                    <Text style={[styles.pill, chosenPeer === entry.id ? styles.pillOn : null]}>{entry.displayName}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.label}>{t({ zh: '客户要什么', en: 'Kind of help' })}</Text>
      <Choices values={INTRODUCTION_NEED_CATEGORIES_V1} labels={NEED_CATEGORY_LABELS} selected={category} onPick={setCategory} styles={styles} t={t} testID="referral-start-category" />
      <Text style={styles.label}>{t({ zh: '地区', en: 'Area' })}</Text>
      <Choices values={INTRODUCTION_NEED_REGIONS_V1} labels={NEED_REGION_LABELS} selected={region} onPick={setRegion} styles={styles} t={t} testID="referral-start-region" />
      <Text style={styles.label}>{t({ zh: '什么时候', en: 'When' })}</Text>
      <Choices values={INTRODUCTION_NEED_WINDOWS_V1} labels={NEED_WINDOW_LABELS} selected={window_} onPick={setWindow} styles={styles} t={t} testID="referral-start-window" />
      <Text style={styles.label}>{t({ zh: `一句话（最多 ${NEED_NOTE_MAX} 字，不要写孩子的姓名和学校）`, en: `In one line (at most ${NEED_NOTE_MAX} characters; no child's name or school)` })}</Text>
      <TextInput
        style={styles.input}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={NEED_NOTE_MAX * 2}
        accessibilityLabel={t({ zh: '一句话', en: 'In one line' })}
        testID="referral-start-note"
      />

      {!fromPeerList && regulated.data !== undefined && !peers.isLoading ? (
        <>
          <Text style={styles.label}>{t({ zh: '转给谁（对方的名字）', en: 'Who it goes to (their name)' })}</Text>
          <TextInput style={styles.inputLine} value={peerName} onChangeText={setPeerName} maxLength={100} testID="referral-start-peer-name" />
          <Text style={styles.label}>{t({ zh: '怎么通知对方', en: 'How to tell them' })}</Text>
          <View style={styles.row}>
            <TouchableOpacity onPress={() => setPeerKind('phone')} accessibilityRole="radio" accessibilityState={{ selected: peerKind === 'phone', checked: peerKind === 'phone' }} testID="referral-start-kind-phone">
              <Text style={[styles.pill, peerKind === 'phone' ? styles.pillOn : null]}>{t({ zh: 'WhatsApp（你自己点发送）', en: 'WhatsApp (you press send)' })}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPeerKind('email')} accessibilityRole="radio" accessibilityState={{ selected: peerKind === 'email', checked: peerKind === 'email' }} testID="referral-start-kind-email">
              <Text style={[styles.pill, peerKind === 'email' ? styles.pillOn : null]}>{t({ zh: '邮件（系统发）', en: 'E-mail (the system sends it)' })}</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.inputLine}
            value={peerContact}
            onChangeText={setPeerContact}
            placeholder={peerKind === 'phone' ? '+65 9123 4567' : 'name@example.com'}
            keyboardType={peerKind === 'phone' ? 'phone-pad' : 'email-address'}
            autoCapitalize="none"
            accessibilityLabel={peerKind === 'phone' ? t({ zh: '对方的手机号', en: 'Their phone number' }) : t({ zh: '对方的邮箱', en: 'Their e-mail address' })}
            testID="referral-start-peer-contact"
          />
        </>
      ) : null}

      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite" testID="referral-start-problem">
          {t(problem)}
        </Text>
      ) : null}
      <View style={styles.row}>
        <TwinEveryoneButton
          styles={styles}
          kind="primary"
          label={t({ zh: '生成给客户的链接', en: 'Make the link for the client' })}
          // The owner's Agent id comes from the passport read; until it is in, there is nothing to start with.
          disabled={busy || regulated.isLoading || (fromPeerList ? listed.length === 0 : passport.state.kind === 'unknown' || (!licensed && peers.isLoading))}
          onPress={() => void submit()}
          testID="referral-start-submit"
        />
        {busy ? <ActivityIndicator /> : null}
      </View>
    </TwinFormFrame>
  );
}
