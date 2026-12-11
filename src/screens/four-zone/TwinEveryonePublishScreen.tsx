/**
 * 公开 — the public card of a one-tap twin, on the phone (owner 11-21「手机做全」; A3 / M-12; DECISIONS E310).
 *
 * Publishing loosens who can reach the twin (D16), so it goes in this order and no other:
 *   1. the owner gives the name for the card and ticks the statement;
 *   2. the server says what publishing does and the page shows the card as a visitor will see it;
 *   3. only then「公开我的分身」sends the digest of exactly that preview;
 *   4. when the server wants a sign-in from the last 10 minutes, this phone's device key confirms it is the owner
 *      (face / fingerprint; D16 as changed by the owner on 10-07) and the same request goes once more.
 * Only the device key confirms here: no e-mail code, and nothing on this page signs anyone out.
 *
 * O-16 (1.5.4): every four-zone build shows the form (`TWIN_EVERYONE_PUBLISH_ON_PHONE`). A build without the phone key
 * (formal builds today, `PHONE_DEVICE_KEY_ENABLED` false) has nothing to confirm step 4 with, so publishing goes through
 * only within 10 minutes of signing in (E310: the server checks it); after that the server refuses and the page says to
 * publish on the Web. No e-mail code here (E310 leaves that to the owner). Showing the card, its link and taking it back
 * work in every build: taking back tightens, and needs no confirmation.
 *
 * A licensed-trade card (five identity lines, agency review) is published on the Web for now.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Linking, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  DIGITAL_TWIN_EVERYONE_ATTESTATION_V1,
  DIGITAL_TWIN_EVERYONE_LIMITS_V1,
  DIGITAL_TWIN_EVERYONE_UNVERIFIED_LABEL_V1,
  digitalTwinEveryoneVisitorUsageV1,
  type DigitalTwinEveryoneTwinViewV1,
} from '../../../shared/types/digital-twin-everyone';
import { STEP_UP_MAX_AGE_SECONDS } from '../../../shared/types/visibility-actions';
import { deviceKeyStepUpDeps, thisPhoneHasDeviceKey } from '../../services/deviceKeyStepUpSession';
import { MOBILE_M0_ENABLED } from '../../services/mobileM0';
import { PHONE_DEVICE_KEY_ENABLED } from '../../services/phoneDeviceKeyNative';
import { getTwinEveryoneWebUrl } from '../../services/twinEveryone';
import {
  TWIN_EVERYONE_PREVIEW_CHANGED_COPY,
  TWIN_EVERYONE_PUBLISH_ACTION,
  previewTwinEveryonePublish,
  publishTwinEveryone,
  twinEveryoneIdentityCopy,
  unpublishTwinEveryone,
  type TwinEveryoneIdentityProblem,
  type TwinEveryonePublishPreview,
  type TwinEveryonePublishPreviewResult,
  type TwinEveryonePublishResult,
} from '../../services/twinEveryoneEdit';
import {
  TWIN_EVERYONE_QUERY_KEY,
  TWIN_EVERYONE_ROUTES,
  twinEveryoneBlockedAction,
  twinEveryoneBlockedCopy,
  twinEveryoneHomeRead,
  twinEveryoneOwnerName,
  twinEveryonePublicCounts,
  twinEveryonePublishStep,
  twinEveryoneShareLink,
  type TwinEveryonePublishStep,
} from '../../services/twinEveryonePages';
import { TwinEveryoneButton, TwinEveryoneCheck, TwinEveryoneFrame, TwinEveryoneNoticeLine, useTwinEveryonePage, type TwinEveryonePage } from './TwinEveryoneParts';

/** O-16: the form is on the phone in every four-zone build; the phone key (when the build has it) confirms step 4. */
export const TWIN_EVERYONE_PUBLISH_ON_PHONE = MOBILE_M0_ENABLED;
/** This build can hold a phone key (staging builds), so a phone without one can register it in 我的 → 设备. */
const PHONE_KEY_BUILD = PHONE_DEVICE_KEY_ENABLED;

const LIMITS = DIGITAL_TWIN_EVERYONE_LIMITS_V1;
const STEP_UP_MINUTES = Math.round(STEP_UP_MAX_AGE_SECONDS / 60);

