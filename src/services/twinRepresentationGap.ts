/**
 * twinRepresentationGap — whether the twin's 代表范围 (Representation Mandate) lets it answer friends in 问遍身边人 or plan
 * with them in 约个时间, and if not, everything that is missing (M-29). No React Native import, so jest runs it.
 *
 * The backend asks the mandate before each answer (`passGates` in twin-ask.service.ts and twin-huddle.service.ts) and
 * hands the question to the owner when it says no. The mandate a one-tap twin gets covers only visitors on its web page,
 * so the switches could be on while the twin answered no one. The contract's evaluator stops at the first missing item;
 * this lists all of them, named as the web form names them, because widening happens only there (D16).
 */
import {
  evaluateRepresentationMandateV1,
  type RepresentationActionV1,
  type RepresentationAudienceV1,
  type RepresentationChannelV1,
  type RepresentationMandateCheckRequestV1,
  type RepresentationMandateTermsV1,
  type RepresentationMandateV1,
  type RepresentationModeV1,
} from '../../shared/types/representation-mandate';
import { TWIN_ASK_MANDATE_TOPIC_V0 } from '../../shared/types/twin-ask';

/**
 * `prechat` (C-121 F1 item 3, T-15): two twins talking first before a referral is approved. The backend asks
 * `twinPrechatMandateRequestV0` (shared/types/twin-prechat.ts) for both sides; its topic is the referral's kind of need,
 * which the settings page cannot know, so topics are not judged for it.
 */
export type TwinRepresentationUse = 'ask' | 'huddle' | 'prechat';
type Words = { en: string; zh: string };
type Check = Omit<RepresentationMandateCheckRequestV1, 'agentAccountId' | 'at'>;

/** What the backend asks the mandate for: `passGates` in twin-ask.service.ts and twin-huddle.service.ts. */
export const TWIN_REPRESENTATION_CHECKS: Readonly<Record<TwinRepresentationUse, Check>> = {
  ask: { action: 'answer', mode: 'text', audience: 'agent', channel: 'a2a', dataClass: 'public_facet', topic: TWIN_ASK_MANDATE_TOPIC_V0 },
  huddle: { action: 'appointment', mode: 'text', audience: 'agent', channel: 'a2a', dataClass: 'public_facet', topic: 'twin_huddle' },
  prechat: { action: 'answer', mode: 'text', audience: 'agent', channel: 'a2a', dataClass: 'public_facet' },
};

/**
 * Data classes are never listed: `public_facet` is the only one, every mandate the phone accepts has it (the validator
 * requires one) and the web form has no box for it.
 */
export type TwinRepresentationMissing =
  | { field: 'actions'; value: RepresentationActionV1 }
  | { field: 'modes'; value: RepresentationModeV1 }
  | { field: 'audiences'; value: RepresentationAudienceV1 }
  | { field: 'channels'; value: RepresentationChannelV1 }
  /** Topics are limited to a list without this use's topic; the web can only open them all again. */
  | { field: 'topics' };

export type TwinRepresentationGap =
  | { kind: 'ok' }
  /** The mandate lacks the items in `missing`. */
  | { kind: 'missing'; missing: TwinRepresentationMissing[] }
  /** No mandate, revoked or not started, or past its end: one set up again needs every item in `missing`. */
  | { kind: 'none' | 'inactive' | 'expired'; missing: TwinRepresentationMissing[] };

type Granted = Pick<RepresentationMandateTermsV1, 'actions' | 'modes' | 'audiences' | 'channels' | 'topics'>;
const NOTHING: Granted = { actions: [], modes: [], audiences: [], channels: [], topics: [] };

function missingFrom(terms: Granted, check: Check): TwinRepresentationMissing[] {
  const missing: TwinRepresentationMissing[] = [];
  if (!terms.actions.includes(check.action)) missing.push({ field: 'actions', value: check.action });
  if (!terms.modes.includes(check.mode)) missing.push({ field: 'modes', value: check.mode });
  if (!terms.audiences.includes(check.audience)) missing.push({ field: 'audiences', value: check.audience });
  if (!terms.channels.includes(check.channel)) missing.push({ field: 'channels', value: check.channel });
  if (check.topic !== undefined && terms.topics.length > 0 && !terms.topics.includes(check.topic)) missing.push({ field: 'topics' });
  return missing;
}

/** `mandate` as `readTwinMandate` returns it when ready (`null` = none). Allowed exactly when the backend would allow. */
export function twinRepresentationGap(mandate: RepresentationMandateV1 | null, use: TwinRepresentationUse, nowMs: number = Date.now()): TwinRepresentationGap {
  const check = TWIN_REPRESENTATION_CHECKS[use];
  const result = evaluateRepresentationMandateV1(mandate, { ...check, agentAccountId: mandate?.agentAccountId ?? '', at: new Date(nowMs).toISOString() });
  if (result.allowed === false) {
    switch (result.reasonCode) {
      case 'mandate_missing':
        return { kind: 'none', missing: missingFrom(NOTHING, check) };
      case 'mandate_not_active':
        return { kind: 'inactive', missing: missingFrom(NOTHING, check) };
      case 'mandate_expired':
        return { kind: 'expired', missing: missingFrom(NOTHING, check) };
      case 'topic_not_granted':
        // No topic to judge (prechat): the evaluator got none, so a topic list says nothing about this use.
        if (check.topic === undefined) return { kind: 'ok' };
        return { kind: 'missing', missing: mandate ? missingFrom(mandate.terms, check) : [] };
      default:
        return { kind: 'missing', missing: mandate ? missingFrom(mandate.terms, check) : [] };
    }
  }
  return { kind: 'ok' };
}

