/**
 * twinPoster — the twin card's share picture (E362 B1, share-templates-spec section 3): what it shows and where, kept
 * out of React Native so it can be tested.
 *
 * The picture is one of the six backgrounds the owner kept (`assets/plopi-share/b<NN>.jpg`, 1080 × 1620, the big line
 * already drawn in) with the personal card on top: the twin mark, 「<名字>的 Plopi」, the AI 分身 tag, the QR code and the
 * two lines the QR page says. Everything on it comes from the public card as a visitor reads it (no token): the name the
 * card shows and nothing else (the public card has no photo, so the mark shows the initial). A card a visitor cannot open
 * right now gives no model, so there is no picture, the same rule as "no QR code before it is public".
 *
 * The QR code carries `via=twin_card&ch=poster` (share-attribution.ts: a closed value, nothing about who). 发链接 sends the
 * line picked on the picture, then the A3 sentence and the `ch=mobile` link (twinCardShareMessage, E362 ②).
 */
import { zhNameV1 } from '../../shared/types/zh-name-spacing';
import {
  TWIN_SHARE_LINES,
  canShareTwinCard,
  twinCardAttributedLink,
  twinCardShareUrl,
  type MobileTwinPublicCard,
  type TwinShareLineId,
} from './twinCard';

type Copy = { zh: string; en: string };

/** The picture in its own pixels, as the owner approved it (p01 … p13). */
export const TWIN_POSTER_SIZE = { width: 1080, height: 1620 } as const;

/**
 * The white personal card, in picture pixels (spec section 3): left 72, top 1068, 936 × 420, corner 40, padding 44 / 48.
 * Inside: the mark about 112, the name 52 bold, the tag, 「扫一扫，和我的 AI 分身聊」 36 bold, 「对方不用装 App」 28, and on
 * the right the QR code about 330 square with a white margin.
 */
export const TWIN_POSTER_CARD = {
  left: 72,
  top: 1068,
  width: 936,
  height: 420,
  radius: 40,
  padY: 44,
  padX: 48,
  mark: 112,
  markGap: 24,
  name: 52,
  tag: 26,
  scan: 36,
  sub: 28,
  qr: 330,
  qrMargin: 16,
  columnGap: 24,
} as const;

/** The background of each line, as the files sit in assets/plopi-share/. */
export const TWIN_POSTER_BACKGROUNDS: Readonly<Record<TwinShareLineId, string>> = {
  1: 'b01.jpg',
  4: 'b04.jpg',
  5: 'b05.jpg',
  7: 'b07.jpg',
  10: 'b10.jpg',
  13: 'b13.jpg',
};

/** The words on the personal card. The picture is Chinese like its six lines, so they are too, in either app language. */
export const TWIN_POSTER_WORDS = {
  tag: 'AI 分身',
  scan: '扫一扫，和我的 AI 分身聊',
  sub: '对方不用装 App',
} as const;

/** 「林的 Plopi」, 「Lin 的 Plopi」 (zh-name spacing, like the web card title); 「我的 Plopi」 when the card shows no name. */
export function twinPosterTitle(name: string | null | undefined): string {
  const spaced = zhNameV1(name, { leading: false });
  return spaced ? `${spaced}的 Plopi` : '我的 Plopi';
}

export interface TwinPosterModel {
  /** The name the public card shows (the mark's initial and its accessible name), or null. */
  name: string | null;
  /** 「<名字>的 Plopi」. */
  title: string;
  /** The card page with `via=twin_card&ch=poster`: the QR code on the picture. */
  qrLink: string;
  /** The card page with `via=twin_card&ch=mobile`: what 发链接 sends. */
  shareLink: string;
}

/**
 * The picture's contents, or null when there must be no picture: the card is not open to visitors right now (private,
 * paused, withdrawn, not read yet) or the read is for another account.
 */
export function twinPosterModel(input: {
  card: MobileTwinPublicCard | null | undefined;
  agentAccountId: string | null | undefined;
  shareRoute?: string | null;
  baseUrl?: string;
}): TwinPosterModel | null {
  const { card, agentAccountId } = input;
  if (!card || !canShareTwinCard(card, agentAccountId)) return null;
  const page = twinCardShareUrl(agentAccountId, { shareRoute: input.shareRoute, baseUrl: input.baseUrl });
  if (!page) return null;
  const name = card.creatorName?.trim() || null;
  return { name, title: twinPosterTitle(name), qrLink: twinCardAttributedLink(page, 'poster'), shareLink: twinCardAttributedLink(page, 'mobile') };
}

/** The line on page `index` of the picker (page 0 is line 1, the default); outside the six, the nearest end. */
export function twinPosterLineAt(index: number): TwinShareLineId {
  const at = Number.isFinite(index) ? Math.min(Math.max(Math.round(index), 0), TWIN_SHARE_LINES.length - 1) : 0;
  return TWIN_SHARE_LINES[at].id;
}

/**
 * Capture options for a picture of exactly 1080 × 1620 pixels. react-native-view-shot takes the size in pixels on Android
 * and in points on iOS (it draws at the screen scale there), so iOS gets it divided by the pixel ratio. JPEG: a fraction of
 * the PNG size for a photo-like background, and what chat apps keep anyway.
 */
export function twinPosterCaptureOptions(platform: string, pixelRatio: number): {
  format: 'jpg';
  quality: number;
  result: 'tmpfile';
  width: number;
  height: number;
} {
  const ratio = platform === 'ios' && Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return { format: 'jpg', quality: 0.92, result: 'tmpfile', width: TWIN_POSTER_SIZE.width / ratio, height: TWIN_POSTER_SIZE.height / ratio };
}

/** The share page's own words (both languages; the picture's are in TWIN_POSTER_WORDS). */
export const TWIN_SHARE_WORDS = {
  title: { zh: '分享我的 Plopi', en: 'Share my Plopi' },
  close: { zh: '关闭', en: 'Close' },
  hint: { zh: '左右滑，换一句。发链接时，开头也是这一句。', en: 'Swipe left or right for another picture.' },
  sendLink: { zh: '发链接', en: 'Send link' },
  sendPicture: { zh: '发图片', en: 'Send picture' },
  save: { zh: '存到相册', en: 'Save to photos' },
  making: { zh: '正在出图…', en: 'Making the picture…' },
  saving: { zh: '正在存…', en: 'Saving…' },
  pictureFailed: { zh: '没能出图，请再试一次。', en: 'Could not make the picture; please try again.' },
  notPublic: {
    zh: '名片还没公开，暂时不能分享。公开以后，这里能发链接、发图片、存到相册。',
    en: 'Your card is not public yet, so there is nothing to share. Once it is public you can send the link or a picture, or save it, here.',
  },
  readFailed: { zh: '读不到公开名片，请稍后再试。', en: 'Could not read your public card; please try again later.' },
  retry: { zh: '再试一次', en: 'Try again' },
  pager: { zh: '分享图', en: 'Share picture' },
} as const satisfies Record<string, Copy>;

/** 「第 2 句，共 6 句」: the picker's place, for screen readers. */
export function twinPosterPlace(index: number): Copy {
  const at = TWIN_SHARE_LINES.findIndex((line) => line.id === twinPosterLineAt(index)) + 1;
  return { zh: `第 ${at} 句，共 ${TWIN_SHARE_LINES.length} 句`, en: `Picture ${at} of ${TWIN_SHARE_LINES.length}` };
}
