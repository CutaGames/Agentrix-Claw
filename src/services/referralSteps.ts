/**
 * A5: what the referral pages do after a step, without React (so it is tested on its own). Each sentence is the web's
 * (`CustomerFirstIntroductions.tsx`, `IntroductionLedgerPanel.tsx`, `IntroductionApprovalCard.tsx`, `PeerProposalCards.tsx`).
 * W-41: the row the server answered with is put on the page at once; the full read after it can take seconds.
 */
import {
  introductionNeedNoteBlockedWordsV1,
  introductionNeedNoteHasPersonalDataV1,
  introductionNeedNoteMentionsMoneyV1,
  type IntroductionApproveResultV1,
  type IntroductionCfViewV1,
} from '../../shared/types/introduction';
import type { IntroductionLedgerEntryV1, IntroductionLedgerV1 } from '../../shared/types/introduction-ledger';
import { INTRODUCTION_G7A_ERROR_CODES_V1 } from '../../shared/types/twin-proposal';
import { OWNER_ALERT_INTRODUCTION_KINDS } from '../../shared/types/owner-alert-copy';
import type { IntroductionsError } from './introductions';
import type { Words } from './introductionWords';
import type { TwinPage } from './twinPage';

/** The one line of a need card: at most 140 characters (the web's NOTE_MAX). */
export const NEED_NOTE_MAX = 140;

/**
 * What is wrong with the one line before anything is sent, or null. W-38: the shared rule names the words it stopped
 * at (「「孩子在育才中学」会被当成学校名…」), and a grade like 「初中生」 is not a school.
 */
export function needNoteProblem(note: string, opts: { peerList: boolean }): Words | null {
  const trimmed = note.trim();
  if (trimmed.length === 0) return { zh: '请用一句话写下客户要什么。', en: 'Please write what the client needs in one line.' };
  if (Array.from(trimmed).length > NEED_NOTE_MAX) return { zh: `一句话最多 ${NEED_NOTE_MAX} 个字。`, en: `At most ${NEED_NOTE_MAX} characters.` };
  if (introductionNeedNoteHasPersonalDataV1(trimmed)) {
    return introductionNeedNoteBlockedWordsV1(trimmed) ?? { zh: '请不要写孩子的姓名、学校、电话或链接。', en: 'Please leave out names, schools, phone numbers and links.' };
  }
  if (opts.peerList && introductionNeedNoteMentionsMoneyV1(trimmed)) return NOTE_MONEY;
  return null;
}

export const PEER_ONLY: Words = { zh: '只能转给你名单里、对方已同意的经纪。', en: 'You can only refer to an agent on your list who has agreed.' };
/** The same refusal for an owner who is not a licensed-trade account (they picked from the list by choice). */
export const PEER_LISTED_ONLY: Words = { zh: '这位同行已经不在名单里，或者还没同意。', en: 'This peer is no longer on your list, or has not agreed yet.' };
export const NOTE_MONEY: Words = { zh: '一句话里不能写佣金、分佣、转介费这类费用，请换个写法。', en: 'Leave commission, referral fees and the like out of the line, and write it another way.' };

/** A contact the owner typed for the peer that does not read. */
export function peerContactProblem(code: string | null): Words {
  if (code === 'contact_invalid_phone') return { zh: '对方的手机号请用国际格式，例如 +65 9123 4567。', en: 'Write their phone number with a plus and the country code, for example +65 9123 4567.' };
  if (code === 'contact_invalid_email') return { zh: '对方的邮箱格式不对。', en: 'Their e-mail address does not look right.' };
  return { zh: '联系方式不对。', en: 'That contact does not look right.' };
}

/** A start that the server refused. */
export function startProblem(error: Pick<IntroductionsError, 'status' | 'code' | 'reasonCode'>, fromPeerList: boolean, licensed: boolean = fromPeerList): Words {
  if (fromPeerList && (error.code === INTRODUCTION_G7A_ERROR_CODES_V1.bNotVerified || error.code === 'TWIN_PEER_NOT_FOUND')) return licensed ? PEER_ONLY : PEER_LISTED_ONLY;
  // A peer from the list who has neither an account nor a contact cannot be told (the adapter's `unreachable`).
  if (fromPeerList && error.code === 'TWIN_PEER_INTRODUCTION_UNREACHABLE') return { zh: '名单里这位同行没有留联系方式，也没有用账号同意，转不过去。请改用「另填一位」。', en: 'This peer left no contact and did not agree with an account, so it cannot reach them. Use “Someone else” instead.' };
  if (fromPeerList && (error.code === INTRODUCTION_G7A_ERROR_CODES_V1.needNoteMoney || error.reasonCode === INTRODUCTION_G7A_ERROR_CODES_V1.needNoteMoney)) return NOTE_MONEY;
  if (error.status === 429) return { zh: '今天发起得太多了，明天再试。', en: 'Too many today. Please try again tomorrow.' };
  if (error.status === 404) return { zh: '现在不能发起转介。', en: 'Starting a referral is not available to you right now.' };
  if (error.status === 503 || (fromPeerList && error.status === 502)) return { zh: '服务暂时不可用，请稍后再试。', en: 'The service is not available right now. Please try again later.' };
  return { zh: '没成功，请检查填写的内容。', en: 'It did not work. Please check what you typed.' };
}

/** After the owner approved: how the peer is told (the approval card's done state). */
export function approvedNoticeWords(result: Pick<IntroductionApproveResultV1, 'waLink' | 'introduction'>): Words | null {
  if (result.waLink) return { zh: '请你本人点一下下面的按钮，把消息发给对方。系统不会代你发。', en: 'Tap the button below to send the message yourself. We never send it for you.' };
  if (result.introduction.notice === 'sent') return { zh: '已用邮件通知对方。', en: 'We emailed them.' };
  if (result.introduction.notice === 'pending_email') return { zh: '通知已记下，邮件系统就绪后会发给对方。', en: 'The notice is queued and goes out once email is ready.' };
  return null;
}

