/**
 * TwinQrScreen — the twin card's QR code full screen (M0, EXPO_PUBLIC_MOBILE_M0=1), for showing someone in person.
 * The link is the same attributed card link the 分身 page already encodes (`twinCardAttributedLink(…, 'qr')`), so a scan
 * counts as the QR channel and nothing about the scanner is recorded. Sharing uses the system share sheet.
 *
 * E362 B2: 存成图片 saves what the page shows (the mark, the name, the code, its two lines and Plopi by Agentrix) to the
 * phone's photos, with ShareCardView's capture and add-only access (sharePicture.ts). Only for the twin card's own code,
 * never a one-time swap code, and only while a read of the public card made since the page opened says a visitor can
 * open it: no picture of a card that is not public.
 */
import React from 'react';
import { Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'react-native-qrcode-svg';
import * as MediaLibrary from 'expo-media-library';
import { useI18n } from '../../stores/i18nStore';
import { CardExchangePanel } from '../../components/CardExchangePanel';
import { CARD_EXCHANGE_ENABLED } from '../../services/cardExchange';
import { CARD_EXCHANGE_REF_PATTERN_V1, type CardExchangeShownStateV1 } from '../../../shared/types/card-exchange';
import { TwinAvatar, TwinLabel } from '../../components/TwinAvatar';
import { captureShareCardImage } from '../../components/ShareCardView';
import { canShareTwinCard, fetchTwinPublicCard } from '../../services/twinCard';
import { isSafeTwinAgentId } from '../../services/twinStatus';
import { SHARE_PICTURE_CAPTURE, SHARE_PICTURE_SAVE_WORDS, saveSharePicture, type SharePictureSaveResult } from '../../services/sharePicture';
import { screenShellPadding } from '../../utils/screenShellPadding';

/** This full-screen card is always dark, whatever the app theme is. */
const SCREEN_BG = '#0f172a';
const SCREEN_TOP_PADDING = 36;

export interface TwinQrParams {
  link: string;
  name?: string | null;
  headline?: string | null;
  /** L8 R6: the code is a card-exchange code (`EXPO_PUBLIC_CARD_EXCHANGE=1`); the panel under it shows who scanned and confirms. */
  exchangeRef?: string | null;
  /** E362 B2: the card's account, so 存成图片 can check the card is public before it makes a picture. */
  agentAccountId?: string | null;
}

export function TwinQrScreen() {
  const { language } = useI18n();
  const lang = language === 'zh' ? 'zh' : 'en';
  const params = (useRoute().params ?? {}) as Partial<TwinQrParams>;
  const link = typeof params.link === 'string' && /^https:\/\//.test(params.link) ? params.link : null;
  const name = params.name?.trim() || null;
  const exchangeRef = CARD_EXCHANGE_ENABLED && typeof params.exchangeRef === 'string' && CARD_EXCHANGE_REF_PATTERN_V1.test(params.exchangeRef) ? params.exchangeRef : null;
  // M-01: the page covers the whole display and keeps its own dark background, so it pads itself.
  const edges = screenShellPadding('full', Platform.OS, useSafeAreaInsets());
  const navigation = useNavigation<any>();
  // 关闭 leaves the page; CardExchangePanel calls a code that can still be used off as it goes (C-86 #2).
  const close = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TwinHome'));
  // C-86 #2: a scanned, confirmed, cancelled or expired code is not shown any more: it cannot be scanned again.
  const [exchangeState, setExchangeState] = React.useState<CardExchangeShownStateV1 | null>(null);
  const codeUsed = exchangeRef !== null && exchangeState !== null && exchangeState !== 'open';
  // QA-16 ②: the swap code is a one-time code, not the twin card's own code, and a screen reader says which.
  const qrLabel = exchangeRef ? (lang === 'zh' ? '交换名片的一次性码' : 'One-time code to swap cards') : lang === 'zh' ? '分身名片二维码' : 'QR code for your twin card';

  // E362 B2: the public card as a visitor reads it (no token, the twin home's query key), read again on every visit.
  const agentAccountId = link && !exchangeRef && isSafeTwinAgentId(params.agentAccountId) ? params.agentAccountId : '';
  const publicCard = useQuery({
    queryKey: ['four-zone', 'twin-public-card', agentAccountId],
    queryFn: () => fetchTwinPublicCard(agentAccountId),
    enabled: agentAccountId !== '',
    refetchOnMount: 'always',
    retry: 0,
    staleTime: 30_000,
  });
  const canSave = agentAccountId !== '' && publicCard.isFetchedAfterMount && canShareTwinCard(publicCard.data?.kind === 'ready' ? publicCard.data.data : null, agentAccountId);
  const picture = React.useRef<View | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState<SharePictureSaveResult | null>(null);
  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setSaved(null);
    try {
      setSaved(await saveSharePicture(await captureShareCardImage(picture.current, SHARE_PICTURE_CAPTURE), MediaLibrary));
    } catch {
      setSaved('failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: SCREEN_TOP_PADDING + edges.paddingTop, paddingBottom: edges.paddingBottom }]} testID="twin-qr-screen">
      {/* C-83 #5 ③: a full-screen modal with no header has no back gesture on iOS, so the page carries its own way out. */}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={lang === 'zh' ? '关闭' : 'Close'}
        onPress={close}
        hitSlop={12}
        style={[styles.close, { top: edges.paddingTop + 8 }]}
        testID="twin-qr-close"
      >
        <Text style={styles.closeText}>{lang === 'zh' ? '关闭' : 'Close'}</Text>
      </TouchableOpacity>
      {/* E362 B2: what 存成图片 saves, the buttons stay outside it. */}
      <View ref={picture} collapsable={false} style={styles.picture} testID="twin-qr-picture">
        <TwinAvatar name={name} size={60} scheme="dark" background={SCREEN_BG} testID="twin-qr-avatar" />
        <View style={styles.nameRow}>
          {name ? <Text style={styles.name}>{name}</Text> : null}
          <TwinLabel scheme="dark" />
        </View>
        {params.headline ? <Text style={styles.headline}>{params.headline}</Text> : null}
        {codeUsed ? null : (
          <>
            <View style={styles.qr} accessible accessibilityLabel={qrLabel} testID="twin-qr-code">
              {link ? <QRCode value={link} size={236} /> : <Text style={styles.missing}>{lang === 'zh' ? '分身还没公开，暂时没有二维码。' : 'Your twin is not public yet, so there is no code to show.'}</Text>}
            </View>
            <Text style={styles.scan}>
              {exchangeRef ? (lang === 'zh' ? '扫一扫，和我交换名片' : 'Scan to swap cards with me') : lang === 'zh' ? '扫一扫，和我的 AI 分身聊' : 'Scan to talk to my AI twin'}
            </Text>
            <Text style={styles.sub}>{exchangeRef ? (lang === 'zh' ? '码 5 分钟有效，只能扫一次' : 'The code works for 5 minutes, one scan') : lang === 'zh' ? '对方不用装 App' : 'No app needed'}</Text>
          </>
        )}
        <Text style={styles.foot}>Plopi by Agentrix</Text>
      </View>
      {exchangeRef ? <CardExchangePanel exchangeRef={exchangeRef} onState={setExchangeState} /> : null}
      {link && !exchangeRef ? (
        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={() => void Share.share({ message: link })}>
            <Text style={styles.buttonText}>{lang === 'zh' ? '分享链接' : 'Share link'}</Text>
          </TouchableOpacity>
          {canSave ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: saving }}
              style={styles.button}
              onPress={() => void save()}
              disabled={saving}
              testID="twin-qr-save"
            >
              <Text style={styles.buttonText}>{saving ? (lang === 'zh' ? '正在存…' : 'Saving…') : lang === 'zh' ? '存成图片' : 'Save as picture'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {saved ? (
        <Text style={saved === 'saved' ? styles.ok : styles.problem} accessibilityLiveRegion="polite" testID={`twin-qr-saved-${saved}`}>
          {SHARE_PICTURE_SAVE_WORDS[saved][lang]}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BG, alignItems: 'center', paddingTop: SCREEN_TOP_PADDING, paddingHorizontal: 24 },
  picture: { alignSelf: 'stretch', alignItems: 'center', backgroundColor: SCREEN_BG, paddingVertical: 12 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 },
  name: { color: '#ffffff', fontSize: 22, fontWeight: '700' },
  headline: { color: '#94a3b8', fontSize: 13, marginTop: 2 },
  qr: { marginTop: 22, padding: 18, borderRadius: 22, backgroundColor: '#ffffff', minWidth: 272, minHeight: 272, alignItems: 'center', justifyContent: 'center' },
  missing: { color: '#475569', fontSize: 14, textAlign: 'center' },
  scan: { color: '#ffffff', fontSize: 16, fontWeight: '600', marginTop: 18 },
  sub: { color: '#94a3b8', fontSize: 12.5, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 18 },
  button: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
  buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  ok: { color: '#86efac', fontSize: 13, marginTop: 12, textAlign: 'center' },
  problem: { color: '#fca5a5', fontSize: 13, marginTop: 12, textAlign: 'center' },
  foot: { color: '#64748b', fontSize: 11.5, marginTop: 20 },
  close: { position: 'absolute', left: 16, zIndex: 1, paddingVertical: 6, paddingHorizontal: 8 },
  closeText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
});