interface BodyProps {
  page: TwinEveryonePage;
  twin: DigitalTwinEveryoneTwinViewV1;
}

export function TwinEveryonePublishScreen() {
  const page = useTwinEveryonePage();
  const published = page.twin?.publicCard.state === 'published';
  return (
    <TwinEveryoneFrame page={page} title={published ? { zh: '你的名片', en: 'Your card' } : TWIN_EVERYONE_PUBLISH_ACTION} testID="twin-everyone-publish">
      {(twin) => <PublishBody page={page} twin={twin} />}
    </TwinEveryoneFrame>
  );
}

/** The twin home, the status screen and the old card read their own queries; they show the change after this. */
function refreshTwinViews(page: TwinEveryonePage) {
  for (const key of ['twin-status', 'twin-public-card', 'twin-overview']) {
    void page.queryClient.invalidateQueries({ queryKey: ['four-zone', key] });
  }
}

function openTwinWeb() {
  void Linking.openURL(getTwinEveryoneWebUrl()).catch(() => undefined);
}

function PublishBody({ page, twin }: BodyProps) {
  const step = twinEveryonePublishStep(twin, TWIN_EVERYONE_PUBLISH_ON_PHONE);
  // E362 B3: right after the card goes public on this page, it asks the owner to send it to a first friend.
  const [justPublished, setJustPublished] = useState(false);
  return (
    <>
      {/* Publishing and taking back swap the two views below, so what they said is shown above both. */}
      <TwinEveryoneNoticeLine page={page} section="card" />
      {step === 'published' ? (
        <PublishedCard page={page} twin={twin} firstFriend={justPublished} onFirstFriend={() => setJustPublished(false)} />
      ) : (
        <PrivateCard page={page} twin={twin} step={step} onPublished={() => setJustPublished(true)} />
      )}
    </>
  );
}

function PublishedCard({ page, twin, firstFriend, onFirstFriend }: BodyProps & { firstFriend: boolean; onFirstFriend: () => void }) {
  const { t, styles, busy } = page;
  const navigation = useNavigation<any>();
  const card = twin.publicCard;
  const name = (card.displayName ?? twinEveryoneOwnerName(twin.displayName)).trim();
  const link = twinEveryoneShareLink(twin);
  // E362 B1: 发链接 / 发图片 / 存到相册 (TwinShareScreen, which reads the public card again before it draws anything).
  const openShare = () => navigation.navigate('TwinShare', { agentAccountId: twin.agentAccountId, shareRoute: card.shareRoute });
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );
  const copy = async () => {
    if (!link) return;
    try {
      await Clipboard.setStringAsync(link.shared);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      page.say('card', 'problem', { zh: '没能复制，请长按链接自己复制。', en: 'Could not copy; press and hold the link to copy it yourself.' });
    }
  };
  const withdraw = () =>
    Alert.alert(
      t({ zh: '收回名片？', en: 'Withdraw the card?' }),
      t({ zh: '收回后别人打不开你的名片，也问不到它。以后还可以再公开。', en: 'Nobody will be able to open your card or ask it. You can publish it again later.' }),
      [
        { text: t({ zh: '先不收回', en: 'Keep it public' }), style: 'cancel' },
        {
          text: t({ zh: '收回名片', en: 'Withdraw the card' }),
          style: 'destructive',
          onPress: () => {
            void page
              .apply('card', () => unpublishTwinEveryone(twin.agentAccountId), { zh: '名片已收回，别人打不开了。', en: 'The card is withdrawn; nobody can open it now.' })
              .then((done) => {
                if (done) refreshTwinViews(page);
              });
          },
        },
      ],
    );
  return (
    <View style={styles.card} testID="twin-everyone-card-published">
      {firstFriend && link ? (
        // E362 B3: the moment it went public here; gone once used or when the page closes.
        <View style={styles.preview} testID="twin-everyone-card-first-friend">
          <Text style={styles.cardTitle}>{t({ zh: '发给第一个朋友', en: 'Send it to your first friend' })}</Text>
          <Text style={styles.muted}>{t({ zh: '朋友打开就能问你的 Plopi，不用装 App。', en: 'They can ask your Plopi as soon as they open it, with no app to install.' })}</Text>
          <TwinEveryoneButton
            styles={styles}
            kind="primary"
            label={t({ zh: '发给第一个朋友', en: 'Send to a friend' })}
            onPress={() => {
              onFirstFriend();
              openShare();
            }}
            testID="twin-everyone-card-first-friend-share"
          />
        </View>
      ) : null}
      <Text style={styles.body}>
        {name
          ? t({
              zh: `别人打开链接，会看到「${name}」和你的介绍，并能问它问题。它只用你标为公开的内容回答。`,
              en: `People who open the link see “${name}” and your intro, and can ask it questions. It answers only from what you marked public.`,
            })
          : t({
              zh: '别人打开链接，会看到你的名字和介绍，并能问它问题。它只用你标为公开的内容回答。',
              en: 'People who open the link see your name and intro, and can ask it questions. It answers only from what you marked public.',
            })}
      </Text>
      {link ? (
        <>
          <Text style={styles.linkBox} selectable testID="twin-everyone-card-link">
            {link.shared}
          </Text>
          <View style={styles.row}>
            <TwinEveryoneButton
              styles={styles}
              kind="primary"
              label={copied ? t({ zh: '已复制', en: 'Copied' }) : t({ zh: '复制链接', en: 'Copy link' })}
              onPress={() => void copy()}
              testID="twin-everyone-card-copy"
            />
            <TwinEveryoneButton styles={styles} label={t({ zh: '分享', en: 'Share' })} onPress={openShare} testID="twin-everyone-card-share" />
            <TwinEveryoneButton
              styles={styles}
              label={t({ zh: '二维码', en: 'QR code' })}
              onPress={() => navigation.navigate('TwinQr', { link: link.qr, name, agentAccountId: twin.agentAccountId })}
              testID="twin-everyone-card-qr"
            />
          </View>
        </>
      ) : (
        <Text style={styles.warning} testID="twin-everyone-card-no-link">
          {t({ zh: '链接暂时拿不到，请下拉刷新。', en: 'The link is not available right now; pull down to refresh.' })}
        </Text>
      )}
      <Text style={styles.muted} testID="twin-everyone-card-usage">
        {t(digitalTwinEveryoneVisitorUsageV1(card.visitorAnswersLast24h, card.visitorDailyCap))}
      </Text>
      <TwinEveryoneButton styles={styles} kind="danger" label={t({ zh: '收回名片', en: 'Withdraw the card' })} disabled={busy !== null} onPress={withdraw} testID="twin-everyone-card-withdraw" />
    </View>
  );
}

