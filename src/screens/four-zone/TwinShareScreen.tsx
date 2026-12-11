/**
 * TwinShareScreen — 分享 for the twin card (E362 B1): 发链接, 发图片, 存到相册 in one place, opened from the twin home and
 * from the card page.
 *
 * The page reads the public card itself, as a visitor would (no token, the twin home's query key), and draws the pictures
 * and the three buttons only from a read made after it opened that says the card is open now (twinPosterModel): a private,
 * paused or withdrawn card gets no picture, whatever the page was opened with. The owner swipes left and right through the
 * six pictures (line 1 first); the line on show is also what 发链接 starts with (twinCardShareMessage, E362 ②). 发图片 and
 * 存到相册 capture the picture on show at 1080 × 1620 with ShareCardView's capture and share sheet; 存到相册 asks for
 * add-only access to the photos and nothing more (sharePicture.ts). The QR code on the picture carries ch=poster, the
 * link 发链接 sends ch=mobile; nothing about who scans or opens them.
 */
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Platform, Share, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import * as MediaLibrary from 'expo-media-library';
import { useI18n } from '../../stores/i18nStore';
import { captureShareCardImage, shareCardImage } from '../../components/ShareCardView';
import { TwinSharePosterPager } from '../../components/TwinSharePoster';
import { fetchTwinPublicCard, twinCardShareMessage } from '../../services/twinCard';
import { isSafeTwinAgentId } from '../../services/twinStatus';
import { TWIN_SHARE_WORDS, twinPosterCaptureOptions, twinPosterLineAt, twinPosterModel } from '../../services/twinPoster';
import { SHARE_PICTURE_SAVE_WORDS, saveSharePicture } from '../../services/sharePicture';
import { screenShellPadding } from '../../utils/screenShellPadding';

/** Always dark, like the pictures and the QR page, whatever the app theme is. */
const SCREEN_BG = '#0b1020';
/** Height the page needs besides the picture: the close row and title, the dots and the hint, the buttons, one notice line. */
const CHROME_HEIGHT = 250;

export interface TwinShareParams {
  agentAccountId: string;
  /** The card page as the server names it (status read or the card page); twinCardShareUrl checks it again. */
  shareRoute?: string | null;
}

type Copy = { zh: string; en: string };

