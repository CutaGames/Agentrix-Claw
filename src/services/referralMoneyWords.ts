/**
 * A-5 (T-17, T-18): the words of the receipt and of 「我要分成」 on the phone, copied from the web so the two say the same
 * (`frontend/lib/l9-orders/labels.ts`, `components/l9-orders/L9OrdersPanel.tsx` ShareBlock / LinkedOrdersBlock,
 * `lib/introductions/receipt-client.ts`, `pages/introductions/receipt.tsx`). referralMoney.test.ts compares them with the
 * web source. Test mode only: nothing here is a real payment. Pure (no React Native import).
 */
import type { IntroductionReceiptCheckReasonV1 } from '../../shared/types/introduction-receipt-view';
import type {
  IntroductionLinkedOrderStateV1,
  IntroductionLinkedOrderV1,
  IntroductionShareCategoryV1,
  IntroductionShareOptinSideV1,
} from '../../shared/types/l9-orders';
import { formatMoney } from '../../shared/types/order-escrow-view';
import { authorizationAuditTime } from './authorizationAuditText';
import type { IntroductionsFailure } from './introductions';

export type Words = { zh: string; en: string };

export const REFERRAL_TEST_MODE_WORDS: Words = { zh: '测试模式：没有真实扣款，也不经过任何支付通道。', en: 'Test mode: nothing is charged and no payment provider is involved.' };

export const REFERRAL_SHARE_STATE_WORDS: Record<IntroductionLinkedOrderStateV1, Words> = {
  recorded: { zh: '分成已记账', en: 'Share recorded' },
  reversed: { zh: '退款后已冲回', en: 'Taken back after a refund' },
  skipped_live: { zh: '不是测试单，没有记分成', en: 'Not a test order; no share recorded' },
  skipped: { zh: '没有记分成', en: 'No share recorded' },
};

export const REFERRAL_SHARE_CATEGORY_WORDS: Record<IntroductionShareCategoryV1, Words> = {
  design_creative: { zh: '设计与创意', en: 'Design and creative work' },
  photography_video: { zh: '摄影与视频', en: 'Photography and video' },
  tutoring_coaching: { zh: '家教与辅导', en: 'Tutoring and coaching' },
  event_planning: { zh: '活动策划', en: 'Event planning' },
  marketing_content: { zh: '营销与内容', en: 'Marketing and content' },
  software_it: { zh: '软件与电脑', en: 'Software and computers' },
  home_services: { zh: '家居服务', en: 'Home services' },
  translation_writing: { zh: '翻译与写作', en: 'Translation and writing' },
  other_unlicensed: { zh: '其他（不需要执照）', en: 'Other (no licence needed)' },
};

export const REFERRAL_LICENSED_NOTE_WORDS: Words = {
  zh: '律师、医疗、投资、保险、会计、地产中介、移民这类要执照的服务不开分成。',
  en: 'Shares are not available for services that need a licence: legal, medical, investment, insurance, accounting, real estate agency, immigration.',
};

export const REFERRAL_SHARE_WORDS = {
  title: { zh: '分成：双方各点一次「要」，比例相同才记', en: 'Share: recorded only when both of you click, at the same rate' },
  rate: { zh: '比例', en: 'Rate' },
  category: { zh: '服务类别', en: 'Kind of service' },
  want: { zh: '我要分成', en: 'I want a share' },
  withdraw: { zh: '撤回我的选择', en: 'Withdraw my click' },
  withdrawWarning: { zh: '撤回后不能恢复，之后的订单不再记分成。', en: 'This cannot be undone; later orders record no share.' },
  withdrawConfirm: { zh: '确定撤回', en: 'Yes, withdraw' },
  unreadable: { zh: '暂时读不到分成的选择，请稍后刷新。', en: 'The share choices cannot be read right now; refresh later.' },
  ordersTitle: { zh: '关联的订单', en: 'Linked orders' },
  ordersEmpty: { zh: '还没有关联的订单。', en: 'No linked orders yet.' },
  ordersUnreadable: { zh: '暂时读不到关联的订单，请稍后刷新。', en: 'The linked orders cannot be read right now; refresh later.' },
} as const;

