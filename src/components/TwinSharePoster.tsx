/**
 * TwinSharePoster — the twin card's share picture (E362 B1, share-templates-spec section 3), drawn at the width it is
 * shown at: one of the six backgrounds the owner kept (the big line, the small line, Plopi by Agentrix and plopi.me are
 * already in it) with the white personal card at the spec's place and size. On the card: the twin mark (TwinAvatar, the
 * initial: the public card has no photo), 「<名字>的 Plopi」, the AI 分身 tag, and the QR page's code and two lines.
 * Geometry and words come from services/twinPoster.ts; nothing here decides what may be shown.
 *
 * TwinSharePosterPager lays the six side by side for a left-right swipe (one picture per page) and hands each picture's
 * own view to the screen, which captures the one on show (ShareCardView's captureShareCardImage). Screen readers get one
 * adjustable element: swipe up or down for the next or previous picture.
 */
import React, { useRef } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useI18n } from '../stores/i18nStore';
import { TWIN_SHARE_LINES, type TwinShareLineId } from '../services/twinCard';
import { TWIN_POSTER_CARD, TWIN_POSTER_SIZE, TWIN_POSTER_WORDS, TWIN_SHARE_WORDS, twinPosterPlace } from '../services/twinPoster';
import { TwinAvatar } from './TwinAvatar';

/** The six backgrounds, by line (the files TWIN_POSTER_BACKGROUNDS names). */
export const TWIN_POSTER_BACKGROUND_SOURCES: Readonly<Record<TwinShareLineId, ImageSourcePropType>> = {
  1: require('../../assets/plopi-share/b01.jpg'),
  4: require('../../assets/plopi-share/b04.jpg'),
  5: require('../../assets/plopi-share/b05.jpg'),
  7: require('../../assets/plopi-share/b07.jpg'),
  10: require('../../assets/plopi-share/b10.jpg'),
  13: require('../../assets/plopi-share/b13.jpg'),
};

/** The backgrounds' own deep blue, behind the picture until it has loaded. */
const PICTURE_BG = '#0b1633';
const CARD_BG = '#ffffff';
const INK = '#0f172a';
const MUTED = '#475569';
const TAG_BG = '#e8f0ff';
const TAG_INK = '#2f6bff';

export interface TwinSharePosterProps {
  line: TwinShareLineId;
  title: string;
  name: string | null;
  qrLink: string;
  /** Width the picture is drawn at; the height is 1620 / 1080 of it. */
  width: number;
  onBackgroundLoaded?: () => void;
}

export function TwinSharePoster({ line, title, name, qrLink, width, onBackgroundLoaded }: TwinSharePosterProps) {
  const scale = width / TWIN_POSTER_SIZE.width;
  const px = (n: number) => Math.round(n * scale * 100) / 100;
  const c = TWIN_POSTER_CARD;
  const height = px(TWIN_POSTER_SIZE.height);
  return (
    <View style={{ width, height, backgroundColor: PICTURE_BG, overflow: 'hidden' }}>
      <Image
        source={TWIN_POSTER_BACKGROUND_SOURCES[line]}
        style={[styles.fill, { width, height }]}
        resizeMode="cover"
        accessible={false}
        onLoadEnd={onBackgroundLoaded}
      />
      <View
        style={[
          styles.card,
          {
            left: px(c.left),
            top: px(c.top),
            width: px(c.width),
            height: px(c.height),
            borderRadius: px(c.radius),
            paddingVertical: px(c.padY),
            paddingHorizontal: px(c.padX),
          },
        ]}
      >
        <View style={[styles.column, { marginRight: px(c.columnGap) }]}>
          <View style={styles.row}>
            <TwinAvatar name={name} size={px(c.mark)} scheme="light" background={CARD_BG} />
            <View style={[styles.column, { marginLeft: px(c.markGap) }]}>
              <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.title, { fontSize: px(c.name) }]}>
                {title}
              </Text>
              <View style={[styles.tag, { marginTop: px(10), borderRadius: px(c.tag), paddingHorizontal: px(16), paddingVertical: px(5) }]}>
                <Text allowFontScaling={false} style={[styles.tagText, { fontSize: px(c.tag) }]}>
                  {TWIN_POSTER_WORDS.tag}
                </Text>
              </View>
            </View>
          </View>
          <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.scan, { fontSize: px(c.scan), marginTop: px(34) }]}>
            {TWIN_POSTER_WORDS.scan}
          </Text>
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.sub, { fontSize: px(c.sub), marginTop: px(8) }]}>
            {TWIN_POSTER_WORDS.sub}
          </Text>
        </View>
        <View style={[styles.qr, { width: px(c.qr), height: px(c.qr) }]}>
          <QRCode value={qrLink} size={Math.round(px(c.qr - 2 * c.qrMargin))} color="#000000" backgroundColor={CARD_BG} />
        </View>
      </View>
    </View>
  );
}

