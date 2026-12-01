/**
 * A5: the words of the referral pages on the phone. Every table here is the web's, word for word
 * (`frontend/lib/introductions/labels.ts`, `ledger-labels.ts`, `ledger-pair-hints.ts`, `frontend/lib/peers/client.ts`,
 * `frontend/components/directory/IntroductionsSection.tsx`); `introductionWords.test.ts` compares them, so a change on
 * the web turns the phone test red until the phone follows. One set of category and area words (D-122, W-36). A page
 * shows only the current language and never a raw status value. A missing name reads as 「这位同行」 / 「一位同行」, never
 * as an Agent's default name (W-39).
 */
import type { AgentPassTierPresetV1 } from '../../shared/types/agent-pass';
import type {
  IntroductionAnyStatusV1,
  IntroductionCfViewV1,
  IntroductionFollowUpKindV1,
  IntroductionNeedCardV1,
  IntroductionNeedCategoryV1,
  IntroductionNeedRegionV1,
  IntroductionNeedWindowV1,
  IntroductionStatusV1,
} from '../../shared/types/introduction';
import type { IntroductionLedgerPairV1, IntroductionResultV1 } from '../../shared/types/introduction-ledger';
import type { InquiryFitV1 } from '../../shared/types/twin-referral';
import type { TwinPeerPriceBandV1, TwinPeerStatusV1 } from '../../shared/types/twin-peer';
import { zhNameV1 } from '../../shared/types/zh-name-spacing';
import type { IntroductionCardV1 } from './introductions';
import type { TwinWaitingCard } from './twinWaiting';

export type Words = { zh: string; en: string };

// ── the need card (labels.ts) ─────────────────────────────────────────────────────────

export const NEED_CATEGORY_LABELS: Record<IntroductionNeedCategoryV1, Words> = {
  education: { zh: '教育辅导', en: 'Education and tutoring' },
  events: { zh: '活动与婚礼', en: 'Events and weddings' },
  photo_video: { zh: '摄影与视频', en: 'Photo and video' },
  design: { zh: '设计与创意', en: 'Design and creative' },
  home_services: { zh: '家居与维修', en: 'Home and repairs' },
  beauty: { zh: '美容美发', en: 'Beauty and hair' },
  fitness: { zh: '运动与健身', en: 'Sport and fitness' },
  food: { zh: '餐饮与烘焙', en: 'Food and catering' },
  tech: { zh: '技术与软件', en: 'Tech and software' },
  business: { zh: '商务与咨询', en: 'Business and consulting' },
  moving: { zh: '搬运与运输', en: 'Moving and transport' },
  property: { zh: '租房与房产', en: 'Rental and property' },
  other: { zh: '其他', en: 'Other' },
};

export const NEED_REGION_LABELS: Record<IntroductionNeedRegionV1, Words> = {
  sg_central: { zh: '新加坡中部', en: 'Central Singapore' },
  sg_east: { zh: '新加坡东部', en: 'East Singapore' },
  sg_west: { zh: '新加坡西部', en: 'West Singapore' },
  sg_south: { zh: '新加坡南部', en: 'South Singapore' },
  sg_north: { zh: '新加坡北部', en: 'North Singapore' },
  online: { zh: '线上', en: 'Online' },
};

export const NEED_WINDOW_LABELS: Record<IntroductionNeedWindowV1, Words> = {
  this_week: { zh: '本周', en: 'This week' },
  two_weeks: { zh: '两周内', en: 'Within two weeks' },
  one_month: { zh: '一个月内', en: 'Within a month' },
  not_urgent: { zh: '不急', en: 'Not urgent' },
};