/** The web's FAILURE_COPY for what the share click can come back with (by the App's failure kinds). */
export function referralShareFailureWords(failure: IntroductionsFailure): Words {
  if (failure === 'not_found') return { zh: '这个链接已失效，或者已经用过了。如果你觉得不该这样，请联系把链接发给你的人。', en: 'This link is no longer valid, or it has been used. If that seems wrong, please ask the person who sent it to you.' };
  if (failure === 'too_many') return { zh: '试得太多了，请过一小时再试。', en: 'Too many tries. Please try again in an hour.' };
  if (failure === 'conflict') return { zh: '这一步现在不能做了，页面已刷新。', en: 'This step is no longer available; the page was refreshed.' };
  if (failure === 'invalid') return { zh: '有一项填得不对，请检查后再试。', en: 'Something is not filled in right. Check it and try again.' };
  return { zh: '暂时没办成，请稍后再试。', en: 'That did not go through. Please try again later.' };
}

/** One side of the share click, as the web's sideCopy. */
export function referralShareSideWords(side: IntroductionShareOptinSideV1, mine: boolean): Words {
  if (side.want && side.bps !== null) return mine ? { zh: `你要分成 ${side.bps / 100}%`, en: `You want a ${side.bps / 100}% share` } : { zh: `对方要分成 ${side.bps / 100}%`, en: `They want a ${side.bps / 100}% share` };
  if (side.withdrawn) return mine ? { zh: '你已撤回', en: 'You withdrew' } : { zh: '对方已撤回', en: 'They withdrew' };
  return mine ? { zh: '你还没点', en: 'You have not clicked yet' } : { zh: '对方还没点', en: 'They have not clicked yet' };
}

export function referralShareAgreedWords(agreedBps: number): Words {
  return { zh: `双方都要 ${agreedBps / 100}%。之后的测试单会按这个比例记分成，退款时冲回。`, en: `You both want ${agreedBps / 100}%. Later test orders record a share at that rate; a refund takes it back.` };
}

/** The whole-percent rates offered, 1% up to the server's cap (the web's select). */
export function referralShareRates(capBps: number): number[] {
  return Array.from({ length: Math.floor(capBps / 100) }, (_, i) => i + 1);
}

function money(amountMinor: string, currency: string): string {
  return formatMoney({ amountMinor, currency, decimals: 2 });
}

/** R13 B1 T-18 (phone only): what the next step is, and where the recorded share shows. */
export const REFERRAL_ORDER_NEXT_WORDS = {
  ordersEmptyNext: { zh: '接收转介的一方在网页上给客户报价，客户用报价链接付定金（测试模式）；放款以后这里会显示「分成已记账」。', en: 'The receiving side sends the client a quote on the web; the client pays the deposit from its link (test mode). After release this shows “Share recorded”.' },
  quoteOnWeb: { zh: '到网页上给客户报价（定金）', en: 'Send the client a quote on the web' },
  seeIncome: { zh: '在「收入与回执」里看这笔转介分成', en: 'See this referral share in Income' },
} as const;

/** A linked order line, as the web's LinkedOrdersBlock. */
export function referralLinkedOrderWords(item: IntroductionLinkedOrderV1): Words {
  const state = REFERRAL_SHARE_STATE_WORDS[item.shareState];
  return {
    zh: `卖方所得 ${money(item.baseMinor, item.currency)} · 分成 ${money(item.shareMinor, item.currency)} · ${state.zh}${item.environment === 'test' ? ' · 测试单' : ''}`,
    en: `Seller’s part ${money(item.baseMinor, item.currency)} · share ${money(item.shareMinor, item.currency)} · ${state.en}${item.environment === 'test' ? ' · test order' : ''}`,
  };
}

// ── the receipt (the web's pages/introductions/receipt.tsx) ─────────────────────────────