function PrivateCard({ page, twin, step, onPublished }: BodyProps & { step: Exclude<TwinEveryonePublishStep, 'published'>; onPublished: () => void }) {
  const { t, styles } = page;
  const navigation = useNavigation<any>();
  const card = twin.publicCard;
  const blockedAction = twinEveryoneBlockedAction(card.blockedBy);
  return (
    <>
      <View style={styles.card} testID="twin-everyone-card-private">
        <Text style={styles.muted}>
          {t({
            zh: `公开以后，别人打开链接就能看到你的名字和介绍，并问它问题。它只用你标为「名片上也能用」的内容回答，每天最多替你回答访客 ${card.visitorDailyCap} 次。你的 Pass 上会记一条授权：只用文字回答、收留言、转给你，不收钱，也不替你办事。随时可以收回。`,
            en: `Once public, anyone with the link sees your name and intro and can ask it questions. It answers only from what you marked usable on the card, at most ${card.visitorDailyCap} visitor questions a day. Your Pass records one grant: text answers, messages and hand-off to you; no money, no actions. You can withdraw it any time.`,
          })}
        </Text>
        {step === 'blocked' ? (
          <>
            <Text style={styles.warning} testID="twin-everyone-card-blocked">
              {t(twinEveryoneBlockedCopy(card.blockedBy))}
            </Text>
            {blockedAction === 'status' ? (
              <TwinEveryoneButton styles={styles} label={t({ zh: '看分身状态', en: 'Open twin status' })} onPress={() => navigation.navigate('TwinStatus', { tab: 'status' })} testID="twin-everyone-card-status" />
            ) : null}
            {blockedAction === 'web' ? <TwinEveryoneButton styles={styles} label={t({ zh: '到网页上处理', en: 'Do this on the web' })} onPress={openTwinWeb} testID="twin-everyone-card-blocked-web" /> : null}
          </>
        ) : null}
        {step === 'web_regulated' ? (
          <>
            <Text style={styles.body} testID="twin-everyone-card-regulated">
              {t({
                zh: '你的名片上要有五项身份信息，填写、核对和公开都在网页上做。公开以后，链接、分享和收回可以在这里做。',
                en: 'Your card carries five identity lines; filling them in, the checks and publishing are done on the web. Once it is public, the link, sharing and taking it back work here.',
              })}
            </Text>
            <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '到网页上公开', en: 'Publish on the web' })} onPress={openTwinWeb} testID="twin-everyone-card-regulated-web" />
          </>
        ) : null}
        {step === 'web_build' ? (
          <>
            <Text style={styles.body} testID="twin-everyone-card-web-build">
              {t({
                zh: '为了安全，公开前要确认是你本人。这个版本的 App 还不能在手机上做这一步，请到网页上公开。公开以后，链接、分享和收回都可以在这里做。',
                en: 'For safety, publishing needs to know it is you. This version of the app cannot do that step on the phone yet, so publish on the web. Once it is public, the link, sharing and taking it back all work here.',
              })}
            </Text>
            <TwinEveryoneButton styles={styles} kind="primary" label={t({ zh: '到网页上公开', en: 'Publish on the web' })} onPress={openTwinWeb} testID="twin-everyone-card-web" />
          </>
        ) : null}
      </View>
      {step === 'form' ? <PublishForm page={page} twin={twin} onPublished={onPublished} /> : null}
    </>
  );
}