/** The status words on the introducer's and on B's customer-first list (labels.ts). */
export const CF_STATUS_LABELS: Record<IntroductionAnyStatusV1, { introducer: Words; introduced: Words }> = {
  proposed: { introducer: { zh: '等客户同意', en: 'Waiting for the client to agree' }, introduced: { zh: '还没到你这里', en: 'Not with you yet' } },
  c_consented: { introducer: { zh: '客户已同意，等你批准', en: 'The client agreed, waiting for your approval' }, introduced: { zh: '还没到你这里', en: 'Not with you yet' } },
  a_approved: { introducer: { zh: '已批准，等对方回复', en: 'Approved, waiting for their reply' }, introduced: { zh: '等你回复', en: 'Waiting for your reply' } },
  active: { introducer: { zh: '对方已接受', en: 'They accepted' }, introduced: { zh: '你已接受', en: 'You accepted' } },
  closed: { introducer: { zh: '已结束', en: 'Ended' }, introduced: { zh: '已结束', en: 'Ended' } },
  declined: { introducer: { zh: '这次没有继续', en: 'Did not go ahead' }, introduced: { zh: '你已婉拒', en: 'You declined' } },
  expired: { introducer: { zh: '已过期', en: 'Expired' }, introduced: { zh: '已过期', en: 'Expired' } },
  c_declined: { introducer: { zh: '客户不同意', en: 'The client said no' }, introduced: { zh: '已结束', en: 'Ended' } },
  withdrawn: { introducer: { zh: '客户已撤回', en: 'The client took it back' }, introduced: { zh: '已结束', en: 'Ended' } },
  b_accepted: { introducer: { zh: '进行中', en: 'In progress' }, introduced: { zh: '进行中', en: 'In progress' } },
  c_accepted: { introducer: { zh: '进行中', en: 'In progress' }, introduced: { zh: '进行中', en: 'In progress' } },
};

export function needCardLine(card: IntroductionNeedCardV1, t: (words: Words) => string): string {
  return `${t(NEED_CATEGORY_LABELS[card.category])} · ${t(NEED_REGION_LABELS[card.region])} · ${t(NEED_WINDOW_LABELS[card.window])}`;
}

// ── the older referrals (client.ts, IntroductionsSection.tsx) ─────────────────────────

/** The tiers B may pick when accepting. Partial: a tier added to the shared list later has no words yet and is not offered. */
export const INTRODUCTION_PRESET_LABELS: Partial<Record<AgentPassTierPresetV1, Words>> = {
  client: { zh: '客户', en: 'Client' },
  collaborator: { zh: '合作者', en: 'Collaborator' },
  family: { zh: '家人', en: 'Family' },
  community: { zh: '社群', en: 'Community' },
};

export const INTRODUCTION_STATUS_LABELS: Record<IntroductionStatusV1, Words> = {
  proposed: { zh: '等对方答复', en: 'Waiting for a reply' },
  b_accepted: { zh: '对方已接受，等被转介的人确认', en: 'Accepted, waiting for the person being referred' },
  c_accepted: { zh: '等平台生效', en: 'Confirmed, about to start' },
  active: { zh: '进行中', en: 'Active' },
  closed: { zh: '已结束', en: 'Ended' },
  declined: { zh: '已拒绝', en: 'Declined' },
  expired: { zh: '已过期', en: 'Expired' },
};

/** One sentence per older row, from the viewer's side (the web's `introductionPartyName`). */
export function introductionPartyWords(item: Pick<IntroductionCardV1, 'role' | 'b'>): Words {
  const name = item.b.displayName?.trim() ?? '';
  if (item.role === 'introduced') return { zh: '一位朋友把一位客户转介给你', en: 'A friend sent a client your way' };
  if (item.role === 'invited') {
    return name
      ? { zh: `${zhNameV1(name, { leading: false })}邀请你确认一次转介`, en: `${name} invites you to confirm a referral` }
      : { zh: '有人邀请你确认一次转介', en: 'Someone invites you to confirm a referral' };
  }
  return name ? { zh: `你把一位客户转介给${zhNameV1(name, { trailing: false })}`, en: `You referred a client to ${name}` } : { zh: '转介给对方', en: 'You referred a client' };
}

// ── the ledger (ledger-labels.ts) ─────────────────────────────────────────────────────