export function TwinShareScreen() {
  const { t, language } = useI18n();
  const lang = language === 'zh' ? 'zh' : 'en';
  const params = (useRoute().params ?? {}) as Partial<TwinShareParams>;
  const agentAccountId = isSafeTwinAgentId(params.agentAccountId) ? params.agentAccountId : '';
  const shareRoute = typeof params.shareRoute === 'string' ? params.shareRoute : null;
  const edges = screenShellPadding('full', Platform.OS, useSafeAreaInsets());
  const navigation = useNavigation<any>();
  const close = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TwinHome'));
  const screen = useWindowDimensions();

  // B1: no picture of a card that is not public. Read again on every visit, and only a read made since then counts.
  const publicCard = useQuery({
    queryKey: ['four-zone', 'twin-public-card', agentAccountId],
    queryFn: () => fetchTwinPublicCard(agentAccountId),
    enabled: agentAccountId !== '',
    refetchOnMount: 'always',
    retry: 0,
    staleTime: 30_000,
  });
  const fresh = publicCard.isFetchedAfterMount;
  const card = fresh && publicCard.data?.kind === 'ready' ? publicCard.data.data : null;
  const poster = twinPosterModel({ card, agentAccountId, shareRoute });

  const [index, setIndex] = useState(0);
  const line = twinPosterLineAt(index);
  const posters = useRef<Array<View | null>>([]);
  const [loaded, setLoaded] = useState<readonly number[]>([]);
  const [busy, setBusy] = useState<'picture' | 'save' | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'problem'; text: Copy } | null>(null);
  const pictureReady = poster !== null && loaded.includes(index) && busy === null;

  const registerPoster = useCallback((at: number, view: View | null) => {
    posters.current[at] = view;
  }, []);
  const backgroundLoaded = useCallback((at: number) => setLoaded((list) => (list.includes(at) ? list : [...list, at])), []);
  const pick = (at: number) => {
    setIndex(at);
    setNotice(null);
  };

  /** The picture on show, 1080 × 1620; null when there is no picture to make (no model, background not drawn yet). */
  const capture = async (): Promise<string | null> => {
    if (!poster || !loaded.includes(index)) return null;
    return captureShareCardImage(posters.current[index], twinPosterCaptureOptions(Platform.OS, PixelRatio.get()));
  };

  const sendLink = () => {
    if (!poster) return;
    setNotice(null);
    void Share.share({ message: twinCardShareMessage(lang, poster.shareLink, line) }).catch(() => undefined);
  };

  const sendPicture = async () => {
    if (!pictureReady) return;
    setBusy('picture');
    setNotice(null);
    try {
      const uri = await capture();
      const shared = uri ? await shareCardImage(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: t(TWIN_SHARE_WORDS.sendPicture) }) : false;
      if (!shared) setNotice({ tone: 'problem', text: TWIN_SHARE_WORDS.pictureFailed });
    } catch {
      setNotice({ tone: 'problem', text: TWIN_SHARE_WORDS.pictureFailed });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!pictureReady) return;
    setBusy('save');
    setNotice(null);
    try {
      const result = await saveSharePicture(await capture(), MediaLibrary);
      setNotice({ tone: result === 'saved' ? 'ok' : 'problem', text: SHARE_PICTURE_SAVE_WORDS[result] });
    } catch {
      setNotice({ tone: 'problem', text: TWIN_SHARE_WORDS.pictureFailed });
    } finally {
      setBusy(null);
    }
  };

  const posterWidth = Math.floor(Math.max(200, Math.min(screen.width - 48, (screen.height - edges.paddingTop - edges.paddingBottom - CHROME_HEIGHT) / 1.5)));

  let body: React.ReactNode;
  if (agentAccountId !== '' && !fresh) {
    body = <ActivityIndicator color="#ffffff" style={styles.middle} testID="twin-share-loading" />;
  } else if (agentAccountId !== '' && publicCard.data?.kind !== 'ready') {
    body = (
      <View style={styles.middle} testID="twin-share-read-failed">
        <Text style={styles.message}>{t(TWIN_SHARE_WORDS.readFailed)}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={() => void publicCard.refetch()} testID="twin-share-retry">
          <Text style={styles.buttonText}>{t(TWIN_SHARE_WORDS.retry)}</Text>
        </TouchableOpacity>
      </View>
    );
  } else if (!poster) {
    body = (
      <View style={styles.middle} testID="twin-share-not-public">
        <Text style={styles.message}>{t(TWIN_SHARE_WORDS.notPublic)}</Text>
      </View>
    );
  } else {
    body = (
      <>
        <TwinSharePosterPager
          pageWidth={screen.width}
          posterWidth={posterWidth}
          title={poster.title}
          name={poster.name}
          qrLink={poster.qrLink}
          index={index}
          onIndexChange={pick}
          registerPoster={registerPoster}
          onBackgroundLoaded={backgroundLoaded}
        />
        <Text style={styles.hint}>{t(TWIN_SHARE_WORDS.hint)}</Text>
        <View style={styles.actions}>
          <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={sendLink} testID="twin-share-link">
            <Text style={styles.buttonText}>{t(TWIN_SHARE_WORDS.sendLink)}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !pictureReady, busy: busy === 'picture' }}
            disabled={!pictureReady}
            style={[styles.button, styles.primary, pictureReady ? null : styles.off]}
            onPress={() => void sendPicture()}
            testID="twin-share-picture"
          >
            <Text style={styles.primaryText}>{t(busy === 'picture' ? TWIN_SHARE_WORDS.making : TWIN_SHARE_WORDS.sendPicture)}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !pictureReady, busy: busy === 'save' }}
            disabled={!pictureReady}
            style={[styles.button, pictureReady ? null : styles.off]}
            onPress={() => void save()}
            testID="twin-share-save"
          >
            <Text style={styles.buttonText}>{t(busy === 'save' ? TWIN_SHARE_WORDS.saving : TWIN_SHARE_WORDS.save)}</Text>
          </TouchableOpacity>
        </View>
        {notice ? (
          <Text style={notice.tone === 'ok' ? styles.ok : styles.problem} accessibilityLiveRegion="polite" testID={`twin-share-notice-${notice.tone}`}>
            {t(notice.text)}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: 8 + edges.paddingTop, paddingBottom: 12 + edges.paddingBottom }]} testID="twin-share-screen">
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(TWIN_SHARE_WORDS.close)} onPress={close} hitSlop={12} style={styles.close} testID="twin-share-close">
          <Text style={styles.closeText}>{t(TWIN_SHARE_WORDS.close)}</Text>
        </TouchableOpacity>
        <Text style={styles.title} accessibilityRole="header">
          {t(TWIN_SHARE_WORDS.title)}
        </Text>
      </View>
      {agentAccountId === '' ? (
        <View style={styles.middle} testID="twin-share-not-public">
          <Text style={styles.message}>{t(TWIN_SHARE_WORDS.notPublic)}</Text>
        </View>
      ) : (
        body
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BG, alignItems: 'center' },
  header: { alignSelf: 'stretch', minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 72, marginBottom: 8 },
  close: { position: 'absolute', left: 16, paddingVertical: 6, paddingHorizontal: 8 },
  closeText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  title: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  middle: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 16 },
  message: { color: '#cbd5e1', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  hint: { color: '#94a3b8', fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 8, paddingHorizontal: 24 },
  actions: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', paddingHorizontal: 24, marginTop: 14 },
  button: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  retry: { minHeight: 48, minWidth: 160, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(255,255,255,0.12)' },
  primary: { backgroundColor: '#2f6bff' },
  primaryText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  off: { opacity: 0.5 },
  ok: { color: '#86efac', fontSize: 13, lineHeight: 18, marginTop: 10, textAlign: 'center', paddingHorizontal: 24 },
  problem: { color: '#fca5a5', fontSize: 13, lineHeight: 18, marginTop: 10, textAlign: 'center', paddingHorizontal: 24 },
});
