/**
 * 转介 → 信得过的同行 (A5): the web's peer block (`PeerListSection`, `PeerForm`, `PeerProposalCards`, `PeerSettingsPanel`,
 * `PeerShadowPanel`) on the phone. The owner adds someone (they get an invitation link, shown once, and must agree on the
 * web first), edits, takes someone off; below are the two referral switches, the drafts the twin made (「发出，等客户同意」
 * / 「不发」, then the client's consent link once) and a draft message to a peer (nothing is sent or stored). Only for an
 * owner on the L9 list; `EXPO_PUBLIC_INTRODUCTIONS=1` builds only.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, Share, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { INTRODUCTION_NEED_CATEGORIES_V1, INTRODUCTION_NEED_REGIONS_V1 } from '../../../shared/types/introduction';
import { TWIN_PEER_LIMITS_V1, TWIN_PEER_PRICE_BANDS_V1, TWIN_PEER_SCHEMA_VERSION_V1, type TwinPeerEntryViewV1, type TwinPeerSettingsV1 } from '../../../shared/types/twin-peer';
import { TWIN_REFERRAL_SHADOW_LIMITS_V1, type PeerShadowDraftV1 } from '../../../shared/types/twin-referral';
import { EMPTY_PEER_FORM, IntroductionsError, buildPeerCreateCommand, peerFormFromEntry, type PeerFormValues, type PeerInviteLinkV1 } from '../../services/introductions';
import { mobileIntroductionsClient } from '../../services/introductionsSession';
import {
  NEED_CATEGORY_LABELS,
  NEED_REGION_LABELS,
  NEED_WINDOW_LABELS,
  PEER_INQUIRY_FIT_LABELS,
  PEER_PRICE_BAND_LABELS,
  peerEntryLines,
  peerFailureWords,
  peerFormProblemWords,
  peerInviteMessage,
  peerStatusLine,
  proposalTitleWords,
  type Words,
} from '../../services/introductionWords';
import { proposalSendWords, whatsappShareUrl } from '../../services/referralSteps';
import { TwinFormFrame } from './TwinFormFrame';
import { TwinEveryoneButton, TwinEveryoneCheck, makeTwinEveryoneStyles, type TwinEveryoneStyles } from './TwinEveryoneParts';
import { REFERRALS_KEY, referralBlockHidden, referralKeys, useReferralCohort, useSignedInUserId } from './referralQueries';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';

type T = (words: Words) => string;
type Fit = keyof typeof PEER_INQUIRY_FIT_LABELS;

function toggle<K extends string>(list: K[], value: K, max: number): K[] {
  if (list.includes(value)) return list.filter((item) => item !== value);
  return list.length >= max ? list : [...list, value];
}

function Pill({ on, label, onPress, styles, testID, role = 'checkbox' }: { on: boolean; label: string; onPress: () => void; styles: TwinEveryoneStyles; testID?: string; role?: 'checkbox' | 'radio' }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected: on } : { checked: on }}
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      testID={testID}
    >
      <Text style={[styles.pill, on ? styles.pillOn : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** One entry's form, to add someone or to edit what is said about them (the web's PeerForm). */