export interface TwinSharePosterPagerProps {
  /** Width of one page, the screen's: a swipe moves exactly one picture. */
  pageWidth: number;
  posterWidth: number;
  title: string;
  name: string | null;
  qrLink: string;
  index: number;
  onIndexChange: (index: number) => void;
  /** Each picture's own view, to capture it (collapsable off, so Android keeps the view). */
  registerPoster: (index: number, view: View | null) => void;
  onBackgroundLoaded: (index: number) => void;
}

export function TwinSharePosterPager({
  pageWidth,
  posterWidth,
  title,
  name,
  qrLink,
  index,
  onIndexChange,
  registerPoster,
  onBackgroundLoaded,
}: TwinSharePosterPagerProps) {
  const { t } = useI18n();
  const scroller = useRef<ScrollView | null>(null);
  const last = TWIN_SHARE_LINES.length - 1;
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const at = Math.min(Math.max(Math.round(event.nativeEvent.contentOffset.x / pageWidth), 0), last);
    if (at !== index) onIndexChange(at);
  };
  const go = (at: number) => {
    const next = Math.min(Math.max(at, 0), last);
    scroller.current?.scrollTo({ x: next * pageWidth, animated: true });
    if (next !== index) onIndexChange(next);
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t(TWIN_SHARE_WORDS.pager)}
      accessibilityValue={{ text: t(twinPosterPlace(index)) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => go(event.nativeEvent.actionName === 'increment' ? index + 1 : index - 1)}
      testID="twin-share-pager"
    >
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={settle}
        scrollEventThrottle={32}
        style={styles.scroller}
      >
        {TWIN_SHARE_LINES.map((line, at) => (
          <View key={line.id} style={[styles.page, { width: pageWidth }]}>
            <View ref={(view) => registerPoster(at, view)} collapsable={false} testID={`twin-share-poster-${line.id}`}>
              <TwinSharePoster line={line.id} title={title} name={name} qrLink={qrLink} width={posterWidth} onBackgroundLoaded={() => onBackgroundLoaded(at)} />
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {TWIN_SHARE_LINES.map((line, at) => (
          <View key={line.id} style={[styles.dot, at === index ? styles.dotOn : null]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, top: 0 },
  card: { position: 'absolute', backgroundColor: CARD_BG, flexDirection: 'row', alignItems: 'center' },
  column: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { color: INK, fontWeight: '800' },
  tag: { alignSelf: 'flex-start', backgroundColor: TAG_BG },
  tagText: { color: TAG_INK, fontWeight: '700' },
  scan: { color: INK, fontWeight: '800' },
  sub: { color: MUTED },
  qr: { alignItems: 'center', justifyContent: 'center', backgroundColor: CARD_BG },
  // coord 12-12 (preview 579 walk): a horizontal ScrollView grows by default (flexGrow 1), so on a 411 x 914 dp Android phone the
  // pager took the whole free height and pushed the hint and the three buttons (send link, send picture, save) under the tab bar.
  // The pager is as tall as one picture plus its dots.
  scroller: { flexGrow: 0 },
  page: { alignItems: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { backgroundColor: '#ffffff' },
});