export const INTRODUCTION_ANY_STATUS_LABELS: Record<IntroductionAnyStatusV1, Words> = {
  proposed: { zh: '等对方答复', en: 'Waiting for a reply' },
  c_consented: { zh: '客户已同意，等你批准', en: 'The client agreed, waiting for you' },
  a_approved: { zh: '已交给对方，等对方答复', en: 'Handed over, waiting for a reply' },
  b_accepted: { zh: '对方已接受', en: 'Accepted' },
  c_accepted: { zh: '即将生效', en: 'Confirmed, about to start' },
  active: { zh: '进行中', en: 'In progress' },
  closed: { zh: '已结束', en: 'Ended' },
  declined: { zh: '已拒绝', en: 'Declined' },
  c_declined: { zh: '客户不同意', en: 'The client said no' },
  withdrawn: { zh: '客户已撤回', en: 'The client withdrew' },
  expired: { zh: '已过期', en: 'Expired' },
};

export const INTRODUCTION_RECEIVED_STATUS_LABELS: Record<IntroductionAnyStatusV1, Words> = {
  ...INTRODUCTION_ANY_STATUS_LABELS,
  proposed: { zh: '等你答复', en: 'Waiting for your reply' },
  c_consented: { zh: '客户已同意，等对方批准', en: 'The client agreed, waiting for their approval' },
  a_approved: { zh: '对方已转给你，等你答复', en: 'Handed to you, waiting for your reply' },
  b_accepted: { zh: '你已接受', en: 'You accepted' },
};

export function introductionStatusLabel(direction: 'sent' | 'received', status: IntroductionAnyStatusV1): Words {
  return (direction === 'received' ? INTRODUCTION_RECEIVED_STATUS_LABELS : INTRODUCTION_ANY_STATUS_LABELS)[status];
}

export const INTRODUCTION_RESULT_LABELS: Record<IntroductionResultV1, Words> = {
  booked: { zh: '约上了', en: 'Booked' },
  declined: { zh: '婉拒了', en: 'Turned down' },
  no_contact: { zh: '没联系上', en: 'Could not reach' },
};

export const INTRODUCTION_FOLLOW_UP_LABELS: Record<IntroductionFollowUpKindV1, (name: string) => Words> = {
  b_no_reply: (name) => ({ zh: `${name}一天还没回复，要不要问一句？`, en: `${name} has not replied in a day. Want to check in?` }),
  client_no_booking: (name) => ({ zh: `转给${zhNameV1(name)}的客户两天还没约，要不要问一句？`, en: `The client you sent to ${name} has not booked in two days. Want to check in?` }),
};

/** The words for a follow-up card, or null for a kind the phone has no words for (a card it must not draw). */
export function introductionFollowUpWords(kind: string, name: string): Words | null {
  return Object.prototype.hasOwnProperty.call(INTRODUCTION_FOLLOW_UP_LABELS, kind) ? INTRODUCTION_FOLLOW_UP_LABELS[kind as IntroductionFollowUpKindV1](name) : null;
}

/** An older row's purpose written as `category | region | window | note`, in plain words; anything else unchanged. */
export function introductionPurposeText(purpose: string, t: (message: Words) => string): string {
  const parts = purpose.split(' | ');
  if (parts.length < 4) return purpose;
  const [category, region, window] = parts;
  const note = parts.slice(3).join(' | ');
  const own = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);
  if (!own(NEED_CATEGORY_LABELS, category) || !own(NEED_REGION_LABELS, region) || !own(NEED_WINDOW_LABELS, window)) return purpose;
  const head = [
    t(NEED_CATEGORY_LABELS[category as IntroductionNeedCategoryV1]),
    t(NEED_REGION_LABELS[region as IntroductionNeedRegionV1]),
    t(NEED_WINDOW_LABELS[window as IntroductionNeedWindowV1]),
  ].join(' · ');
  return note ? `${head}：${note}` : head;
}

/** The ledger's two facts for a pair. */
export function ledgerPairFacts(pair: Pick<IntroductionLedgerPairV1, 'sent' | 'received'>): Words {
  return { zh: `你转过去 ${pair.sent} 位 · 对方转来 ${pair.received} 位`, en: `You sent ${pair.sent} · They sent ${pair.received}` };
}

// ── two pairs with the same name (ledger-pair-hints.ts) ───────────────────────────────

export type LedgerNeedHint = { category: IntroductionNeedCategoryV1; region: IntroductionNeedRegionV1 };
export type LedgerPairHint = { need: LedgerNeedHint | null; date: string; ordinal: number | null };
type HintablePair = Pick<IntroductionLedgerPairV1, 'counterpartName' | 'lastActivityAt' | 'entries'>;
const UNNAMED_KEY = '\u0000a-peer';

