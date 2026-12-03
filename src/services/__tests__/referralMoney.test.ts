/**
 * A-5 (T-17, T-18): the receipt and 「我要分成」 on the phone, test mode only, as the web (receipt page, L9OrdersPanel
 * ShareBlock and LinkedOrdersBlock). The words are the web's; every request is the one the server reads.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import { decodeIntroductionShareOptinRequestV1 } from '../../../shared/types/l9-orders';
import * as webLabels from '../../../frontend/lib/l9-orders/labels';
import { createMobileIntroductionsClient } from '../introductions';
import {
  REFERRAL_LICENSED_NOTE_WORDS,
  REFERRAL_ORDER_NEXT_WORDS,
  REFERRAL_RECEIPT_REASON_WORDS,
  REFERRAL_RECEIPT_WORDS,
  REFERRAL_SHARE_CATEGORY_WORDS,
  REFERRAL_SHARE_STATE_WORDS,
  REFERRAL_SHARE_WORDS,
  REFERRAL_TEST_MODE_WORDS,
  formatShareBps,
  receiptLocalTime,
  referralLinkedOrderWords,
  referralShareAgreedWords,
  referralShareFailureWords,
  referralShareRates,
  referralShareSideWords,
} from '../referralMoneyWords';

const ROOT = path.join(__dirname, '../../..');
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n');
const ID = '811b3c23-ef7d-433d-ba73-45464e403048';
const OTHER = '1a2b3c4d-5e6f-4a1b-9c2d-aabbccddeeff';

function client(answer: (request: HttpRequestV1) => HttpResponseV1) {
  const requests: HttpRequestV1[] = [];
  const transport = { request: async (request: HttpRequestV1): Promise<HttpResponseV1> => (requests.push(request), answer(request)) };
  const api = createMobileIntroductionsClient({ transport, baseUrl: 'https://api.example/api', webOrigin: 'https://www.example', token: () => 'tok' });
  return { api, requests };
}
const ok = (body: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body });
const side = (want: boolean, bps: number | null, withdrawn = false) => ({ want, withdrawn, bps });
const status = (extra: Record<string, unknown> = {}) => ({
  schemaVersion: 1, introductionId: ID, yourParty: 'a', yours: side(false, null), theirs: side(false, null), agreed: false, agreedBps: null, capBps: 1000, ...extra,
});

describe('the words are the web ones', () => {
  it('share states, service kinds, the licensed note, test mode', () => {
    expect(REFERRAL_SHARE_STATE_WORDS).toEqual(webLabels.SHARE_STATE_COPY);
    expect(REFERRAL_SHARE_CATEGORY_WORDS).toEqual(webLabels.SHARE_CATEGORY_COPY);
    expect(REFERRAL_LICENSED_NOTE_WORDS).toEqual(webLabels.LICENSED_NOTE_COPY);
    expect(REFERRAL_TEST_MODE_WORDS).toEqual(webLabels.TEST_MODE_COPY);
    expect(referralShareFailureWords('not_found')).toEqual(webLabels.FAILURE_COPY.not_found);
    expect(referralShareFailureWords('conflict')).toEqual(webLabels.FAILURE_COPY.conflict);
    expect(referralShareFailureWords('invalid')).toEqual(webLabels.FAILURE_COPY.invalid);
    expect(referralShareFailureWords('too_many')).toEqual(webLabels.FAILURE_COPY.rate_limited);
    expect(referralShareFailureWords('unavailable')).toEqual(webLabels.FAILURE_COPY.unavailable);
  });

  it('every sentence of the share block is in the web panel', () => {
    const panel = read('frontend/components/l9-orders/L9OrdersPanel.tsx');
    for (const words of Object.values(REFERRAL_SHARE_WORDS)) expect([words.zh, panel.includes(`zh: '${words.zh}', en: '${words.en}'`)]).toEqual([words.zh, true]);
    expect(panel).toContain("mine ? { zh: `你要分成 ${side.bps / 100}%`, en: `You want a ${side.bps / 100}% share` } : { zh: `对方要分成 ${side.bps / 100}%`, en: `They want a ${side.bps / 100}% share` }");
    expect(panel).toContain("zh: `双方都要 ${view.agreedBps / 100}%。之后的测试单会按这个比例记分成，退款时冲回。`");
    expect(referralShareSideWords(side(true, 500), true).zh).toBe('你要分成 5%');
    expect(referralShareSideWords(side(false, null, true), false).zh).toBe('对方已撤回');
    expect(referralShareSideWords(side(false, null), false).zh).toBe('对方还没点');
    expect(referralShareAgreedWords(1000).zh).toBe('双方都要 10%。之后的测试单会按这个比例记分成，退款时冲回。');
    expect(referralShareRates(1000)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(referralShareRates(350)).toEqual([1, 2, 3]);
    const order = { linkId: 'l1', shareState: 'recorded' as const, baseMinor: '45000', shareMinor: '5000', currency: 'SGD', environment: 'test' as const, createdAt: '', updatedAt: '' };
    expect(referralLinkedOrderWords(order).zh).toBe('卖方所得 450.00 SGD · 分成 50.00 SGD · 分成已记账 · 测试单');
    expect(panel).toContain('zh: `卖方所得 ${money(item.baseMinor, item.currency)} · 分成 ${money(item.shareMinor, item.currency)} · ${SHARE_STATE_COPY[item.shareState].zh}${item.environment === \'test\' ? \' · 测试单\' : \'\'}`');
  });

  it('every sentence of the receipt is the web page\'s (except the one that points to the web for check links)', () => {
    const page = read('frontend/pages/introductions/receipt.tsx');
    const receiptClient = read('frontend/lib/introductions/receipt-client.ts');
    for (const [name, words] of Object.entries(REFERRAL_RECEIPT_WORDS)) {
      if (name === 'shareOnWeb' || name === 'open' || name === 'hide') continue;
      expect([name, page.includes(`zh: '${words.zh}', en: '${words.en}'`)]).toEqual([name, true]);
    }
    for (const [reason, words] of Object.entries(REFERRAL_RECEIPT_REASON_WORDS)) {
      expect([reason, receiptClient.includes(`${reason}: { zh: '${words.zh}', en: '${words.en}' }`)]).toEqual([reason, true]);
    }
    expect([formatShareBps(500), formatShareBps(250), formatShareBps(1000)]).toEqual(['5%', '2.5%', '10%']);
  });

  // QA-21 (12-01, qa-android q2-a12-receipt): 「成立时间：2026-11-23 10:04 UTC」 while every other time on the phone is local.
  it('the time the receipt started is the phone\'s local time, as 授权历史 writes it; the web page keeps UTC', () => {
    const at = '2026-12-01T07:05:20.123Z';
    const d = new Date(at);
    const two = (n: number) => String(n).padStart(2, '0');
    expect(receiptLocalTime(at)).toBe(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`);
    expect(receiptLocalTime(at)).not.toContain('UTC');
    expect(receiptLocalTime('not a time')).toBe('not a time');
    expect(read('src/screens/four-zone/TwinReferralMoney.tsx')).toContain('{line(W.startedAt, receiptLocalTime(view.claims.activated_at))}');
    expect(read('frontend/pages/introductions/receipt.tsx')).toContain("replace('T', ' ')} UTC`");
  });
});

describe('the requests', () => {
  it('receipt view: GET /introductions/:id/receipt/view, about this introduction only', async () => {
    const view = { schemaVersion: 1, introductionId: OTHER };
    const { api, requests } = client(() => ok(view));
    await expect(api.receiptView(ID)).rejects.toMatchObject({ failure: 'unreadable' });
    expect(requests[0]).toMatchObject({ method: 'GET', path: `https://api.example/api/introductions/${ID}/receipt/view` });
    await expect(client(() => ({ status: 404, headers: {}, body: null })).api.receiptView(ID)).rejects.toMatchObject({ failure: 'not_found' });
    const bad = client(() => ok(view));
    await expect(bad.api.receiptView('../x')).rejects.toMatchObject({ failure: 'not_found' });
    expect(bad.requests).toHaveLength(0);
  });

  it('share: read, click (the body the server decodes), withdraw', async () => {
    const answers = [status(), status({ yours: side(true, 1000) }), status({ yours: side(false, null, true) })];
    const { api, requests } = client(() => ok(answers.shift()));
    await expect(api.shareStatus(ID)).resolves.toMatchObject({ yourParty: 'a', capBps: 1000 });
    await expect(api.shareWant(ID, 1000, 'photography_video')).resolves.toMatchObject({ yours: { want: true, bps: 1000 } });
    await expect(api.shareWithdraw(ID)).resolves.toMatchObject({ yours: { withdrawn: true } });
    expect(requests.map((r) => [r.method, r.path.replace('https://api.example/api', '')])).toEqual([
      ['GET', `/introductions/${ID}/share-optin`],
      ['POST', `/introductions/${ID}/share-optin`],
      ['POST', `/introductions/${ID}/share-optin/withdraw`],
    ]);
    expect(decodeIntroductionShareOptinRequestV1(requests[1].body)).toEqual({ ok: true, value: { schemaVersion: 1, bps: 1000, category: 'photography_video' } });
  });

  it('a click the server would refuse is refused here, without a request; an answer about another one is unreadable', async () => {
    const { api, requests } = client(() => ok(status()));
    await expect(api.shareWant(ID, 1001, 'design_creative')).rejects.toMatchObject({ failure: 'invalid', reasonCode: 'share_over_cap' });
    await expect(api.shareWant(ID, 0, 'design_creative')).rejects.toMatchObject({ failure: 'invalid' });
    await expect(api.shareWant(ID, 500, 'legal' as never)).rejects.toMatchObject({ failure: 'invalid', reasonCode: 'licensed_industry' });
    expect(requests).toHaveLength(0);
    await expect(client(() => ok(status({ introductionId: OTHER }))).api.shareStatus(ID)).rejects.toMatchObject({ failure: 'unreadable' });
    await expect(client(() => ({ status: 409, headers: {}, body: { code: 'SHARE_OPTIN_BPS_MISMATCH' } })).api.shareWant(ID, 500, 'design_creative')).rejects.toMatchObject({ failure: 'conflict', code: 'SHARE_OPTIN_BPS_MISMATCH' });
  });

  it('linked orders: GET /introductions/:id/orders through the shared decoder', async () => {
    const item = { linkId: '0f3c2a4e-1b2c-4d5e-8f60-112233445566', shareState: 'recorded', baseMinor: '45000', shareMinor: '5000', currency: 'SGD', environment: 'test', createdAt: '2026-12-01T07:00:00.000Z', updatedAt: '2026-12-01T07:10:00.000Z' };
    const { api, requests } = client(() => ok({ items: [item] }));
    await expect(api.linkedOrders(ID)).resolves.toEqual({ items: [item] });
    expect(requests[0]).toMatchObject({ method: 'GET', path: `https://api.example/api/introductions/${ID}/orders` });
    await expect(client(() => ok({ items: [{ ...item, buyerEmail: 'x@y.z' }] })).api.linkedOrders(ID)).rejects.toMatchObject({ failure: 'unreadable' });
  });
});

describe('the page', () => {
  const screen = read('src/screens/four-zone/TwinReferralsScreen.tsx');
  const block = read('src/screens/four-zone/TwinReferralMoney.tsx');

  it('both kinds of referral show it once they started, for either side', () => {
    expect(screen).toContain("{item.status === 'active' || item.status === 'closed' ? <ReferralMoneyBlock introductionId={item.id} active={item.status === 'active'} styles={styles} t={t} /> : null}");
    expect(screen).toContain("{item.role !== 'invited' && (item.status === 'active' || item.status === 'closed') ? (");
    expect(screen.match(/<ReferralMoneyBlock /g)).toHaveLength(2);
  });

  it('test mode is said first; a 404 hides a part; a click only while active; withdrawing asks first', () => {
    expect(block).toContain('<Text style={styles.label}>{t(REFERRAL_TEST_MODE_WORDS)}</Text>');
    expect(block.match(/referralBlockHidden\((status|orders)\.error\)/g)).toHaveLength(2);
    expect(block).toContain('{active && !view.yours.want && !view.yours.withdrawn && rates.length > 0 ? (');
    expect(block).toContain('{view.yours.want && !confirming ? (');
    expect(block).toContain('onPress={() => void run(() => mobileIntroductionsClient().shareWithdraw(introductionId))}');
    expect(block).toContain('void run(() => mobileIntroductionsClient().shareWant(introductionId, rate * 100, category))');
    // the cache keys carry the account, like every referral read (换账号, C-105 #8)
    expect(block).toContain('share: (id: string, userId: string | null) => [...REFERRALS_KEY, \'share\', id, userId] as const,');
  });

  it('the receipt shows the rate of the two clicks when the share choice is there, the signed one otherwise', () => {
    expect(block).toContain('const shareText = share === null ? formatShareBps(view.claims.share_bps) : share.agreed && share.agreedBps !== null ? t(referralReceiptBothWantWords(share.agreedBps)) : t(W.byChoices);');
    // R13 B1 T-18: the one web link is the quote page (the deposit is paid from the quote link); no public check link is made here.
    expect(block.match(/Linking\.openURL/g)).toHaveLength(1);
    expect(block).toContain('onPress={() => void Linking.openURL(webUrl).catch(() => undefined)}');
    expect(block).toContain('const webUrl = getTwinIncomeWebUrl(agentAccountId || null);');
  });

  it('R13 B1 T-18: nothing linked yet says what comes next (quote on the web, active only); a recorded share opens 收入与回执', () => {
    // Only the receiving side (party b) quotes the client: the introducer gets no quote link.
    expect(block).toContain("{orders.data.items.length === 0 && active && receiver && webUrl ? (");
    expect(block).toContain("const receiver = share.data?.yourParty === 'b';");
    expect(block).toContain("const recorded = orders.data.items.some((item) => item.shareState === 'recorded' || item.shareState === 'reversed');");
    expect(block).toContain("onPress={() => navigation.navigate('TwinIncome')}");
    expect(REFERRAL_ORDER_NEXT_WORDS.ordersEmptyNext.zh).toContain('分成已记账');
    expect(REFERRAL_ORDER_NEXT_WORDS.seeIncome.zh).toContain('收入与回执');
  });
});