export const REFERRAL_RECEIPT_WORDS = {
  open: { zh: '看回执', en: 'See the receipt' },
  hide: { zh: '收起回执', en: 'Hide the receipt' },
  title: { zh: '转介回执', en: 'Referral receipt' },
  checking: { zh: '正在核对…', en: 'Checking…' },
  signIn: { zh: '请先登录，再查看回执。', en: 'Please sign in to see this receipt.' },
  missing: { zh: '没有找到这份回执。转介成立后才有回执。', en: 'No receipt found. A receipt exists once the referral has started.' },
  failed: { zh: '暂时打不开，请稍后再试。', en: 'Could not load it. Please try again later.' },
  valid: { zh: '签名有效：这份回执确实由 Agentrix 签发，内容没有被改过。', en: 'The signature holds: Agentrix issued this receipt and it has not been changed.' },
  role: { zh: '你的角色', en: 'Your role' },
  introducer: { zh: '转介人', en: 'Referrer' },
  introduced: { zh: '接收转介的一方', en: 'Receiving party' },
  share: { zh: '约定分成', en: 'Agreed share' },
  startedAt: { zh: '成立时间', en: 'Started at' },
  status: { zh: '状态', en: 'Status' },
  active: { zh: '进行中', en: 'Active' },
  closed: { zh: '已结束，之后的订单不再分成', en: 'Ended; later orders pay no share' },
  byChoices: { zh: '以双方的选择为准', en: 'Set by both sides’ choices' },
  unsigned: { zh: '约定分成按双方各自点的「我要分成」来定，不在签名里。', en: 'The agreed share comes from each side’s “I want a share” click and is not part of the signature.' },
  invalid: { zh: '无法确认这份回执。', en: 'We cannot confirm this receipt.' },
  noChain: { zh: '核对只在 Agentrix 的签名记录里进行，不会写入任何区块链。', en: 'The check uses Agentrix’s signed records only. Nothing is written to any blockchain.' },
  raw: { zh: '回执原文（给技术人员）', en: 'Receipt text (for technical readers)' },
  shareOnWeb: { zh: '要让别人核对这份回执，到网页上生成核对链接。', en: 'To let someone else check this receipt, make a check link on the web.' },
} as const;

export function referralReceiptBothWantWords(agreedBps: number): Words {
  const rate = formatShareBps(agreedBps);
  return { zh: `双方都要 ${rate}`, en: `You both asked for ${rate}` };
}

/** Human words for a failed check; never the raw code (the web's INTRODUCTION_RECEIPT_REASON_TEXT). */
export const REFERRAL_RECEIPT_REASON_WORDS: Record<IntroductionReceiptCheckReasonV1, Words> = {
  token_malformed: { zh: '这份回执的格式不对。', en: 'This receipt is not in the expected format.' },
  unsupported_alg: { zh: '这份回执用了我们不认的签名方式。', en: 'This receipt uses a signing method we do not accept.' },
  unknown_kid: { zh: '这份回执不是用 Agentrix 现在的签名钥签的。', en: 'This receipt was not signed with a current Agentrix key.' },
  signature_invalid: { zh: '签名对不上，内容可能被改过。', en: 'The signature does not match; the content may have been changed.' },
  typ_mismatch: { zh: '这不是一份转介回执。', en: 'This is not a referral receipt.' },
  token_expired: { zh: '这份回执已过期。', en: 'This receipt has expired.' },
  token_not_yet_valid: { zh: '这份回执还没到生效时间。', en: 'This receipt is not valid yet.' },
  port_unavailable: { zh: '现在无法核对，请稍后再试。', en: 'We cannot check it right now. Please try again later.' },
  signer_not_configured: { zh: '现在无法核对，请稍后再试。', en: 'We cannot check it right now. Please try again later.' },
  signer_key_invalid: { zh: '现在无法核对，请稍后再试。', en: 'We cannot check it right now. Please try again later.' },
  claims_invalid: { zh: '回执里的内容不合规，不能采信。', en: 'The content of this receipt is not valid and cannot be trusted.' },
  claims_mismatch: { zh: '这份回执说的不是这一条转介。', en: 'This receipt is not about this referral.' },
};

/** Basis points as a percentage string: 500 -> "5%", 250 -> "2.5%" (the web's formatShareBps). */
export function formatShareBps(bps: number): string {
  const percent = bps / 100;
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

/**
 * The time a receipt started. QA-21 (12-01): it said 「10:04 UTC」 while every other time on the phone (授权历史, 商量) is
 * the phone's local time, so it is now local too, in the same 「2026-11-23 18:04」 form as 授权历史. The web page keeps UTC:
 * it is drawn on the server, which does not know the reader's time zone. A time that cannot be read is shown as it came.
 */
export function receiptLocalTime(value: string): string {
  return authorizationAuditTime(value) || value;
}