// The web form's names (frontend/lib/digital-twin/mandate-form.ts and TwinMandateSettings.tsx): the owner looks for
// these words there.
const FIELD_WORDS: Readonly<Record<TwinRepresentationMissing['field'], Words>> = {
  actions: { zh: '能替你做的事', en: 'What it may do for you' },
  modes: { zh: '回答方式', en: 'How it answers' },
  audiences: { zh: '对谁', en: 'Who it serves' },
  channels: { zh: '在哪里', en: 'Where' },
  topics: { zh: '能谈的话题', en: 'Topics' },
};
const ACTION_WORDS: Readonly<Record<RepresentationActionV1, Words>> = {
  answer: { zh: '按你公开的内容回答问题', en: 'Answer from what you made public' },
  appointment: { zh: '替你接预约', en: 'Take bookings for you' },
  lead: { zh: '收下访客留的联系方式', en: 'Take a visitor’s contact details' },
  paid_answer: { zh: '收付费问答的钱', en: 'Collect payment for paid questions' },
  deposit: { zh: '收咨询定金', en: 'Collect consultation deposits' },
  handoff: { zh: '把问题转给你本人', en: 'Hand questions over to you' },
};
const MODE_WORDS: Readonly<Record<RepresentationModeV1, Words>> = {
  text: { zh: '文字', en: 'Text' },
  voice: { zh: '声音（还没开放）', en: 'Voice (not open yet)' },
  avatar: { zh: '形象（还没开放）', en: 'Avatar (not open yet)' },
};
const AUDIENCE_WORDS: Readonly<Record<RepresentationAudienceV1, Words>> = {
  public: { zh: '所有访客', en: 'Every visitor' },
  partner: { zh: '你给了合作方链接的人', en: 'People you gave a partner link' },
  agent: { zh: '别的 Agent', en: 'Other Agents' },
};
const CHANNEL_WORDS: Readonly<Record<RepresentationChannelV1, Words>> = {
  web: { zh: '网页', en: 'Web page' },
  wechat_h5: { zh: '微信里打开的网页', en: 'Web page inside WeChat' },
  a2a: { zh: 'Agent 之间（A2A）', en: 'Agent to Agent (A2A)' },
};
const ALL_TOPICS_WORDS: Words = { zh: '你公开的全部话题', en: 'Every topic you made public' };

function itemWords(item: TwinRepresentationMissing): Words {
  switch (item.field) {
    case 'actions':
      return ACTION_WORDS[item.value];
    case 'modes':
      return MODE_WORDS[item.value];
    case 'audiences':
      return AUDIENCE_WORDS[item.value];
    case 'channels':
      return CHANNEL_WORDS[item.value];
    case 'topics':
      return ALL_TOPICS_WORDS;
  }
}

/** 「对谁「别的 Agent」、在哪里「Agent 之间（A2A）」」: the web's group name, then the box to tick in it. */
export function twinRepresentationMissingWords(missing: readonly TwinRepresentationMissing[]): Words {
  return {
    zh: missing.map((item) => `${FIELD_WORDS[item.field].zh}「${itemWords(item).zh}」`).join('、'),
    en: missing.map((item) => `${FIELD_WORDS[item.field].en}: ${itemWords(item).en}`).join('; '),
  };
}

export interface TwinRepresentationGapWords {
  title: Words;
  detail: Words;
  /** The button: 公开状态 on the web, or (`onPhone`) the phone's 公开状态 page, whose 代表范围 can widen it (O-16). */
  action: Words;
  onPhone?: boolean;
}

/** O-16: what the phone's 代表范围 can add itself (TwinMandateSection): no money, no answer modes. */
export function twinRepresentationWidenableOnPhone(missing: readonly TwinRepresentationMissing[]): boolean {
  return (
    missing.length > 0 &&
    missing.every((item) =>
      item.field === 'actions' ? item.value !== 'paid_answer' && item.value !== 'deposit' : item.field === 'audiences' || item.field === 'channels' || item.field === 'topics',
    )
  );
}
const PHONE_PLACE: Words = { zh: '「分身 → 公开状态 → 代表范围」的「放宽」', en: 'Widen under Twin → Visibility → What your twin may do for you' };