function PeerForm({
  mode,
  initial,
  busy,
  onSubmit,
  onCancel,
  styles,
  t,
}: {
  mode: 'add' | 'edit';
  initial: PeerFormValues;
  busy: boolean;
  onSubmit: (values: PeerFormValues) => void;
  onCancel: () => void;
  styles: TwinEveryoneStyles;
  t: T;
}) {
  const [values, setValues] = useState<PeerFormValues>(initial);
  const set = <K extends keyof PeerFormValues>(key: K, value: PeerFormValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  return (
    <View style={styles.card} testID={`peer-form-${mode}`}>
      <Text style={styles.label}>{t({ zh: '名字', en: 'Name' })}</Text>
      <TextInput style={styles.inputLine} value={values.displayName} maxLength={TWIN_PEER_LIMITS_V1.displayNameMax} onChangeText={(text) => set('displayName', text)} testID={`peer-form-${mode}-name`} />
      <Text style={styles.label}>{t({ zh: '擅长的类别（最多 3 个）', en: 'Field (up to 3)' })}</Text>
      <View style={styles.row}>
        {INTRODUCTION_NEED_CATEGORIES_V1.map((value) => (
          <Pill
            key={value}
            on={values.categories.includes(value)}
            label={t(NEED_CATEGORY_LABELS[value])}
            onPress={() => set('categories', toggle(values.categories, value, TWIN_PEER_LIMITS_V1.categoriesMax))}
            styles={styles}
            testID={`peer-form-${mode}-category-${value}`}
          />
        ))}
      </View>
      <Text style={styles.label}>{t({ zh: '科目或细项（用逗号隔开，最多 5 个）', en: 'Subjects or specialities (comma separated, up to 5)' })}</Text>
      <TextInput style={styles.inputLine} value={values.subjectsText} onChangeText={(text) => set('subjectsText', text)} testID={`peer-form-${mode}-subjects`} />
      <Text style={styles.label}>{t({ zh: '服务区域（最多 3 个）', en: 'Area (up to 3)' })}</Text>
      <View style={styles.row}>
        {INTRODUCTION_NEED_REGIONS_V1.map((value) => (
          <Pill
            key={value}
            on={values.regions.includes(value)}
            label={t(NEED_REGION_LABELS[value])}
            onPress={() => set('regions', toggle(values.regions, value, TWIN_PEER_LIMITS_V1.regionsMax))}
            styles={styles}
            testID={`peer-form-${mode}-region-${value}`}
          />
        ))}
      </View>
      <Text style={styles.label}>{t({ zh: '价格档（只有你看得到，不会对访客说）', en: 'Price band (only you see this; it is never said to a visitor)' })}</Text>
      <View style={styles.row}>
        <Pill role="radio" on={values.priceBand === ''} label={t({ zh: '不填', en: 'Not set' })} onPress={() => set('priceBand', '')} styles={styles} />
        {TWIN_PEER_PRICE_BANDS_V1.map((value) => (
          <Pill key={value} role="radio" on={values.priceBand === value} label={t(PEER_PRICE_BAND_LABELS[value])} onPress={() => set('priceBand', value)} styles={styles} />
        ))}
      </View>
      {mode === 'add' ? (
        <>
          <Text style={styles.label}>{t({ zh: '联系方式（可不填）', en: 'Contact (optional)' })}</Text>
          <View style={styles.row}>
            <Pill role="radio" on={values.contactKind === ''} label={t({ zh: '不填', en: 'None' })} onPress={() => set('contactKind', '')} styles={styles} />
            <Pill role="radio" on={values.contactKind === 'email'} label={t({ zh: '邮箱', en: 'Email' })} onPress={() => set('contactKind', 'email')} styles={styles} />
            <Pill role="radio" on={values.contactKind === 'phone'} label={t({ zh: '手机或 WhatsApp', en: 'Phone or WhatsApp' })} onPress={() => set('contactKind', 'phone')} styles={styles} testID="peer-form-add-contact-phone" />
          </View>
          {values.contactKind !== '' ? (
            <>
              <Text style={styles.label}>
                {values.contactKind === 'phone' ? t({ zh: '号码（带国家码，例如 +65 9123 4567）', en: 'Number (with country code, e.g. +65 9123 4567)' }) : t({ zh: '地址', en: 'Address' })}
              </Text>
              <TextInput
                style={styles.inputLine}
                value={values.contactValue}
                onChangeText={(text) => set('contactValue', text)}
                keyboardType={values.contactKind === 'phone' ? 'phone-pad' : 'email-address'}
                autoCapitalize="none"
                testID="peer-form-add-contact"
              />
            </>
          ) : null}
        </>
      ) : (
        <Text style={styles.muted}>
          {t({ zh: '改了名字、类别、科目或区域，对方要重新同意才会再被提到；只改价格档不用。联系方式要改，请移除后重新添加。', en: 'If you change the name, field, subjects or area, they must agree again before they are mentioned; changing only the price band does not. To change a contact, remove the entry and add it again.' })}
        </Text>
      )}
      <View style={styles.row}>
        <TwinEveryoneButton
          styles={styles}
          kind="primary"
          label={mode === 'add' ? t({ zh: '添加并生成邀请链接', en: 'Add and make an invitation link' }) : t({ zh: '保存', en: 'Save' })}
          disabled={busy}
          onPress={() => onSubmit(values)}
          testID={`peer-form-${mode}-submit`}
        />
        <TwinEveryoneButton styles={styles} label={t({ zh: '取消', en: 'Cancel' })} disabled={busy} onPress={onCancel} />
      </View>
    </View>
  );
}

export function TwinPeersScreen() {
  const { t, language } = useI18n();
  const lang: 'zh' | 'en' = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();
  const { pulling, onPull } = useReadAgainOnFocus([REFERRALS_KEY]);
  const cohort = useReferralCohort();
  const inCohort = cohort.data?.inCohort === true;

  const peersKey = [...referralKeys.peers, userId];
  const settingsKey = [...referralKeys.peerSettings, userId];
  const peers = useQuery({ queryKey: peersKey, queryFn: () => mobileIntroductionsClient().peers(), enabled: inCohort, retry: 0 });
  const settings = useQuery({ queryKey: settingsKey, queryFn: () => mobileIntroductionsClient().peerSettings(), enabled: inCohort, retry: 0 });
  const proposals = useQuery({ queryKey: [...referralKeys.proposals, userId], queryFn: () => mobileIntroductionsClient().proposals(), enabled: inCohort, retry: 0 });

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ name: string; link: PeerInviteLinkV1 } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Words | null>(null);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [proposalMessage, setProposalMessage] = useState<Words | null>(null);
  const [consentLink, setConsentLink] = useState<string | null>(null);
  // The draft message to a peer.
  const [inquiry, setInquiry] = useState('');
  const [fit, setFit] = useState<Fit>('full');
  const [draftPeer, setDraftPeer] = useState<string | null>(null);
  const [draft, setDraft] = useState<PeerShadowDraftV1 | null>(null);
  const [draftState, setDraftState] = useState<'idle' | 'working' | 'refused' | 'copied'>('idle');

  const readAll = () => queryClient.invalidateQueries({ queryKey: REFERRALS_KEY });
  const putEntry = (entry: TwinPeerEntryViewV1) =>
    queryClient.setQueryData<TwinPeerEntryViewV1[]>(peersKey, (current) => {
      const list = current ?? [];
      return list.some((item) => item.id === entry.id) ? list.map((item) => (item.id === entry.id ? entry : item)) : [...list, entry];
    });
  const run = async (step: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await step();
    } finally {
      setBusy(false);
      void readAll();
    }
  };
  const failure = (error: unknown) => peerFailureWords(error instanceof IntroductionsError ? error.status : 0);

  const add = (values: PeerFormValues) =>
    run(async () => {
      const built = buildPeerCreateCommand(values);
      if (built.ok === false) return setMessage(peerFormProblemWords(built.reasonCode, built.field));
      try {
        const created = await mobileIntroductionsClient().createPeer(built.value);
        putEntry(created.entry);
        setMessage(null);
        setAdding(false);
        setInvite({ name: created.entry.displayName, link: created.invite });
      } catch (error) {
        setMessage(failure(error));
      }
      return undefined;
    });
  const save = (entry: TwinPeerEntryViewV1, values: PeerFormValues) =>
    run(async () => {
      const built = buildPeerCreateCommand(values);
      if (built.ok === false) return setMessage(peerFormProblemWords(built.reasonCode, built.field));
      const { displayName, categories, subjects, regions, priceBand } = built.value;
      try {
        const saved = await mobileIntroductionsClient().updatePeer(entry.id, { schemaVersion: TWIN_PEER_SCHEMA_VERSION_V1, displayName, categories, subjects, regions, priceBand });
        putEntry(saved);
        setMessage(
          saved.status === 'invited' && entry.status === 'listed'
            ? { zh: '已保存。对方要重新同意，之前才会再被提到；请生成新链接发给对方。', en: 'Saved. They must agree again before they are mentioned; make a new link and send it.' }
            : { zh: '已保存。', en: 'Saved.' },
        );
        setEditing(null);
      } catch (error) {
        setMessage(error instanceof IntroductionsError && error.status === 409 ? { zh: '这一位刚刚撤回了，没有保存。', en: 'They just withdrew. Nothing was saved.' } : failure(error));
      }
      return undefined;
    });
  const newLink = (entry: TwinPeerEntryViewV1) =>
    run(async () => {
      try {
        setInvite({ name: entry.displayName, link: await mobileIntroductionsClient().reissueInvite(entry.id) });
        setMessage(null);
      } catch (error) {
        setMessage(failure(error));
      }
    });
  const remove = (entry: TwinPeerEntryViewV1) =>
    run(async () => {
      setRemoving(null);
      try {
        await mobileIntroductionsClient().removePeer(entry.id);
        queryClient.setQueryData<TwinPeerEntryViewV1[]>(peersKey, (current) => (current ?? []).filter((item) => item.id !== entry.id));
        setMessage({ zh: '已移除。对方不会再被提到，旧链接也失效了。', en: 'Removed. They are no longer mentioned and the old link no longer works.' });
        if (invite && invite.name === entry.displayName) setInvite(null);
      } catch (error) {
        setMessage(failure(error));
      }
    });
  const copy = async (text: string, done: Words) => {
    try {
      await Clipboard.setStringAsync(text);
      setMessage(done);
    } catch {
      setMessage({ zh: '没能复制，请手动选中链接。', en: 'Could not copy. Please select the link by hand.' });
    }
  };
  const changeSettings = (patch: Partial<Pick<TwinPeerSettingsV1, 'referralOfferEnabled' | 'capacityFull'>>) =>
    run(async () => {
      const current = settings.data;
      if (!current) return;
      setSettingsFailed(false);
      try {
        const saved = await mobileIntroductionsClient().savePeerSettings({ referralOfferEnabled: current.referralOfferEnabled, capacityFull: current.capacityFull, ...patch });
        queryClient.setQueryData(settingsKey, saved);
      } catch {
        setSettingsFailed(true);
      }
    });
  const sendProposal = (id: string) =>
    run(async () => {
      try {
        const result = await mobileIntroductionsClient().approveProposal(id);
        setConsentLink(result.consentUrl);
        setProposalMessage(proposalSendWords(result));
      } catch (error) {
        setProposalMessage(proposalSendWords(error instanceof IntroductionsError ? error : new IntroductionsError('unavailable')));
      }
    });
  const dismissProposal = (id: string) =>
    run(async () => {
      try {
        await mobileIntroductionsClient().dismissProposal(id);
        setProposalMessage({ zh: '已丢弃。', en: 'Thrown away.' });
      } catch {
        setProposalMessage({ zh: '没成功，请再试一次。', en: 'Did not work. Please try again.' });
      }
    });

  const visible = (peers.data ?? []).filter((entry) => entry.status !== 'removed');
  const listed = visible.filter((entry) => entry.status === 'listed');
  const makeDraft = async () => {
    const peer = listed.find((entry) => entry.id === draftPeer);
    setDraftState('working');
    setDraft(null);
    try {
      const made = await mobileIntroductionsClient().shadowDraft({ inquiry, inquiryFit: fit, subjects: peer?.subjects ?? [], regions: peer?.regions ?? [], language: lang === 'zh' ? 'zh-CN' : 'en' });
      setDraft(made);
      setDraftState('idle');
    } catch {
      setDraftState('refused');
    }
  };
  const copyDraft = async () => {
    if (!draft) return;
    try {
      await Clipboard.setStringAsync(draft.text);
      setDraftState('copied');
    } catch {
      setDraftState('idle');
    }
  };

  const proposalItems = proposals.data ?? [];
  const hidden = !cohort.isLoading && ((cohort.data && !inCohort) || (cohort.isError && referralBlockHidden(cohort.error)) || (peers.isError && referralBlockHidden(peers.error)));
  const inviteText = invite ? t(peerInviteMessage(invite.link.url)) : '';

  return (
    <TwinFormFrame
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />}
      testID="twin-peers"
    >
      <Text style={styles.title} accessibilityRole="header">
        {t({ zh: '信得过的同行', en: 'Trusted peers' })}
      </Text>
      <Text style={styles.muted}>
        {t({ zh: '你接不了的客户，分身可以向客户提出转给名单里的人。每个人都要先同意；他们随时可以撤回，撤回后立即不再被提到。', en: 'When you cannot take a client, your twin may offer to pass them to someone on this list. Each person must agree first, and can withdraw at any time; from then on they are not mentioned.' })}
      </Text>
      {cohort.isLoading || peers.isLoading ? <ActivityIndicator testID="twin-peers-loading" /> : null}
      {hidden ? (
        <View style={styles.card} testID="twin-peers-closed">
          <Text style={styles.body}>{t({ zh: '同行名单现在还没有对你开放。', en: 'The peer list is not open to you yet.' })}</Text>
        </View>
      ) : null}
      {(cohort.isError && !referralBlockHidden(cohort.error)) || (peers.isError && !referralBlockHidden(peers.error)) ? (
        <View style={styles.card} testID="twin-peers-failed">
          <Text style={styles.body}>{t({ zh: '暂时读不到。', en: 'Cannot load this right now.' })}</Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void (cohort.isError ? cohort.refetch() : peers.refetch())} />
        </View>
      ) : null}

      {invite ? (
        <View style={styles.card} testID="peer-invite-panel">
          <Text style={styles.body}>{t({ zh: `把这个链接发给 ${invite.name}。它只显示这一次。`, en: `Send this link to ${invite.name}. It is shown only once.` })}</Text>
          <Text style={styles.linkBox} selectable testID="peer-invite-link">
            {invite.link.url}
          </Text>
          <View style={styles.row}>
            <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '复制链接', en: 'Copy link' })} onPress={() => void copy(invite.link.url, { zh: '链接已复制。', en: 'Link copied.' })} testID="peer-invite-copy" />
            <TwinEveryoneButton styles={styles} label={t({ zh: '用 WhatsApp 发', en: 'Send on WhatsApp' })} onPress={() => void Linking.openURL(whatsappShareUrl(inviteText)).catch(() => undefined)} testID="peer-invite-wa" />
            <TwinEveryoneButton styles={styles} label={t({ zh: '分享', en: 'Share' })} onPress={() => void Share.share({ message: inviteText }).catch(() => undefined)} testID="peer-invite-share" />
          </View>
          <TwinEveryoneButton styles={styles} label={t({ zh: '我已发出', en: 'I have sent it' })} onPress={() => setInvite(null)} testID="peer-invite-sent" />
        </View>
      ) : null}

      {peers.data ? (
        <>
          {visible.length === 0 && !adding ? <Text style={styles.body}>{t({ zh: '名单是空的。', en: 'Your list is empty.' })}</Text> : null}
          {visible.map((entry) =>
            editing === entry.id ? (
              <PeerForm key={entry.id} mode="edit" initial={peerFormFromEntry(entry)} busy={busy} onSubmit={(values) => void save(entry, values)} onCancel={() => setEditing(null)} styles={styles} t={t} />
            ) : (
              <View key={entry.id} style={styles.card} testID={`peer-item-${entry.id}`}>
                <Text style={styles.cardTitle}>{entry.displayName}</Text>
                {peerEntryLines(entry, lang).map((line) => (
                  <Text key={line} style={styles.body}>
                    {line}
                  </Text>
                ))}
                <Text style={styles.label} testID={`peer-status-${entry.id}`}>
                  {peerStatusLine(entry, lang)}
                </Text>
                <View style={styles.row}>
                  {entry.status === 'invited' ? (
                    <TwinEveryoneButton styles={styles} label={t({ zh: '生成新链接', en: 'Make a new link' })} disabled={busy} onPress={() => void newLink(entry)} testID={`peer-new-link-${entry.id}`} />
                  ) : null}
                  {entry.status === 'invited' || entry.status === 'listed' ? (
                    <TwinEveryoneButton
                      styles={styles}
                      label={t({ zh: '修改', en: 'Edit' })}
                      disabled={busy}
                      onPress={() => {
                        setEditing(entry.id);
                        setAdding(false);
                        setMessage(null);
                      }}
                      testID={`peer-edit-${entry.id}`}
                    />
                  ) : null}
                  {removing === entry.id ? (
                    <>
                      <TwinEveryoneButton styles={styles} kind="danger" label={t({ zh: '确认移除', en: 'Yes, remove' })} disabled={busy} onPress={() => void remove(entry)} testID={`peer-remove-yes-${entry.id}`} />
                      <TwinEveryoneButton styles={styles} label={t({ zh: '不移除', en: 'Keep' })} disabled={busy} onPress={() => setRemoving(null)} />
                    </>
                  ) : (
                    <TwinEveryoneButton styles={styles} label={t({ zh: '移除', en: 'Remove' })} disabled={busy} onPress={() => setRemoving(entry.id)} testID={`peer-remove-${entry.id}`} />
                  )}
                </View>
              </View>
            ),
          )}
          {adding ? (
            <PeerForm
              mode="add"
              initial={EMPTY_PEER_FORM}
              busy={busy}
              onSubmit={(values) => void add(values)}
              onCancel={() => {
                setAdding(false);
                setMessage(null);
              }}
              styles={styles}
              t={t}
            />
          ) : (
            <TwinEveryoneButton
              styles={styles}
              kind="primary"
              label={t({ zh: '添加一位同行', en: 'Add a peer' })}
              disabled={busy}
              onPress={() => {
                setAdding(true);
                setEditing(null);
                setMessage(null);
              }}
              testID="peer-add"
            />
          )}
          {message ? (
            <Text style={styles.ok} accessibilityLiveRegion="polite" testID="peer-message">
              {t(message)}
            </Text>
          ) : null}
        </>
      ) : null}

      {proposalItems.length > 0 || proposalMessage || consentLink ? (
        <View style={styles.card} testID="peer-proposals">
          <Text style={styles.cardTitle}>{t({ zh: '你的分身想转介的客户', en: 'Clients your twin would like to pass on' })}</Text>
          {proposalItems.map((item) => (
            <View key={item.id} style={styles.item} testID={`peer-proposal-${item.id}`}>
              <Text style={styles.cardTitle}>{t(proposalTitleWords(item.peerDisplayName))}</Text>
              <Text style={styles.body}>
                {t(NEED_CATEGORY_LABELS[item.needCard.category])} · {t(NEED_REGION_LABELS[item.needCard.region])} · {t(NEED_WINDOW_LABELS[item.needCard.window])}
              </Text>
              <Text style={styles.body}>{item.needCard.note}</Text>
              <Text style={styles.muted}>{t({ zh: '还没有发出。客户同意之前，什么都不会给对方。', en: 'Not sent yet. Nothing goes to them before the customer agrees.' })}</Text>
              <View style={styles.row}>
                <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '发出，等客户同意', en: 'Send, customer agrees first' })} disabled={busy} onPress={() => void sendProposal(item.id)} testID={`peer-proposal-send-${item.id}`} />
                <TwinEveryoneButton styles={styles} label={t({ zh: '不发', en: 'Do not send' })} disabled={busy} onPress={() => void dismissProposal(item.id)} testID={`peer-proposal-dismiss-${item.id}`} />
              </View>
            </View>
          ))}
          {proposalMessage ? <Text style={styles.body}>{t(proposalMessage)}</Text> : null}
          {consentLink ? (
            <View style={styles.item} testID="peer-proposal-consent-link">
              <Text style={styles.body}>{t({ zh: '客户的同意页（只显示这一次）：', en: 'The customer’s consent page (shown this once):' })}</Text>
              <Text style={styles.linkBox} selectable>
                {consentLink}
              </Text>
              <View style={styles.row}>
                <TwinEveryoneButton styles={styles} label={t({ zh: '复制链接', en: 'Copy the link' })} onPress={() => void copy(consentLink, { zh: '链接已复制。', en: 'Link copied.' })} />
                <TwinEveryoneButton styles={styles} label={t({ zh: '分享', en: 'Share' })} onPress={() => void Share.share({ message: consentLink }).catch(() => undefined)} />
                <TwinEveryoneButton styles={styles} label={t({ zh: '我已经发给客户了', en: 'I have sent it' })} onPress={() => setConsentLink(null)} />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {settings.data ? (
        <View style={styles.card} testID="peer-settings">
          <Text style={styles.cardTitle}>{t({ zh: '转介设置', en: 'Referral settings' })}</Text>
          <TwinEveryoneCheck
            styles={styles}
            checked={settings.data.referralOfferEnabled}
            disabled={busy}
            onChange={(checked) => void changeSettings({ referralOfferEnabled: checked })}
            label={t({ zh: '我满额或这件事不对口时，允许我的分身向访客提出转介', en: 'When I am full or it is not my field, let my twin offer a visitor a referral' })}
            testID="peer-settings-offer"
          />
          <Text style={styles.muted}>
            {t({ zh: '只会提到已经同意的同行。访客同意之前，什么都不会发出去；分身不会替对方报价格或时间。', en: 'Only people on the list who agreed are mentioned. Nothing leaves the visitor before they agree, and your twin never quotes a price or a time for anyone else.' })}
          </Text>
          <TwinEveryoneCheck
            styles={styles}
            checked={settings.data.capacityFull}
            disabled={busy}
            onChange={(checked) => void changeSettings({ capacityFull: checked })}
            label={t({ zh: '这段时间我满额了', en: 'I am fully booked for now' })}
            testID="peer-settings-full"
          />
          {settingsFailed ? <Text style={styles.problem}>{t({ zh: '没保存成功，请再试一次。', en: 'Could not save. Please try again.' })}</Text> : null}
        </View>
      ) : null}

      {peers.data ? (
        <View style={styles.card} testID="peer-shadow">
          <Text style={styles.cardTitle}>{t({ zh: '给同行写一条转介消息', en: 'Write a message to a peer' })}</Text>
          <Text style={styles.muted}>
            {t({ zh: '只生成草稿，不会发出，也不会保存。询问里不要写姓名、学校、电话；价格、合同、退款、医疗、法律、投资类的问题不生成草稿。', en: 'This only makes a draft. It is not sent and not saved. Leave out names, schools and phone numbers. Price, contract, refund, medical, legal and investment questions get no draft.' })}
          </Text>
          <Text style={styles.label}>{t({ zh: '客户想要什么（一句话）', en: 'What the client wants (one sentence)' })}</Text>
          <TextInput style={styles.input} value={inquiry} onChangeText={setInquiry} multiline maxLength={TWIN_REFERRAL_SHADOW_LIMITS_V1.inquiryMax} testID="peer-shadow-inquiry" />
          <Text style={styles.label}>{t({ zh: '你为什么接不了', en: 'Why you cannot take it' })}</Text>
          <View style={styles.row}>
            {(Object.keys(PEER_INQUIRY_FIT_LABELS) as Fit[]).map((value) => (
              <Pill key={value} role="radio" on={fit === value} label={t(PEER_INQUIRY_FIT_LABELS[value])} onPress={() => setFit(value)} styles={styles} testID={`peer-shadow-fit-${value}`} />
            ))}
          </View>
          <Text style={styles.label}>{t({ zh: '写给谁（可不选）', en: 'To whom (optional)' })}</Text>
          <View style={styles.row}>
            <Pill role="radio" on={draftPeer === null} label={t({ zh: '不选', en: 'Nobody in particular' })} onPress={() => setDraftPeer(null)} styles={styles} />
            {listed.map((entry) => (
              <Pill key={entry.id} role="radio" on={draftPeer === entry.id} label={entry.displayName} onPress={() => setDraftPeer(entry.id)} styles={styles} />
            ))}
          </View>
          <TwinEveryoneButton
            styles={styles}
            kind="primary"
            label={t({ zh: '生成草稿', en: 'Make a draft' })}
            disabled={draftState === 'working' || inquiry.trim().length === 0}
            onPress={() => void makeDraft()}
            testID="peer-shadow-make"
          />
          {draftState === 'refused' ? (
            <Text style={styles.problem} testID="peer-shadow-refused">
              {t({ zh: '没有生成草稿。询问里不能有姓名、学校、电话或链接；价格、合同、退款、医疗、法律、投资类的问题要你自己回答。', en: 'No draft was made. The enquiry must not contain names, schools, phone numbers or links; price, contract, refund, medical, legal and investment questions are yours to answer.' })}
            </Text>
          ) : null}
          {draft ? (
            <View style={styles.item} testID="peer-shadow-draft">
              <Text style={styles.linkBox} selectable>
                {draft.text}
              </Text>
              <Text style={styles.muted}>{t({ zh: '这只是草稿，没有发出。你可以复制后自己发。', en: 'This is only a draft; nothing was sent. Copy it and send it yourself.' })}</Text>
              <TwinEveryoneButton styles={styles} label={draftState === 'copied' ? t({ zh: '已复制', en: 'Copied' }) : t({ zh: '复制', en: 'Copy' })} onPress={() => void copyDraft()} testID="peer-shadow-copy" />
            </View>
          ) : null}
        </View>
      ) : null}
    </TwinFormFrame>
  );
}