/** One entry per pair, in the same order: `null` when the pair's name is unique on the page. */
export function ledgerPairHints(pairs: readonly HintablePair[], needById: ReadonlyMap<string, LedgerNeedHint>): (LedgerPairHint | null)[] {
  const groups = new Map<string, number[]>();
  pairs.forEach((pair, index) => {
    const key = pair.counterpartName === null ? UNNAMED_KEY : pair.counterpartName.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  const hints = pairs.map((): LedgerPairHint | null => null);
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    const drafts = indexes.map((index) => {
      const pair = pairs[index];
      const found = pair.entries.find((entry) => needById.has(entry.id));
      const need = found ? needById.get(found.id) : undefined;
      return { index, need: need ? { category: need.category, region: need.region } : null, date: pair.lastActivityAt.slice(0, 10) };
    });
    const signatures = new Set(drafts.map((draft) => `${draft.need?.category ?? ''}|${draft.need?.region ?? ''}|${draft.date}`));
    const apart = signatures.size === drafts.length;
    drafts.forEach((draft, position) => {
      hints[draft.index] = { need: draft.need, date: draft.date, ordinal: apart ? null : position + 1 };
    });
  }
  return hints;
}

export function ledgerPairHintWords(hint: LedgerPairHint): Words {
  const zh = ['有同名'];
  const en = ['Same name as another'];
  if (hint.need) {
    zh.push(`最近一条：${NEED_CATEGORY_LABELS[hint.need.category].zh}`, NEED_REGION_LABELS[hint.need.region].zh);
    en.push(`Latest: ${NEED_CATEGORY_LABELS[hint.need.category].en}`, NEED_REGION_LABELS[hint.need.region].en);
  }
  zh.push(`最近动静 ${hint.date}`);
  en.push(`Last activity ${hint.date}`);
  if (hint.ordinal !== null) {
    zh.push(`第 ${hint.ordinal} 位`);
    en.push(`#${hint.ordinal}`);
  }
  return { zh: zh.join(' · '), en: en.join(' · ') };
}

// ── the peer list (peers/client.ts) ───────────────────────────────────────────────────

export const PEER_PRICE_BAND_LABELS: Record<TwinPeerPriceBandV1, Words> = {
  budget: { zh: '实惠', en: 'Budget' },
  standard: { zh: '适中', en: 'Standard' },
  premium: { zh: '高端', en: 'Premium' },
};

export const PEER_STATUS_LABELS: Record<TwinPeerStatusV1, Words> = {
  invited: { zh: '等对方同意', en: 'Waiting for them to agree' },
  listed: { zh: '对方已同意，在名单里', en: 'Agreed, on your list' },
  revoked: { zh: '对方已撤回', en: 'They withdrew' },
  removed: { zh: '已移除', en: 'Removed' },
};

export const PEER_INQUIRY_FIT_LABELS: Record<Exclude<InquiryFitV1, 'ok'>, Words> = {
  full: { zh: '最近排满了', en: 'Fully booked at the moment' },
  off_topic: { zh: '不是我的主要方向', en: 'Not my main area' },
  out_of_scope: { zh: '超出我的服务范围', en: 'Outside what I offer' },
};

/** What the peer form said wrong (PeerListSection's `peerFormProblem`). */
export function peerFormProblemWords(reasonCode: string, field: string): Words {
  if (reasonCode === 'contact_invalid_email') return { zh: '邮箱格式不对。', en: 'That email address does not look right.' };
  if (reasonCode === 'contact_invalid_phone') return { zh: '手机号要带国家码，例如 +65 9123 4567。', en: 'The number needs a country code, for example +65 9123 4567.' };
  if (field === 'displayName') return { zh: '请填名字（最多 100 个字）。', en: 'Please give a name (up to 100 characters).' };
  if (field === 'categories') return { zh: '请选 1 到 3 个类别。', en: 'Please choose 1 to 3 fields.' };
  if (field === 'subjects') return { zh: '科目最多 5 个，每个不超过 30 个字。', en: 'Up to 5 subjects, each up to 30 characters.' };
  if (field === 'regions') return { zh: '区域最多选 3 个。', en: 'Choose up to 3 areas.' };
  return { zh: '有一项没填对。', en: 'One of the fields is not right.' };
}

/** A peer request that did not work (PeerListSection's `failure`). */
export function peerFailureWords(status: number): Words {
  if (status === 503) return { zh: '联系方式暂时存不了，先不填也可以。', en: 'The contact cannot be saved right now. You can leave it out.' };
  if (status === 400) return { zh: '名单已满（最多 50 位），或者有一项没填对。', en: 'The list is full (up to 50), or one of the fields is not right.' };
  return { zh: '没成功，请再试一次。', en: 'Did not work. Please try again.' };
}

/**
 * The status line of a peer entry, as the web's (`PeerListSection`): status · the day they agreed · the owner's private
 * price band. The day is written like the web's `toLocaleDateString` (zh-CN 2026/11/23, en-GB 23/11/2026), in local time.
 */
export function peerStatusLine(entry: { status: TwinPeerStatusV1; consentAt: string | null; priceBand: TwinPeerPriceBandV1 | null }, lang: 'zh' | 'en'): string {
  let line = PEER_STATUS_LABELS[entry.status][lang];
  if (entry.consentAt) {
    const at = new Date(entry.consentAt);
    if (Number.isFinite(at.getTime())) {
      const y = at.getFullYear();
      const m = at.getMonth() + 1;
      const d = at.getDate();
      line += ` · ${lang === 'zh' ? `${y}/${m}/${d}` : `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`}`;
    }
  }
  if (entry.priceBand) line += ` · ${lang === 'zh' ? '价格档（仅你可见）' : 'Price band (only you)'}: ${PEER_PRICE_BAND_LABELS[entry.priceBand][lang]}`;
  return line;
}

/** The lines under a peer's name: fields, subjects, areas (each only when there is one). */
export function peerEntryLines(entry: { categories: IntroductionNeedCategoryV1[]; subjects: string[]; regions: IntroductionNeedRegionV1[] }, lang: 'zh' | 'en'): string[] {
  const join = (values: string[]) => values.join(lang === 'zh' ? '、' : ', ');
  const lines: string[] = [];
  if (entry.categories.length > 0) lines.push(join(entry.categories.map((value) => NEED_CATEGORY_LABELS[value][lang])));
  if (entry.subjects.length > 0) lines.push(join(entry.subjects));
  if (entry.regions.length > 0) lines.push(join(entry.regions.map((value) => NEED_REGION_LABELS[value][lang])));
  return lines;
}

/** The title of a draft the twin made (PeerProposalCards). */
export function proposalTitleWords(peerDisplayName: string): Words {
  return { zh: `转给${zhNameV1(peerDisplayName, { trailing: false })}`, en: `Pass to ${peerDisplayName}` };
}

/** The message the owner sends with a peer's invitation link (PeerListSection). */
export function peerInviteMessage(url: string): Words {
  return {
    zh: `我想把你列入我信得过的同行名单，需要你先同意。请打开这个链接看看：${url}`,
    en: `I would like to put you on my trusted list of peers. It needs your agreement first. Please open this link: ${url}`,
  };
}

// ── the approval card (IntroductionApprovalCard.tsx) ──────────────────────────────────

/** The peer on an approval card: the name, or 「这位同行」 in a sentence and 「一位同行」 on the 转给 line. */
export function approvalPeerWords(item: Pick<IntroductionCfViewV1, 'b'>): { approve: Words; done: Words; to: Words } {
  const name = item.b.displayName?.trim() || '';
  const peer = name ? { zh: name, en: name } : { zh: '这位同行', en: 'this peer' };
  const peerZh = zhNameV1(peer.zh, { trailing: false });
  return {
    approve: { zh: `批准，转给${peerZh}`, en: `Approve, hand to ${peer.en}` },
    done: { zh: `已批准，转给${peerZh}`, en: `Approved. Handed to ${peer.en}` },
    to: name ? { zh: name, en: name } : { zh: '一位同行', en: 'A peer' },
  };
}

/** The title of a customer-first row (CustomerFirstIntroductions). */
export function customerFirstTitle(item: Pick<IntroductionCfViewV1, 'role' | 'b'>): Words {
  if (item.role !== 'introducer') return { zh: '有人把一位客户转给你', en: 'Someone sent a client your way' };
  return item.b.displayName
    ? { zh: `你把一位客户转介给${zhNameV1(item.b.displayName, { trailing: false })}`, en: `You referred a client to ${item.b.displayName}` }
    : { zh: '你转介了一位客户', en: 'You referred a client' };
}

/** How many customer-first referrals wait for my approval, for the entry row and 需要你. */
export function referralsWaitingWords(count: number): Words | null {
  if (count <= 0) return null;
  return count === 1 ? { zh: '有一个转介等你批准', en: 'A referral is waiting for your approval' } : { zh: `有 ${count} 个转介等你批准`, en: `${count} referrals are waiting for your approval` };
}

/** A peer's first message to the client, in the page language (the web's `firstMessage` in CustomerFirstIntroductions). */
export function referralFirstMessage(category: IntroductionNeedCategoryV1, noticeUrl: string, introducerName?: string | null): Words {
  const kind = NEED_CATEGORY_LABELS[category];
  // A5-35 (C-111 #3 ②): as the web, the introducer is named when the contact answer gives the name.
  if (introducerName) {
    return {
      zh: `你好，我是${zhNameV1(introducerName)}转介来联系你的，关于你的需求（${kind.zh}）。这条消息的来源，以及随时撤回、删除你留下信息的方式，在这里：${noticeUrl} 。如果这不是你本人提交的，请在那个页面点「删除我留下的信息」。`,
      en: `Hello, ${introducerName} referred me to you about your request (${kind.en}). Where this message comes from, and how to take back or delete what you left at any time, is here: ${noticeUrl} . If it was not you who submitted it, please press "Delete what I left" on that page.`,
    };
  }
  return {
    zh: `你好，有人转介我来联系你，关于你的需求（${kind.zh}）。这条消息的来源，以及随时撤回、删除你留下信息的方式，在这里：${noticeUrl} 。如果这不是你本人提交的，请在那个页面点「删除我留下的信息」。`,
    en: `Hello, someone referred me to you about your request (${kind.en}). Where this message comes from, and how to take back or delete what you left at any time, is here: ${noticeUrl} . If it was not you who submitted it, please press "Delete what I left" on that page.`,
  };
}

/**
 * A tap-to-reach link with the first message written (the web's `contactMessageHref`): a mail, or a WhatsApp chat for a
 * phone number. Each side of the `@` is encoded on its own, so what the client typed cannot add a cc, a body or a
 * second recipient.
 */
export function referralContactHref(contact: { kind: 'email' | 'phone'; value: string }, message: string, subject: string): string {
  if (contact.kind === 'email') {
    const at = contact.value.lastIndexOf('@');
    const address = at > 0 ? `${encodeURIComponent(contact.value.slice(0, at))}@${encodeURIComponent(contact.value.slice(at + 1))}` : encodeURIComponent(contact.value);
    return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/${encodeURIComponent(contact.value.replace(/^\+/, ''))}?text=${encodeURIComponent(message)}`;
}

/** The 需要你 → 待我处理 card of a referral sent my way that waits for my answer. */
export function referralReceivedCard(item: Pick<IntroductionCfViewV1, 'id' | 'needCard'>): TwinWaitingCard {
  const need = item.needCard;
  const head = (lang: 'zh' | 'en') => [NEED_CATEGORY_LABELS[need.category][lang], NEED_REGION_LABELS[need.region][lang], NEED_WINDOW_LABELS[need.window][lang]].join(' · ');
  return {
    title: { zh: '有人把一位客户转给你', en: 'Someone sent a client your way' },
    lines: [{ zh: head('zh'), en: head('en') }, { zh: '等你回复', en: 'Waiting for your reply' }],
    page: { screen: 'TwinReferrals', params: { id: item.id } },
  };
}

/** A referral sent my way that waits for my answer (accept or decline). */
export function referralWaitsForMyAnswer(item: Pick<IntroductionCfViewV1, 'role' | 'status'>): boolean {
  return item.role === 'introduced' && item.status === 'a_approved';
}

/** The 需要你 → 待我处理 card of a referral waiting for my approval: the approval card's title, the need, to whom. */
export function referralWaitingCard(item: Pick<IntroductionCfViewV1, 'id' | 'b' | 'needCard'>): TwinWaitingCard {
  const need = item.needCard;
  const head = (lang: 'zh' | 'en') => [NEED_CATEGORY_LABELS[need.category][lang], NEED_REGION_LABELS[need.region][lang], NEED_WINDOW_LABELS[need.window][lang]].join(' · ');
  const to = approvalPeerWords(item).to;
  return {
    title: { zh: '有一个转介等你批准', en: 'A referral is waiting for your approval' },
    lines: [{ zh: head('zh'), en: head('en') }, { zh: `转给：${to.zh}`, en: `To: ${to.en}` }],
    page: { screen: 'TwinReferrals', params: { id: item.id } },
  };
}

/** The twin home's 转介 row when referrals sent my way wait for my answer (and none waits for my approval). */
export function referralsAnswerWords(count: number): Words | null {
  if (count <= 0) return null;
  return count === 1 ? { zh: '有人把一位客户转给你，等你回复', en: 'Someone sent a client your way, waiting for your reply' } : { zh: `有 ${count} 位客户转给你，等你回复`, en: `${count} clients sent your way, waiting for your reply` };
}

export function referralsWaitingForMe(items: readonly Pick<IntroductionCfViewV1, 'role' | 'status'>[]): number {
  return items.filter((item) => item.role === 'introducer' && item.status === 'c_consented').length;
}

/**
 * A5-23: the card after I accept a referral, in the web's words (`components/introductions/IntroductionBuildCardPrompt.tsx`):
 * make a card of my own, its first sample question already chosen by the category of the need I accepted. Never who
 * referred me, nothing the client wrote.
 */
export const BUILD_CARD_WORDS = {
  title: { zh: '接下来，给自己也做一张名片', en: 'Next, make a card of your own' },
  why: { zh: '做好以后，你自己的客户也可以先问你的分身。', en: 'Once it is up, your own clients can ask your twin first.' },
  go: { zh: '去做我的名片', en: 'Make my card' },
  noRush: { zh: '现在不做也可以，这不影响你已经接受的转介。', en: 'No rush. This does not change the referral you accepted.' },
} as const;

/** The web's fixed first question per category (`lib/introductions/build-card-seed.ts`): no price, no promise, none of the client's words. */
export const BUILD_CARD_SEED_QUESTIONS: Record<IntroductionNeedCategoryV1, Words> = {
  education: { zh: '你教哪些科目和年级？', en: 'Which subjects and levels do you teach?' },
  events: { zh: '你能承接多大规模的活动？', en: 'What size of event can you take on?' },
  photo_video: { zh: '你的拍摄服务包含哪些内容？', en: 'What does your shoot include?' },
  design: { zh: '你做过哪些类型的设计？', en: 'What kinds of design have you done?' },
  home_services: { zh: '你服务哪些区域？', en: 'Which areas do you cover?' },
  beauty: { zh: '你提供哪些服务项目？', en: 'Which services do you offer?' },
  fitness: { zh: '你的课程适合哪些人？', en: 'Who are your sessions suited to?' },
  food: { zh: '你的菜单有哪些选择？', en: 'What is on your menu?' },
  tech: { zh: '你能帮忙解决哪类技术问题？', en: 'What kinds of tech problems can you help with?' },
  business: { zh: '你能在哪方面帮到小生意？', en: 'How can you help a small business?' },
  moving: { zh: '你的搬运服务怎么安排？', en: 'How do you arrange a move?' },
  property: { zh: '你主要做哪些区域和房型？', en: 'Which areas and property types do you cover?' },
  other: { zh: '你主要帮客户解决什么问题？', en: 'What problems do you mainly help clients with?' },
};

export function buildCardQuestionWords(category: IntroductionNeedCategoryV1 | null): Words {
  const question = (category && BUILD_CARD_SEED_QUESTIONS[category]) || BUILD_CARD_SEED_QUESTIONS.other;
  return { zh: `第一个示例问题已经替你备好：“${question.zh}”`, en: `A first sample question is ready: “${question.en}”` };
}
