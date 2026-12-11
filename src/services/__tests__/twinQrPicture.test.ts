/**
 * E362 B2: the QR page gains 存成图片. It saves what the page shows (the mark, the name, the code, its two lines and
 * Plopi by Agentrix) to the phone's photos, with ShareCardView's capture and add-only access. Read as source: mobile
 * jest renders no React Native.
 *
 * Negative cases first: no picture of a card that is not public, and never of a one-time swap code.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { SHARE_PICTURE_CAPTURE, SHARE_PICTURE_SAVE_WORDS } from '../sharePicture';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const qr = read('src/screens/four-zone/TwinQrScreen.tsx');

describe('存成图片 only for a card a visitor can open now', () => {
  it('checks the card from its own read of the public card, made after the page opened, as a visitor', () => {
    expect(qr).toContain("const agentAccountId = link && !exchangeRef && isSafeTwinAgentId(params.agentAccountId) ? params.agentAccountId : '';");
    expect(qr).toContain("queryKey: ['four-zone', 'twin-public-card', agentAccountId],");
    expect(qr).toContain('queryFn: () => fetchTwinPublicCard(agentAccountId),');
    expect(qr).toContain("refetchOnMount: 'always',");
    expect(qr).toContain(
      "const canSave = agentAccountId !== '' && publicCard.isFetchedAfterMount && canShareTwinCard(publicCard.data?.kind === 'ready' ? publicCard.data.data : null, agentAccountId);",
    );
    expect(qr).not.toMatch(/Authorization|getApiConfig|useAuthStore/);
  });

  it('the button exists only then, never next to a swap code, and saving checks again', () => {
    const actions = qr.slice(qr.indexOf('{link && !exchangeRef ? ('), qr.indexOf('{saved ? ('));
    expect(actions).toContain('{canSave ? (');
    expect(actions.indexOf('testID="twin-qr-save"')).toBeGreaterThan(actions.indexOf('{canSave ? ('));
    expect(qr.split('testID="twin-qr-save"')).toHaveLength(2);
    expect(qr).toMatch(/const save = async \(\) => \{\s*if \(!canSave \|\| saving\) return;/);
  });

  it('the twin home and the card page say which card it is; the swap page does not, so it never gets the button', () => {
    expect(read('src/screens/four-zone/TwinHomeScreen.tsx')).toContain("navigation.navigate('TwinQr', { link: qrLink, name: card.creatorName, agentAccountId })");
    expect(read('src/screens/four-zone/TwinEveryonePublishScreen.tsx')).toContain("navigation.navigate('TwinQr', { link: link.qr, name, agentAccountId: twin.agentAccountId })");
    expect(read('src/screens/four-zone/TwinCardExchangeScreen.tsx')).not.toContain('agentAccountId');
  });
});

describe('what is saved and how', () => {
  it('the picture is the mark, the name, the code, its two lines and the footer; the buttons stay outside it', () => {
    const start = qr.indexOf('<View ref={picture} collapsable={false} style={styles.picture} testID="twin-qr-picture">');
    const end = qr.indexOf('<Text style={styles.foot}>Plopi by Agentrix</Text>');
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const picture = qr.slice(start, end);
    for (const part of ['<TwinAvatar', '<TwinLabel', 'testID="twin-qr-code"', "'扫一扫，和我的 AI 分身聊'", "'对方不用装 App'"]) expect(picture).toContain(part);
    expect(picture).not.toMatch(/TouchableOpacity|Share\.share/);
    expect(qr.indexOf('<View style={styles.actions}>')).toBeGreaterThan(end);
    expect(qr).toContain("picture: { alignSelf: 'stretch', alignItems: 'center', backgroundColor: SCREEN_BG,");
  });

  it('captures that view as a JPEG with ShareCardView and saves it with add-only access', () => {
    expect(SHARE_PICTURE_CAPTURE).toEqual({ format: 'jpg', quality: 0.92, result: 'tmpfile' });
    expect(qr).toContain('setSaved(await saveSharePicture(await captureShareCardImage(picture.current, SHARE_PICTURE_CAPTURE), MediaLibrary));');
    expect(qr).toContain("import * as MediaLibrary from 'expo-media-library';");
    expect(qr.match(/MediaLibrary/g)).toHaveLength(2);
    expect(qr).toContain('{SHARE_PICTURE_SAVE_WORDS[saved][lang]}');
  });

  it('says what happened in both languages', () => {
    expect(SHARE_PICTURE_SAVE_WORDS.saved).toEqual({ zh: '已存到相册。', en: 'Saved to your photos.' });
    expect(qr).toContain("lang === 'zh' ? '存成图片' : 'Save as picture'");
    expect(qr).toContain("lang === 'zh' ? '正在存…' : 'Saving…'");
  });
});