function PublishForm({ page, twin, onPublished }: BodyProps & { onPublished: () => void }) {
  const { t, lang, styles, busy, placeholderColor } = page;
  const navigation = useNavigation<any>();
  const card = twin.publicCard;
  // Starts empty for an owner without a nickname: the server's fallback is the Agent's stock name, not theirs.
  const [name, setName] = useState(card.displayName ?? twinEveryoneOwnerName(twin.displayName));
  const [attested, setAttested] = useState(false);
  const [preview, setPreview] = useState<TwinEveryonePublishPreview | null>(null);
  const [identity, setIdentity] = useState<TwinEveryoneIdentityProblem | null>(null);
  const [phoneKey, setPhoneKey] = useState<boolean | null>(null);
  // Read again whenever the page comes back into view: the owner may just have registered this phone.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      thisPhoneHasDeviceKey()
        .then((has) => {
          if (live) setPhoneKey(has);
        })
        .catch(() => {
          if (live) setPhoneKey(false);
        });
      return () => {
        live = false;
      };
    }, []),
  );
  const counts = twinEveryonePublicCounts(twin);
  const nameLabel = t({ zh: '名片上的名字', en: 'Name on the card' });
  const toDevices = () => navigation.navigate('My', { screen: 'MyDevices', initial: false, params: { tab: 'devices' } });
  /** What was previewed is what gets published, so anything the owner changes afterwards needs a new look. */
  const forget = () => {
    setPreview(null);
    setIdentity(null);
  };

  const look = async () => {
    Keyboard.dismiss();
    setIdentity(null);
    let result: TwinEveryonePublishPreviewResult | null;
    try {
      result = await page.run('publish', () => previewTwinEveryonePublish(twin.agentAccountId, { displayName: name, adultAttested: attested }));
    } catch {
      result = { kind: 'failed', reason: 'unexpected' };
    }
    if (!result) return;
    if (result.kind !== 'preview') {
      page.fail('publish', result);
      return;
    }
    setPreview(result.preview);
  };

  const confirm = async () => {
    if (!preview) return;
    setIdentity(null);
    const prompt = t({ zh: '确认是你本人，公开你的分身名片', en: 'Confirm it is you to publish your twin card' });
    let outcome: { published: TwinEveryonePublishResult; again: TwinEveryonePublishPreviewResult | null } | null;
    try {
      outcome = await page.run('publish', async () => {
        const published = await publishTwinEveryone(twin.agentAccountId, preview, { stepUp: await deviceKeyStepUpDeps(prompt) });
        // What was shown is no longer what would be published: read what is there now, so the owner sees it before
        // confirming again. Nothing is published in this branch.
        const again = published.kind === 'changed' ? await previewTwinEveryonePublish(twin.agentAccountId, { displayName: preview.displayName, adultAttested: attested }) : null;
        return { published, again };
      });
    } catch {
      outcome = { published: { kind: 'failed', reason: 'unexpected' }, again: null };
    }
    if (!outcome) return;
    const { published, again } = outcome;
    switch (published.kind) {
      case 'done':
        setPreview(null);
        page.queryClient.setQueryData(TWIN_EVERYONE_QUERY_KEY, twinEveryoneHomeRead(published.home));
        refreshTwinViews(page);
        // E362 B3: the published card then opens with 「发给第一个朋友」 on top.
        onPublished();
        page.say('card', 'ok', { zh: '名片公开了。发给第一个朋友，请对方先问问你的 Plopi。', en: 'Your card is public. Send it to your first friend and let them ask your Plopi.' });
        return;
      case 'changed':
        void page.read.refetch();
        if (!again) {
          setPreview(null);
          page.say('publish', 'problem', TWIN_EVERYONE_PREVIEW_CHANGED_COPY);
        } else if (again.kind === 'preview') {
          setPreview(again.preview);
          page.say('publish', 'problem', TWIN_EVERYONE_PREVIEW_CHANGED_COPY);
        } else {
          setPreview(null);
          page.fail('publish', again);
        }
        return;
      case 'identity':
        setIdentity(published.problem);
        page.say('publish', 'problem', twinEveryoneIdentityCopy(published.problem));
        return;
      default:
        page.fail('publish', published);
    }
  };

  return (
    <View style={styles.card} testID="twin-everyone-publish-form">
      <Text style={styles.label}>{nameLabel}</Text>
      <TextInput
        style={styles.inputLine}
        value={name}
        onChangeText={(value) => {
          setName(value);
          forget();
        }}
        maxLength={LIMITS.displayNameMaxChars}
        placeholder={t({ zh: '别人看到的名字，比如：小林', en: 'The name people will see, for example: Lin' })}
        placeholderTextColor={placeholderColor}
        accessibilityLabel={nameLabel}
        editable={busy === null}
        testID="twin-everyone-publish-name"
      />
      <TwinEveryoneCheck
        styles={styles}
        checked={attested}
        onChange={(value) => {
          setAttested(value);
          forget();
        }}
        label={lang === 'zh' ? DIGITAL_TWIN_EVERYONE_ATTESTATION_V1['zh-CN'] : DIGITAL_TWIN_EVERYONE_ATTESTATION_V1.en}
        disabled={busy !== null}
        testID="twin-everyone-publish-attest"
      />

      {phoneKey === false && PHONE_KEY_BUILD ? (
        <View style={styles.item} testID="twin-everyone-publish-no-key">
          <Text style={styles.muted}>
            {t({
              zh: `这台手机还没登记设备钥匙。公开时要确认是你本人：刚登录的 ${STEP_UP_MINUTES} 分钟内可以直接公开，过了这个时间要先登记，或者到网页上公开。`,
              en: `This phone has no device key yet. Publishing needs to know it is you: within ${STEP_UP_MINUTES} minutes of signing in it goes straight through; after that, register this phone first or publish on the web.`,
            })}
          </Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '去登记这台手机', en: 'Register this phone' })} onPress={toDevices} testID="twin-everyone-publish-register" />
        </View>
      ) : null}
      {phoneKey === false && !PHONE_KEY_BUILD ? (
        <View style={styles.item} testID="twin-everyone-publish-recent-sign-in">
          <Text style={styles.muted}>
            {t({
              zh: `公开时要确认是你本人：刚登录的 ${STEP_UP_MINUTES} 分钟内可以直接在这里公开。过了这个时间，这个版本的应用还不能用面容或指纹确认，公开这一步请到网页上做。`,
              en: `Publishing needs to know it is you: within ${STEP_UP_MINUTES} minutes of signing in you can publish right here. After that, this version of the app cannot confirm with face or fingerprint yet, so publish on the web.`,
            })}
          </Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '到网页上公开', en: 'Publish on the web' })} onPress={openTwinWeb} testID="twin-everyone-publish-recent-web" />
        </View>
      ) : null}

      {preview ? (
        <View style={styles.preview} testID="twin-everyone-publish-preview">
          <Text style={styles.label}>{t({ zh: '别人会看到的样子', en: 'What others will see' })}</Text>
          <Text style={styles.previewName} testID="twin-everyone-publish-preview-name">
            {preview.displayName}
          </Text>
          <Text style={styles.pill}>{lang === 'zh' ? DIGITAL_TWIN_EVERYONE_UNVERIFIED_LABEL_V1['zh-CN'] : DIGITAL_TWIN_EVERYONE_UNVERIFIED_LABEL_V1.en}</Text>
          {twin.intro ? (
            <Text style={styles.body}>{twin.intro}</Text>
          ) : (
            <Text style={styles.warning}>{t({ zh: '你还没写介绍，名片上这里会是空的。', en: 'You have not written an intro, so this part of the card will be empty.' })}</Text>
          )}
          {counts.answers + counts.notes > 0 ? (
            <Text style={styles.muted}>
              {t({
                zh: `它会用这些回答别人：${counts.answers} 条回答、${counts.notes} 件事（你标为「名片上也能用」的）。`,
                en: `It will answer others from these: ${counts.answers} answers and ${counts.notes} notes (the ones you marked usable on the card).`,
              })}
            </Text>
          ) : (
            <>
              <Text style={styles.warning} testID="twin-everyone-publish-nothing-public">
                {t({
                  zh: '你还没有标为「名片上也能用」的内容，别人问什么它基本都只能说不知道。可以先去补充。',
                  en: 'Nothing is marked usable on the card yet, so it can only say it does not know. You may want to add something first.',
                })}
              </Text>
              <TwinEveryoneButton styles={styles} label={t({ zh: '先去补充', en: 'Add something first' })} disabled={busy !== null} onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.edit)} testID="twin-everyone-publish-to-edit" />
            </>
          )}
          <Text style={styles.muted}>
            {t({ zh: `每天最多替你回答访客 ${card.visitorDailyCap} 次，同一个网络最多问 ${DIGITAL_TWIN_EVERYONE_LIMITS_V1.visitorPerNetworkDaily} 次；满了以后，访客会被请去给你留言。`, en: `At most ${card.visitorDailyCap} visitor questions a day, ${DIGITAL_TWIN_EVERYONE_LIMITS_V1.visitorPerNetworkDaily} from any one network; after that, visitors are asked to leave you a message.` })}
          </Text>
          {preview.requiresStepUp ? (
            <Text style={styles.muted}>
              {t({
                zh: `点「${TWIN_EVERYONE_PUBLISH_ACTION.zh}」以后，可能要用面容或指纹确认是你本人。`,
                en: `After you press “${TWIN_EVERYONE_PUBLISH_ACTION.en}”, you may be asked for face or fingerprint to confirm it is you.`,
              })}
            </Text>
          ) : null}
          <View style={styles.row}>
            <TwinEveryoneButton
              styles={styles}
              kind="primary"
              label={busy === 'publish' ? t({ zh: '正在公开…', en: 'Publishing…' }) : t(TWIN_EVERYONE_PUBLISH_ACTION)}
              disabled={busy !== null}
              onPress={() => void confirm()}
              testID="twin-everyone-publish-confirm"
            />
            <TwinEveryoneButton styles={styles} label={t({ zh: '先不公开', en: 'Not now' })} disabled={busy !== null} onPress={forget} testID="twin-everyone-publish-cancel" />
          </View>
        </View>
      ) : (
        <TwinEveryoneButton
          styles={styles}
          kind="primary"
          label={busy === 'publish' ? t({ zh: '正在准备…', en: 'Preparing…' }) : t({ zh: '看看别人会看到什么', en: 'See what others will see' })}
          disabled={busy !== null || !name.trim() || !attested}
          onPress={() => void look()}
          testID="twin-everyone-publish-look"
        />
      )}

      <TwinEveryoneNoticeLine page={page} section="publish" />
      {identity?.kind === 'unavailable' && identity.reason === 'not_registered' ? (
        <TwinEveryoneButton styles={styles} label={t({ zh: '去登记这台手机', en: 'Register this phone' })} onPress={toDevices} testID="twin-everyone-publish-to-devices" />
      ) : null}
      {identity?.kind === 'unavailable' ? <TwinEveryoneButton styles={styles} label={t({ zh: '到网页上公开', en: 'Publish on the web' })} onPress={openTwinWeb} testID="twin-everyone-publish-web" /> : null}
    </View>
  );
}