/** An approved row whose peer has no account: has the peer been told yet. */
export function cfNoticeWords(notice: IntroductionCfViewV1['notice']): Words {
  if (notice === 'sent') return { zh: '已通知对方。', en: 'They have been told.' };
  if (notice === 'pending_email') return { zh: '邮件还没发出。', en: 'The e-mail has not gone out.' };
  return { zh: '还没通知对方：请用 WhatsApp 发给他。', en: 'They have not been told yet: send it to them on WhatsApp.' };
}

/** The new link for the peer could not be made. */
export function renewProblem(status: number): Words {
  return status === 429
    ? { zh: '新链接重发得太多了（每次至少隔十分钟，最多三次）。', en: 'This link was sent again too often (at least ten minutes apart, three times at most).' }
    : { zh: '没成功。', en: 'Did not work.' };
}

/** A result the owner recorded in the ledger: what the page says. */
export function recordResultWords(error: Pick<IntroductionsError, 'status'> | null): Words {
  if (!error) return { zh: '已记下。', en: 'Recorded.' };
  if (error.status === 409) return { zh: '你已经记过这一条了。', en: 'You already recorded this one.' };
  return { zh: '没记成功，请稍后再试。', en: 'That did not save. Please try again in a moment.' };
}

export function muteWords(muted: boolean, ok: boolean): Words {
  if (!ok) return { zh: '没成功，请稍后再试。', en: 'That did not work. Please try again in a moment.' };
  return muted ? { zh: '已静音这位的转介提醒，对方不会知道。', en: 'Muted. They will not know.' } : { zh: '已恢复这位的转介提醒。', en: 'Unmuted.' };
}

/** A draft the twin made could not be sent. */
export function proposalSendWords(outcome: { consentUrl: string | null } | Pick<IntroductionsError, 'status'>): Words {
  if ('consentUrl' in outcome) {
    return outcome.consentUrl
      ? { zh: '已提交。把下面的链接发给客户，客户同意之后才会继续。', en: 'Sent. Send the link below to the customer; nothing goes further until they agree.' }
      : { zh: '已提交，等客户先同意。', en: 'Sent. The customer has to agree first.' };
  }
  if (outcome.status === 503) return { zh: '这一步还没开放，草稿还在这里。', en: 'This step is not open yet. The draft is still here.' };
  if (outcome.status === 409) return { zh: '对方已经撤回，或者草稿已过期，没有发出。', en: 'They have withdrawn, or the draft has expired. Nothing was sent.' };
  return { zh: '没成功，请再试一次。', en: 'Did not work. Please try again.' };
}

/** W-41: the row the server answered with, in the list at once (a new one on top). */
export function withCustomerFirstRow(list: readonly IntroductionCfViewV1[] | undefined, row: IntroductionCfViewV1): IntroductionCfViewV1[] {
  const current = list ?? [];
  return current.some((item) => item.id === row.id) ? current.map((item) => (item.id === row.id ? row : item)) : [row, ...current];
}

/** W-41: the entry the server answered with, in the book at once; a follow-up it answered goes. */
export function withLedgerEntry(book: IntroductionLedgerV1, entry: IntroductionLedgerEntryV1): IntroductionLedgerV1 {
  return {
    ...book,
    pairs: book.pairs.map((pair) => ({ ...pair, entries: pair.entries.map((item) => (item.id === entry.id ? entry : item)) })),
    followUps: book.followUps.filter((card) => !(card.kind === 'client_no_booking' && card.introductionId === entry.id && entry.myResult !== null)),
  };
}

/** The 需要你 pages of the referrals waiting for my approval, for the number on the tab; `null` while not read. */
export function referralPagesWaiting(list: readonly Pick<IntroductionCfViewV1, 'id' | 'role' | 'status'>[] | null): TwinPage[] | null {
  if (!list) return null;
  return list
    .filter((item) => (item.role === 'introducer' && item.status === 'c_consented') || (item.role === 'introduced' && item.status === 'a_approved'))
    .map((item) => ({ screen: 'TwinReferrals', params: { id: item.id } }));
}

/**
 * The unread notices that only told of a referral waiting for me: for my approval (`introduction_approval`) or, as a peer
 * with an account, for my answer (`introduction_received`; only the customer-first flow sends either). Once the list was
 * read, the list's cards count instead, so the same thing is not counted twice on the tab (like the Agent requests).
 */
export function isReferralApprovalNotice(row: { alertKind?: string }): boolean {
  return row.alertKind === 'introduction_approval' || row.alertKind === 'introduction_received';
}

/**
 * fix7 F-2: such a notice whose referral (`data.ref`, the introduction id) is one of the cards 需要你 lists. Only these
 * are left out of the 通知 count; one whose referral was already handled, still unread, counts like any other notice.
 */
export function isListedReferralNotice(row: { alertKind?: string; alertRef?: string }, pagesWaiting: readonly TwinPage[]): boolean {
  if (!isReferralApprovalNotice(row) || !row.alertRef) return false;
  return pagesWaiting.some((page) => page.screen === 'TwinReferrals' && page.params?.id === row.alertRef);
}

/** A referral notice (`OWNER_ALERT_INTRODUCTION_KINDS`): one waiting for my approval, a reply, one sent my way. */
export function opensReferrals(row: { alertKind?: string }): boolean {
  return typeof row.alertKind === 'string' && (OWNER_ALERT_INTRODUCTION_KINDS as readonly string[]).includes(row.alertKind);
}

/** The link handed to the client, as a WhatsApp message with nobody chosen yet (the owner picks the chat). */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
