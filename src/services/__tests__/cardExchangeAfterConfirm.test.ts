/**
 * C-86 #2 (G showed the code on iOS, B scanned on the web):
 * - once both had confirmed, G's page read 「已互相确认 / 对方没有设名字。…」, the sentence B's side gets, instead of
 *   「对方：QATwinB」: the server forgets both names when both books have the entry. The used code was still on screen.
 * - 关闭 right after showing the code left the code usable: B could still scan it a minute later.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const panel = read('src/components/CardExchangePanel.tsx');
const qr = read('src/screens/four-zone/TwinQrScreen.tsx');
const web = read('frontend/components/relationships/CardExchange.tsx');

describe('after both confirm, the page that showed the code', () => {
  it('keeps the name it showed while checking, on the phone and on the web', () => {
    for (const code of [panel, web]) {
      expect(code).toContain('if (view?.counterpartName) seenName.current = view.counterpartName;');
      expect(code).toContain('const counterpartName = view?.counterpartName ?? seenName.current;');
      expect(code).toMatch(/\{counterpartName \? `\$\{t\(\{ (en: 'With: ', zh: '对方：'|zh: '对方：', en: 'With: ') \}\)\}\$\{counterpartName\}` : t\(CARD_EXCHANGE_NO_NAME_COPY_V1\)\}/);
      expect(code).not.toContain('{view.counterpartName ? ');
    }
  });

  it('no longer shows a code that was scanned, settled or expired', () => {
    expect(qr).toContain("const codeUsed = exchangeRef !== null && exchangeState !== null && exchangeState !== 'open';");
    expect(qr).toMatch(/\{codeUsed \? null : \(\n\s+<>\n\s+<View style=\{styles\.qr\}/);
    expect(qr).toContain('<CardExchangePanel exchangeRef={exchangeRef} onState={setExchangeState} />');
    expect(panel).toContain('if (state) onState?.(state);');
  });
});

describe('leaving the code page calls the code off, as 取消 does', () => {
  it('on unmount, while the code can still be used and no confirm is on its way', () => {
    expect(panel).toContain("export const cardExchangeLive = (state: CardExchangeShownStateV1 | undefined) => state === 'open' || state === 'claimed';");
    expect(panel).toContain('leaveRef.current = { live: cardExchangeLive(state), confirming: confirm.isPending };');
    expect(panel).toContain('if (leaveRef.current.live && !leaveRef.current.confirming) void mobileCardExchangeClient().cancel(exchangeRef).catch(() => undefined);');
    // 关闭 only leaves; the unmount does the calling off, so the back key and the swipe do it too.
    expect(qr).toContain("const close = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TwinHome'));");
  });
});
