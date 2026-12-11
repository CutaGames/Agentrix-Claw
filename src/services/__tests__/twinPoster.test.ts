/**
 * E362 B1: the twin card's 分享 gives three things, 发链接, 发图片 and 存到相册 (TwinShareScreen). The picture is one of the
 * six backgrounds the owner kept with the personal card on it (share-templates-spec section 3). What it may show is
 * decided in twinPoster.ts (tested here directly); the screens are read as source (mobile jest renders no React Native).
 *
 * The rule that matters most: a card a visitor cannot open right now gets no picture, and the page decides that from its
 * own read of the public card, not from what it was opened with.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { DEVELOPER_WORD_PATTERN_V1 } from '../../../shared/types/developer-words';
import { readShareAttributionQueryV0 } from '../../../shared/types/share-attribution';
import { TWIN_SHARE_LINES, twinCardShareMessage, twinCardShareUrl, type MobileTwinPublicCard } from '../twinCard';
import {
  TWIN_POSTER_BACKGROUNDS,
  TWIN_POSTER_CARD,
  TWIN_POSTER_SIZE,
  TWIN_POSTER_WORDS,
  TWIN_SHARE_WORDS,
  twinPosterCaptureOptions,
  twinPosterLineAt,
  twinPosterModel,
  twinPosterPlace,
  twinPosterTitle,
} from '../twinPoster';
import { SHARE_PICTURE_SAVE_WORDS, saveSharePicture, type PhotoLibraryWriter } from '../sharePicture';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const AGENT = '6f1c2b1e-3a4d-4c5e-8f60-718293a4b5c6';
const WEB = 'https://www.agentrix.top';

function card(over: Partial<MobileTwinPublicCard> = {}): MobileTwinPublicCard {
  return {
    state: 'available',
    reasonCode: null,
    creatorName: '林',
    topics: ['手冲咖啡'],
    offers: ['上门烘焙课'],
    askHuman: [],
    aiDisclosure: { zh: '这是 AI 分身', en: 'This is an AI twin' },
    ...over,
  };
}

function query(link: string): Record<string, string> {
  return Object.fromEntries(new URL(link).searchParams.entries());
}

/** Width and height from a JPEG's frame header. */
function jpegSize(file: string): { width: number; height: number } | null {
  const bytes = fs.readFileSync(file);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

describe('no picture unless a visitor can open the card now (B1, the negative case)', () => {
  it.each([
    ['paused', card({ state: 'paused', creatorName: null })],
    ['not published or withdrawn', card({ state: 'unavailable', creatorName: null })],
    ['not read', null],
    ['not read yet', undefined],
  ])('%s: no model, so nothing to draw, send or save', (_label, value) => {
    expect(twinPosterModel({ card: value, agentAccountId: AGENT, baseUrl: WEB })).toBeNull();
  });

  it('a read for no account, or one that is not an account id, gives no model either', () => {
    expect(twinPosterModel({ card: card(), agentAccountId: '', baseUrl: WEB })).toBeNull();
    expect(twinPosterModel({ card: card(), agentAccountId: 'AGT-1', baseUrl: WEB })).toBeNull();
    expect(twinPosterModel({ card: card(), agentAccountId: null, baseUrl: WEB })).toBeNull();
  });

  it('the share page draws from its own read made after it opened, and from nothing else', () => {
    const screen = read('src/screens/four-zone/TwinShareScreen.tsx');
    expect(screen).toContain("queryKey: ['four-zone', 'twin-public-card', agentAccountId],");
    expect(screen).toContain('queryFn: () => fetchTwinPublicCard(agentAccountId),');
    expect(screen).toContain("refetchOnMount: 'always',");
    expect(screen).toContain("const card = fresh && publicCard.data?.kind === 'ready' ? publicCard.data.data : null;");
    expect(screen).toContain('const fresh = publicCard.isFetchedAfterMount;');
    expect(screen).toContain('const poster = twinPosterModel({ card, agentAccountId, shareRoute });');
    // The pictures and the buttons are only in the branch after "no model".
    expect(screen.indexOf('<TwinSharePosterPager')).toBeGreaterThan(screen.indexOf('} else if (!poster) {'));
    expect(screen.split('<TwinSharePosterPager')).toHaveLength(2);
    // A capture without a model, or before the background has drawn, makes nothing.
    expect(screen).toContain('if (!poster || !loaded.includes(index)) return null;');
    expect(screen).toContain('const pictureReady = poster !== null && loaded.includes(index) && busy === null;');
    expect(screen.match(/captureShareCardImage\(/g)).toHaveLength(1);
    // The public read sends no token: the card service reads it as a visitor would (twinCard.test.ts pins that).
    expect(screen).not.toMatch(/Authorization|getApiConfig|useAuthStore/);
  });
});

describe('what the picture shows for an open card', () => {
  const model = twinPosterModel({ card: card(), agentAccountId: AGENT, baseUrl: WEB });
  const page = twinCardShareUrl(AGENT, { baseUrl: WEB }) as string;

  it('the name on the card, 「<名字>的 Plopi」, and the two links; no topic, service or anything else from the card', () => {
    expect(model).toEqual({
      name: '林',
      title: '林的 Plopi',
      qrLink: `${page}?via=twin_card&ch=poster`,
      shareLink: `${page}?via=twin_card&ch=mobile`,
    });
    expect(JSON.stringify(model)).not.toMatch(/手冲咖啡|上门烘焙课|AI 分身/);
  });

  it('the QR code on the picture is the card page with the closed pair via=twin_card, ch=poster, and nothing about who', () => {
    expect(query(model?.qrLink ?? WEB)).toEqual({ via: 'twin_card', ch: 'poster' });
    expect(readShareAttributionQueryV0(query(model?.qrLink ?? WEB))).toEqual({ via: 'twin_card', ch: 'poster' });
    expect(query(model?.shareLink ?? WEB)).toEqual({ via: 'twin_card', ch: 'mobile' });
    expect(model?.qrLink).not.toContain('林');
  });

  it('follows the server\'s share route like the rest of the phone (an external id page)', () => {
    const external = twinPosterModel({ card: card(), agentAccountId: AGENT, shareRoute: '/share/agent/AGT-1788741684866-zt41az12', baseUrl: WEB });
    expect(external?.qrLink).toBe(`${WEB}/share/agent/AGT-1788741684866-zt41az12?via=twin_card&ch=poster`);
    const stranger = twinPosterModel({ card: card(), agentAccountId: AGENT, shareRoute: '/share/agent/aaaaaaaa-1111-4222-8333-444444444444', baseUrl: WEB });
    expect(stranger?.qrLink).toBe(`${page}?via=twin_card&ch=poster`);
  });

  it('the title spaces a Latin name like the web card title, and says 「我的 Plopi」 without a name', () => {
    expect(twinPosterTitle('林')).toBe('林的 Plopi');
    expect(twinPosterTitle('Lin')).toBe('Lin 的 Plopi');
    expect(twinPosterTitle('小林 Lin')).toBe('小林 Lin 的 Plopi');
    for (const none of ['', '   ', null, undefined]) expect(twinPosterTitle(none)).toBe('我的 Plopi');
    expect(twinPosterModel({ card: card({ creatorName: '  ' }), agentAccountId: AGENT, baseUrl: WEB })).toMatchObject({ name: null, title: '我的 Plopi' });
  });

  it('the words on the card are the QR page\'s, in Chinese like the six lines', () => {
    expect(TWIN_POSTER_WORDS).toEqual({ tag: 'AI 分身', scan: '扫一扫，和我的 AI 分身聊', sub: '对方不用装 App' });
    const qr = read('src/screens/four-zone/TwinQrScreen.tsx');
    expect(qr).toContain(`'${TWIN_POSTER_WORDS.scan}'`);
    expect(qr).toContain(`'${TWIN_POSTER_WORDS.sub}'`);
  });
});

describe('picking a line (左右滑, line 1 first) and what 发链接 sends', () => {
  it('page n is the nth of the six lines, in the owner\'s order; anything outside is the nearest end', () => {
    expect(TWIN_SHARE_LINES.map((_line, at) => twinPosterLineAt(at))).toEqual([1, 4, 5, 7, 10, 13]);
    expect(twinPosterLineAt(-1)).toBe(1);
    expect(twinPosterLineAt(99)).toBe(13);
    expect(twinPosterLineAt(Number.NaN)).toBe(1);
    expect(twinPosterPlace(1)).toEqual({ zh: '第 2 句，共 6 句', en: 'Picture 2 of 6' });
  });

  it('the line on show starts the A3 text, with the ch=mobile link on its own line', () => {
    const model = twinPosterModel({ card: card(), agentAccountId: AGENT, baseUrl: WEB });
    for (const [at, line] of TWIN_SHARE_LINES.entries()) {
      expect(twinCardShareMessage('zh', model?.shareLink ?? '', twinPosterLineAt(at))).toBe(`${line.zh}这是我的 AI 分身，有事先问它，它答不了的会转给我。\n${model?.shareLink}`);
    }
    const screen = read('src/screens/four-zone/TwinShareScreen.tsx');
    expect(screen).toContain('const line = twinPosterLineAt(index);');
    expect(screen).toContain('Share.share({ message: twinCardShareMessage(lang, poster.shareLink, line) })');
    expect(screen).toContain('const [index, setIndex] = useState(0);');
  });
});

describe('the picture itself (share-templates-spec section 3)', () => {
  it('six backgrounds, one per line, 1080 × 1620 JPEGs in assets/plopi-share, each one required by the poster', () => {
    const poster = read('src/components/TwinSharePoster.tsx');
    expect(Object.keys(TWIN_POSTER_BACKGROUNDS).map(Number)).toEqual(TWIN_SHARE_LINES.map((line) => line.id).sort((a, b) => a - b));
    for (const line of TWIN_SHARE_LINES) {
      const file = TWIN_POSTER_BACKGROUNDS[line.id];
      expect(file).toBe(`b${String(line.id).padStart(2, '0')}.jpg`);
      expect(jpegSize(path.join(ROOT, 'assets', 'plopi-share', file))).toEqual(TWIN_POSTER_SIZE);
      expect(poster).toContain(`${line.id}: require('../../assets/plopi-share/${file}'),`);
    }
    expect(fs.readdirSync(path.join(ROOT, 'assets', 'plopi-share')).sort()).toEqual(Object.values(TWIN_POSTER_BACKGROUNDS).sort());
  });

  it('the personal card sits where the spec puts it, inside the picture, with room for the words next to the code', () => {
    const c = TWIN_POSTER_CARD;
    expect([c.left, c.top, c.width, c.height, c.radius, c.padY, c.padX]).toEqual([72, 1068, 936, 420, 40, 44, 48]);
    expect(c.left + c.width).toBeLessThanOrEqual(TWIN_POSTER_SIZE.width - 72);
    expect(c.top + c.height).toBeLessThan(TWIN_POSTER_SIZE.height - 100);
    expect(c.qr).toBeLessThanOrEqual(c.height - 2 * c.padY + 2);
    expect(c.width - 2 * c.padX - c.qr - c.columnGap).toBeGreaterThan(c.mark + c.markGap + 300);
  });

  it('the pager does not grow past one picture, so the three buttons stay on screen (preview 579 walk, 411 x 914 dp)', () => {
    const poster = read('src/components/TwinSharePoster.tsx').replace(/\r\n/g, '\n');
    // A horizontal ScrollView has flexGrow 1 by default; without this it took the whole height and hid the buttons.
    expect(poster).toMatch(/horizontal\n\s+pagingEnabled[\s\S]*?style=\{styles\.scroller\}\n\s+>/);
    expect(poster).toContain('scroller: { flexGrow: 0 },');
  });

  it('draws the twin mark, the name, the tag, the QR code with the poster link and the two lines', () => {
    const poster = read('src/components/TwinSharePoster.tsx');
    expect(poster).toContain('<TwinAvatar name={name} size={px(c.mark)} scheme="light" background={CARD_BG} />');
    expect(poster).toContain('<QRCode value={qrLink}');
    for (const key of ['tag', 'scan', 'sub']) expect(poster).toContain(`{TWIN_POSTER_WORDS.${key}}`);
    expect(poster).toContain('{title}');
    expect(poster).toContain('collapsable={false}');
  });

  it('is captured at exactly 1080 × 1620: pixels on Android, points at the screen scale on iOS', () => {
    expect(twinPosterCaptureOptions('android', 2.625)).toEqual({ format: 'jpg', quality: 0.92, result: 'tmpfile', width: 1080, height: 1620 });
    expect(twinPosterCaptureOptions('ios', 3)).toMatchObject({ width: 360, height: 540 });
    expect(twinPosterCaptureOptions('ios', 2)).toMatchObject({ width: 540, height: 810 });
    expect(twinPosterCaptureOptions('ios', 0)).toMatchObject({ width: 1080, height: 1620 });
  });
});

describe('存到相册: add-only access, nothing read, nothing kept', () => {
  function library(granted: boolean, fail: 'ask' | 'save' | null = null) {
    const lib = {
      requestPermissionsAsync: jest.fn(async (_writeOnly?: boolean) => {
        if (fail === 'ask') throw new Error('no module');
        return { granted };
      }),
      saveToLibraryAsync: jest.fn(async (_uri: string) => {
        if (fail === 'save') throw new Error('disk full');
      }),
    };
    return lib as typeof lib & PhotoLibraryWriter;
  }

  it('asks for write-only access once and saves the captured file', async () => {
    const lib = library(true);
    await expect(saveSharePicture('file:///cache/poster.jpg', lib)).resolves.toBe('saved');
    expect(lib.requestPermissionsAsync.mock.calls).toEqual([[true]]);
    expect(lib.saveToLibraryAsync.mock.calls).toEqual([['file:///cache/poster.jpg']]);
  });

  it('refused: nothing is saved', async () => {
    const lib = library(false);
    await expect(saveSharePicture('file:///cache/poster.jpg', lib)).resolves.toBe('denied');
    expect(lib.saveToLibraryAsync).not.toHaveBeenCalled();
  });

  it('no picture, or a failure on the way, saves nothing and says so', async () => {
    for (const uri of [null, undefined, '']) {
      const lib = library(true);
      await expect(saveSharePicture(uri, lib)).resolves.toBe('failed');
      expect(lib.requestPermissionsAsync).not.toHaveBeenCalled();
      expect(lib.saveToLibraryAsync).not.toHaveBeenCalled();
    }
    const asking = library(true, 'ask');
    await expect(saveSharePicture('file:///cache/poster.jpg', asking)).resolves.toBe('failed');
    expect(asking.saveToLibraryAsync).not.toHaveBeenCalled();
    await expect(saveSharePicture('file:///cache/poster.jpg', library(true, 'save'))).resolves.toBe('failed');
  });

  it('the share page passes expo-media-library in and uses nothing else of it', () => {
    const screen = read('src/screens/four-zone/TwinShareScreen.tsx');
    expect(screen).toContain("import * as MediaLibrary from 'expo-media-library';");
    expect(screen).toContain('const result = await saveSharePicture(await capture(), MediaLibrary);');
    expect(screen.match(/MediaLibrary/g)).toHaveLength(2);
    expect(read('src/services/sharePicture.ts')).toContain('(await library.requestPermissionsAsync(true)).granted === true');
  });
});

describe('发图片: ShareCardView\'s capture and share sheet', () => {
  it('ShareCardView keeps both steps and uses them itself', () => {
    const view = read('src/components/ShareCardView.tsx');
    expect(view).toContain('export async function captureShareCardImage(');
    expect(view).toContain('export async function shareCardImage(');
    expect(view).toContain("const uri = canShare ? await captureShareCardImage(viewShotRef.current, { format: 'png', quality: 1, result: 'tmpfile' }) : null;");
    expect(view).toContain("await shareCardImage(uri, { mimeType: 'image/png', dialogTitle: t({ en: 'Share Poster', zh: '分享海报' }) });");
  });

  it('the share page captures the picture on show and hands the JPEG to the share sheet', () => {
    const screen = read('src/screens/four-zone/TwinShareScreen.tsx');
    expect(screen).toContain('return captureShareCardImage(posters.current[index], twinPosterCaptureOptions(Platform.OS, PixelRatio.get()));');
    expect(screen).toContain("await shareCardImage(uri, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: t(TWIN_SHARE_WORDS.sendPicture) })");
  });
});

describe('where the page is and how it opens', () => {
  it('a full-screen page in the 分身 stack, in every build, padding itself like the QR page', () => {
    const navigator = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(navigator).toContain('<TwinStack.Screen name="TwinShare" component={TwinShareScreen} options={{ headerShown: false, presentation: \'fullScreenModal\' }} />');
    expect(navigator).toContain('\n  TwinShare: TwinShareParams;\n');
    expect(navigator).toContain("import { TwinShareScreen, type TwinShareParams } from '../../screens/four-zone/TwinShareScreen';");
    const line = navigator.split('\n').find((text) => text.includes('name="TwinShare"')) ?? '';
    expect(line.trimStart().startsWith('<TwinStack.Screen')).toBe(true);
    const screen = read('src/screens/four-zone/TwinShareScreen.tsx');
    expect(screen).toContain("screenShellPadding('full', Platform.OS, useSafeAreaInsets())");
    expect(screen).toContain("navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TwinHome')");
  });

  it('the twin home and the card page open it for their card; neither shares text on its own any more', () => {
    const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
    expect(home).toContain("navigation.navigate('TwinShare', { agentAccountId, shareRoute });");
    const publish = read('src/screens/four-zone/TwinEveryonePublishScreen.tsx');
    expect(publish).toContain("navigation.navigate('TwinShare', { agentAccountId: twin.agentAccountId, shareRoute: card.shareRoute })");
    for (const source of [home, publish]) expect(source).not.toMatch(/Share\.share\(/);
  });
});

describe('the words', () => {
  const words = [...Object.values(TWIN_SHARE_WORDS), ...Object.values(SHARE_PICTURE_SAVE_WORDS)];

  it('every line in both languages; the Chinese has no English word but the names Plopi and Agentrix', () => {
    expect(words.length).toBeGreaterThan(15);
    for (const copy of words) {
      expect(copy.zh).toMatch(/[\u4e00-\u9fff]/);
      expect(copy.en.trim().length).toBeGreaterThan(0);
      expect(copy.zh.replace(/Plopi|Agentrix/g, '')).not.toMatch(/[A-Za-z]/);
    }
  });

  it('no developer wording, no reward or money talk', () => {
    for (const copy of [...words, ...Object.values(TWIN_POSTER_WORDS).map((text) => ({ zh: text, en: text }))]) {
      expect(DEVELOPER_WORD_PATTERN_V1.test(copy.zh)).toBe(false);
      expect(DEVELOPER_WORD_PATTERN_V1.test(copy.en)).toBe(false);
      expect(copy.zh).not.toMatch(/邀请有奖|奖励|返现|返钱|佣金|赚|红包|钱/);
      expect(copy.en).not.toMatch(/reward|earn|cash|money|commission|bonus/i);
    }
  });
});