const TITLE_WORDS: Readonly<Record<TwinRepresentationUse, Words>> = {
  ask: { zh: '分身现在还不能替你答', en: "Your twin can't answer for you yet" },
  huddle: { zh: '分身现在还不能替你商量', en: "Your twin can't plan for you yet" },
  prechat: { zh: '分身现在还不能和同行的分身先聊', en: "Your twin can't talk to a peer's twin first yet" },
};
const WHEN_WORDS: Readonly<Record<TwinRepresentationUse, Words>> = {
  ask: { zh: '朋友在 App 里问你时，分身替你答之前要先按「代表范围」检查', en: 'Before your twin answers a friend who asks you in the app, it checks what it may do for you' },
  huddle: { zh: '朋友约你时，分身替你商量之前要先按「代表范围」检查', en: 'Before your twin plans with friends for you, it checks what it may do for you' },
  prechat: {
    zh: '两边分身先聊时，每一边的分身开口之前都要先按自己的「代表范围」检查（同行那边也要开）',
    en: "When two twins talk first, each twin checks what its owner allows before it speaks (the peer's side needs it too)",
  },
};
const WEB_PLACE: Words = { zh: '网页「公开状态 → 代表范围」', en: 'Visibility → What your twin may do for you on the web' };

export function twinRepresentationGapWords(use: TwinRepresentationUse, gap: Exclude<TwinRepresentationGap, { kind: 'ok' }>): TwinRepresentationGapWords {
  const when = WHEN_WORDS[use];
  const list = twinRepresentationMissingWords(gap.missing);
  const title = TITLE_WORDS[use];
  if (gap.kind === 'missing') {
    if (gap.missing.length === 0) {
      return {
        title,
        detail: { zh: `${when.zh}，现在的范围不够。请到${WEB_PLACE.zh}看一下。`, en: `${when.en}, and that is not enough yet. Have a look at ${WEB_PLACE.en}.` },
        action: { zh: '去网页看看', en: 'Open it on the web' },
      };
    }
    if (twinRepresentationWidenableOnPhone(gap.missing)) {
      return {
        title,
        detail: {
          zh: `${when.zh}，现在还少：${list.zh}。到${PHONE_PLACE.zh}里一项一项加上，每一项都会先给你看会放宽什么，你点「确认扩大」才生效。`,
          en: `${when.en}, which still lacks ${list.en}. Add them one at a time at ${PHONE_PLACE.en}; each shows what widens first and changes only when you tap "Confirm widening".`,
        },
        action: { zh: '去放宽代表范围', en: 'Widen it' },
        onPhone: true,
      };
    }
    return {
      title,
      detail: {
        zh: `${when.zh}，现在还少：${list.zh}。这几项手机上还加不了，请到${WEB_PLACE.zh}点「修改范围」，把这几项加上，再点「确认扩大」。`,
        en: `${when.en}, which still lacks ${list.en}. The phone cannot add these yet: at ${WEB_PLACE.en}, tap "Change the scope", add these and tap "Confirm widening".`,
      },
      action: { zh: '去网页修改范围', en: 'Change it on the web' },
    };
  }
  const why: Words =
    gap.kind === 'none'
      ? { zh: '可你还没有设代表范围', en: 'and you have not set that up' }
      : gap.kind === 'inactive'
        ? { zh: '可你的代表范围现在没有生效（撤销了，或者还没到开始时间）', en: 'and yours is not in effect (revoked, or not started yet)' }
        : { zh: '可你的代表范围已经过期', en: 'and yours has ended' };
  return {
    title,
    detail: {
      zh: `${when.zh}，${why.zh}。请到${WEB_PLACE.zh}设一份，包括：${list.zh}。`,
      en: `${when.en}, ${why.en}. At ${WEB_PLACE.en}, set it up with ${list.en}.`,
    },
    action: { zh: '去网页设代表范围', en: 'Set it up on the web' },
  };
}

/**
 * C-121 review L5: 分身先聊 is judged fine with a topic list, but every round asks for the referral's kind of need as its
 * topic (twin-prechat.service.ts), which the settings page cannot know. When the rest is fine and topics are limited,
 * a neutral note says so; with every topic open, or anything else missing, it is null.
 */
export function twinPrechatTopicNote(mandate: RepresentationMandateV1 | null, nowMs: number = Date.now()): TwinRepresentationGapWords | null {
  if (!mandate || mandate.terms.topics.length === 0 || twinRepresentationGap(mandate, 'prechat', nowMs).kind !== 'ok') return null;
  return {
    title: { zh: '分身先聊只谈你开放的话题', en: 'Twins talk first only on the topics you opened' },
    detail: {
      zh: `你的代表范围只开了部分话题。两边分身先聊时，话题是那条转介的需求类别，不在「能谈的话题」里就不会开口。要谈更多，请到${WEB_PLACE.zh}把那一类加上，或者打开全部话题。`,
      en: `Your scope opens only some topics. When two twins talk first, the topic is the referral's kind of need; outside your topics your twin stays silent. To allow more, add that kind or open every topic at ${WEB_PLACE.en}.`,
    },
    action: { zh: '去网页看看', en: 'Open it on the web' },
  };
}
