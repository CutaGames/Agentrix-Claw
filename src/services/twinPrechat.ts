/**
 * A5: "two twins talk first" on the phone, the owner's side (the web's `frontend/lib/twin-prechat/client.ts` and
 * `labels.ts`). After a client agreed to a referral and before the owner approves, the owner's twin can ask the peer's twin
 * one round (does the peer take this kind of request, when are they free, what the card says about a condition). The owner
 * still approves or not; nothing here approves. The owner's own settings: the two switches and how many rounds a day.
 *
 * Only in builds with `EXPO_PUBLIC_TWIN_PRECHAT=1` inside an `EXPO_PUBLIC_INTRODUCTIONS=1` build; the server answers 404
 * while `TWIN_PRECHAT_V0_ENABLED` is off or the owner is outside the L9 list, and the block then draws nothing. Every answer
 * is decoded like the web decodes it (strict: an extra field means the two disagree). No React Native import.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { REPRESENTATION_DENIAL_REASONS, type RepresentationDenialReasonV1 } from '../../shared/types/representation-mandate';
import { INTRODUCTION_NEED_REGIONS_V1, type IntroductionNeedRegionV1 } from '../../shared/types/introduction';
import {
  TWIN_PRECHAT_CARD_CATEGORIES_V0,
  TWIN_PRECHAT_CARD_SCHEMA_VERSION_V0,
  twinPrechatTextViolationsV0,
  type TwinPrechatCardCategoryV0,
  type TwinPrechatCardV0,
  type TwinPrechatViolationV0,
  TWIN_PRECHAT_CLOSE_REASONS_V0,
  TWIN_PRECHAT_INITIATOR_MANDATE_DENIED_V0,
  TWIN_PRECHAT_OUTCOMES_V0,
  TWIN_PRECHAT_QUESTION_KINDS_V0,
  TWIN_PRECHAT_REFUSAL_CODES_V0,
  TWIN_PRECHAT_RESPONDER_PRIVATE_REFUSALS_V0,
  decodeTwinPrechatMessageV0,
  decodeTwinPrechatProfilePatchV0,
  type TwinPrechatClarifyFieldV0,
  type TwinPrechatInitiatorRefusalV0,
  type TwinPrechatMessageV0,
  type TwinPrechatOutcomeV0,
  type TwinPrechatProfilePatchV0,
  type TwinPrechatProfileV0,
  type TwinPrechatQuestionKindV0,
  type TwinPrechatRoundViewV0,
  type TwinPrechatSlotV0,
  type TwinPrechatStartOutcomeV0,
  type TwinPrechatSummaryV0,
} from '../../shared/types/twin-prechat';
import { INTRODUCTIONS_ENABLED, IntroductionsError, introductionsFailureOf } from './introductions';
import { NEED_CATEGORY_LABELS, type Words } from './introductionWords';

export function isTwinPrechatMobileEnabled(value: string | undefined): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const TWIN_PRECHAT_ENABLED = INTRODUCTIONS_ENABLED && isTwinPrechatMobileEnabled(process.env.EXPO_PUBLIC_TWIN_PRECHAT);

export const TWIN_PRECHAT_ROUTES = {
  profile: '/twin-prechat/profile',
  rounds: '/twin-prechat/rounds',
  round: (introductionId: string): string => `/twin-prechat/rounds/${encodeURIComponent(introductionId)}`,
} as const;

/** What the owner may be told when a round does not start: the peer's own settings all read as `responder_unavailable`. */
export const TWIN_PRECHAT_INITIATOR_REFUSALS: readonly TwinPrechatInitiatorRefusalV0[] = [
  ...TWIN_PRECHAT_REFUSAL_CODES_V0.filter((code) => !(TWIN_PRECHAT_RESPONDER_PRIVATE_REFUSALS_V0 as readonly string[]).includes(code)),
  'responder_unavailable',
] as TwinPrechatInitiatorRefusalV0[];

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec => typeof value === 'object' && value !== null && !Array.isArray(value);
const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === 'string' && (list as readonly string[]).includes(value);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const hasOnly = (value: Rec, keys: readonly string[]): boolean => Object.keys(value).every((key) => keys.includes(key));
const ROUND_KEYS = ['introductionId', 'side', 'messages', 'summary', 'startedAt', 'receiptSigned'] as const;
const SUMMARY_KEYS = ['questionKinds', 'outcome', 'closeReason', 'slotCount', 'messageCount'] as const;

export function decodeTwinPrechatProfileViewV0(value: unknown): TwinPrechatProfileV0 | null {
  if (!isRecord(value)) return null;
  const { cardRev, ...rest } = value;
  if (!isCount(cardRev)) return null;
  const decoded = decodeTwinPrechatProfilePatchV0(rest);
  if (decoded.ok === false) return null;
  const { initiatorOptIn, responderOptIn, dailyCap, card } = decoded.value;
  if (initiatorOptIn === undefined || responderOptIn === undefined || dailyCap === undefined || card === undefined) return null;
  return { initiatorOptIn, responderOptIn, dailyCap, card, cardRev };
}

function decodeSummary(value: unknown): TwinPrechatSummaryV0 | null {
  if (!isRecord(value) || !hasOnly(value, SUMMARY_KEYS)) return null;
  const { questionKinds, outcome, closeReason, slotCount, messageCount } = value;
  if (!Array.isArray(questionKinds) || !questionKinds.every((kind) => isOneOf(TWIN_PRECHAT_QUESTION_KINDS_V0, kind))) return null;
  if (!isOneOf(TWIN_PRECHAT_OUTCOMES_V0, outcome)) return null;
  const close = closeReason === null ? null : isOneOf(TWIN_PRECHAT_CLOSE_REASONS_V0, closeReason) ? closeReason : undefined;
  if (close === undefined || !isCount(slotCount) || !isCount(messageCount)) return null;
  return { questionKinds: [...(questionKinds as TwinPrechatQuestionKindV0[])], outcome, closeReason: close, slotCount, messageCount };
}

export function decodeTwinPrechatRoundViewV0(value: unknown): TwinPrechatRoundViewV0 | null {
  if (!isRecord(value) || !hasOnly(value, ROUND_KEYS)) return null;
  const { introductionId, side, messages, summary, startedAt, receiptSigned } = value;
  if (typeof introductionId !== 'string' || introductionId.length === 0) return null;
  if (side !== 'initiator' && side !== 'responder') return null;
  if (!Array.isArray(messages) || typeof startedAt !== 'string' || typeof receiptSigned !== 'boolean') return null;
  const decoded: TwinPrechatMessageV0[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const message = decodeTwinPrechatMessageV0(messages[i], `round.messages[${i}]`);
    if (message.ok === false) return null;
    decoded.push(message.value);
  }
  const decodedSummary = decodeSummary(summary);
  if (!decodedSummary) return null;
  return { introductionId, side, messages: decoded, summary: decodedSummary, startedAt, receiptSigned };
}

export function decodeTwinPrechatStartOutcomeV0(value: unknown): TwinPrechatStartOutcomeV0 | null {
  if (!isRecord(value)) return null;
  if (value.started === true) {
    const round = decodeTwinPrechatRoundViewV0(value.round);
    return round ? { started: true, round } : null;
  }
  if (value.started !== false) return null;
  if (value.code === TWIN_PRECHAT_INITIATOR_MANDATE_DENIED_V0) {
    return isOneOf(REPRESENTATION_DENIAL_REASONS, value.mandateReason) ? { started: false, code: TWIN_PRECHAT_INITIATOR_MANDATE_DENIED_V0, mandateReason: value.mandateReason } : null;
  }
  return isOneOf(TWIN_PRECHAT_INITIATOR_REFUSALS, value.code) ? { started: false, code: value.code } : null;
}

export interface MobileTwinPrechatClient {
  profile(): Promise<TwinPrechatProfileV0>;
  /** Only the fields given; the server answers with the whole profile. */
  saveProfile(patch: TwinPrechatProfilePatchV0): Promise<TwinPrechatProfileV0>;
  /** Asked once, one answer; nothing polls. */
  start(introductionId: string): Promise<TwinPrechatStartOutcomeV0>;
  /** `null`: no round this viewer may see. */
  round(introductionId: string): Promise<TwinPrechatRoundViewV0 | null>;
}

export function createMobileTwinPrechatClient(deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined }): MobileTwinPrechatClient {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const call = async (method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<unknown> => {
    const token = deps.token();
    if (!token) throw new IntroductionsError('no_session');
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(body === undefined ? {} : { body }),
      });
    } catch {
      throw new IntroductionsError('unavailable');
    }
    if (response.status < 200 || response.status >= 300) throw new IntroductionsError(introductionsFailureOf(response.status), response.status);
    return response.body;
  };
  const readWith = <T>(value: unknown, decode: (value: unknown) => T | null): T => {
    const decoded = decode(value);
    if (decoded === null) throw new IntroductionsError('unreadable');
    return decoded;
  };
  return {
    async profile() {
      return readWith(await call('GET', TWIN_PRECHAT_ROUTES.profile), decodeTwinPrechatProfileViewV0);
    },
    async saveProfile(patch) {
      const checked = decodeTwinPrechatProfilePatchV0(patch);
      if (checked.ok === false) throw new IntroductionsError('invalid', 400, null, checked.reasonCode);
      return readWith(await call('PUT', TWIN_PRECHAT_ROUTES.profile, checked.value), decodeTwinPrechatProfileViewV0);
    },
    async start(introductionId) {
      return readWith(await call('POST', TWIN_PRECHAT_ROUTES.rounds, { introductionId }), decodeTwinPrechatStartOutcomeV0);
    },
    async round(introductionId) {
      const body = await call('GET', TWIN_PRECHAT_ROUTES.round(introductionId));
      if (!isRecord(body) || !('round' in body)) throw new IntroductionsError('unreadable');
      if (body.round === null) return null;
      return readWith(body.round, decodeTwinPrechatRoundViewV0);
    },
  };
}

// ── words (the web's labels.ts) ───────────────────────────────────────────────────────

export const TWIN_PRECHAT_REFUSAL_WORDS: Readonly<Record<TwinPrechatInitiatorRefusalV0, Words>> = {
  flow_not_customer_first: { zh: '这件转介不是先问客户的那种，分身不能先聊。', en: 'This referral did not start with the client, so the twins cannot talk first.' },
  status_not_consented: { zh: '客户还没同意，分身不能先聊。', en: 'The client has not agreed yet, so the twins cannot talk first.' },
  consent_predates_prechat: {
    zh: '客户同意的时候，同意页上还没有「分身先聊」这一句，这一件请你本人去问。',
    en: 'When the client agreed, the consent page did not yet mention twins talking first. Please ask them yourself.',
  },
  initiator_not_in_cohort: { zh: '分身先聊还没对你开放。', en: 'Twins talking first is not open to you yet.' },
  initiator_not_opted_in: { zh: '你还没打开「让我的分身先去对一轮」。', en: 'You have not turned on “Let my twin talk first”.' },
  need_card_filtered: { zh: '客户写的那句话里有分身不能转述的内容，这一件请你本人去问。', en: 'The client’s note has something your twin cannot pass on. Please ask them yourself.' },
  initiator_daily_limit: { zh: '今天先聊的次数用完了，明天可以再发起。', en: 'You have used today’s rounds. You can start one again tomorrow.' },
  responder_not_in_peer_list: { zh: '对方不在你的同行名单里，分身不能先聊。', en: 'They are not on your peer list, so the twins cannot talk first.' },
  responder_not_agreed: { zh: '对方还没同意进你的同行名单，分身不能先聊。', en: 'They have not agreed to be on your peer list, so the twins cannot talk first.' },
  regulated_mismatch: { zh: '你们两位一位是持牌账户、一位不是，分身不能先聊。', en: 'One of you is a licensed account and the other is not, so the twins cannot talk first.' },
  already_ran: { zh: '这件转介已经先聊过一轮。', en: 'The twins already talked about this referral.' },
  pair_weekly_limit: { zh: '这周和这位同行先聊的次数用完了。', en: 'You have used this week’s rounds with this peer.' },
  responder_unavailable: { zh: '对方暂时不能先聊', en: 'They cannot talk first right now' },
};

export const TWIN_PRECHAT_MANDATE_DENIED_WORDS: Readonly<Record<RepresentationDenialReasonV1, Words>> = {
  mandate_missing: { zh: '你还没设代表范围。', en: 'You have not set what your twin may do.' },
  mandate_not_active: { zh: '你的代表范围没有生效。', en: 'What your twin may do is not in effect.' },
  mandate_expired: { zh: '你的代表范围已经过期。', en: 'What your twin may do has expired.' },
  action_not_granted: { zh: '代表范围里没有允许这件事。', en: 'Your twin is not allowed to do this.' },
  mode_not_granted: { zh: '代表范围里没有允许这种做法。', en: 'Your twin is not allowed to act this way.' },
  audience_not_granted: { zh: '代表范围里没有允许对同行说话。', en: 'Your twin is not allowed to speak to peers.' },
  channel_not_granted: { zh: '代表范围里没有允许这个渠道。', en: 'Your twin is not allowed to use this channel.' },
  data_class_not_granted: { zh: '代表范围里没有允许用到这类资料。', en: 'Your twin is not allowed to use this kind of information.' },
  topic_not_granted: { zh: '代表范围里没有允许这个话题。', en: 'Your twin is not allowed to talk about this.' },
  collection_not_granted: { zh: '代表范围里没有允许收集资料。', en: 'Your twin is not allowed to collect information.' },
  collection_over_ceiling: { zh: '超出了你在代表范围里定的上限。', en: 'This goes over a limit you set.' },
  currency_mismatch: { zh: '和代表范围里的币种对不上。', en: 'The currency does not match what you allowed.' },
  authority_unavailable: { zh: '暂时查不到你的代表范围，请稍后再试。', en: 'We cannot check what your twin may do right now. Please try again later.' },
};

export const TWIN_PRECHAT_OUTCOME_WORDS: Readonly<Record<TwinPrechatOutcomeV0, Words>> = {
  fit: { zh: '合适', en: 'A fit' },
  not_fit: { zh: '不合适', en: 'Not a fit' },
  needs_owner: { zh: '要问本人', en: 'Needs the owner' },
  incomplete: { zh: '没聊完', en: 'Not finished' },
};

export const TWIN_PRECHAT_CLARIFY_FIELD_WORDS: Readonly<Record<TwinPrechatClarifyFieldV0, Words>> = {
  category: { zh: '类别', en: 'kind of need' },
  region: { zh: '地区', en: 'area' },
  window: { zh: '时间', en: 'timing' },
  note: { zh: '说明', en: 'note' },
};

export const TWIN_PRECHAT_VIOLATION_WORDS: Readonly<Record<TwinPrechatViolationV0, Words>> = {
  money: { zh: '不能写价钱、费用、预算或押金。', en: 'No prices, fees, budgets or deposits.' },
  contact: { zh: '不能写电话、微信之类的联系方式，也不能写人名、学校名。', en: 'No phone numbers or other contact details, and no names of people or schools.' },
  address: { zh: '不能写具体地址、楼号或邮编。', en: 'No addresses, block numbers or postcodes.' },
  link: { zh: '不能放链接或网址。', en: 'No links or web addresses.' },
  too_long: { zh: '最多 300 个字。', en: 'At most 300 characters.' },
};

export function twinPrechatCardRevWords(rev: number): Words {
  return { zh: `接单卡第 ${rev} 版`, en: `Card version ${rev}` };
}

/** The sentences the phone uses, each the web's `TWIN_PRECHAT_WORDS` entry of the same key. */
export const TWIN_PRECHAT_WORDS = {
  settingsTitle: { zh: '分身先聊', en: 'Twins talk first' },
  settingsIntro: {
    zh: '客户同意转介以后、你批准之前，两边的分身（AI）可以先对一下对方做不做、什么时候有空。你的分身只用你在下面写的原话。',
    en: 'After a client agrees to a referral and before you approve it, the two twins (AI) can check whether the other side takes this kind of request and when they are free. Your twin uses only the words you write below.',
  },
  initiatorOptIn: { zh: '让我的分身先去对一轮', en: 'Let my twin talk first' },
  responderOptIn: { zh: '让同行的分身先来对一轮', en: 'Let peers’ twins talk to mine first' },
  dailyCap: { zh: '每天最多被对几轮', en: 'Most rounds a day with my twin' },
  dailyCapHint: { zh: '0 到 30，空着就是 30。', en: '0 to 30. Leave it empty for 30.' },
  cardTitle: { zh: '接单卡', en: 'What I take' },
  cardNoRev: { zh: '接单卡还没保存过。', en: 'The card has not been saved yet.' },
  cardRevNote: { zh: '分身回答时会注明用的是哪一版原话。', en: 'When your twin answers, it notes which version of your words it used.' },
  takes: { zh: '接', en: 'Take' },
  declines: { zh: '不接', en: 'Do not take' },
  unset: { zh: '不填', en: 'Leave blank' },
  regionsLegend: { zh: '服务哪些区（不选就是都做）', en: 'Areas you serve (none ticked means all)' },
  ownWords: { zh: '你的原话', en: 'In your own words' },
  conditionsTitle: { zh: '条件（最多 3 条）', en: 'Conditions (up to 3)' },
  conditionRef: { zh: '编号', en: 'Code' },
  conditionRefHint: { zh: '小写字母、数字或下划线，例如 pets', en: 'Lowercase letters, digits or _, for example pets' },
  addCondition: { zh: '加一条条件', en: 'Add a condition' },
  removeCondition: { zh: '删掉这条', en: 'Remove this one' },
  needText: { zh: '请写一句你自己的话。', en: 'Write a sentence in your own words.' },
  badRef: { zh: '编号只用小写字母、数字和下划线，不能重复。', en: 'Use lowercase letters, digits and _ only, and do not repeat a code.' },
  badField: { zh: '这一项填得不对，请改一下。', en: 'Please check this one.' },
  save: { zh: '保存', en: 'Save' },
  saving: { zh: '正在保存…', en: 'Saving…' },
  saved: { zh: '已保存。', en: 'Saved.' },
  saveFailed: { zh: '没保存上，请稍后再试。', en: 'That did not save. Please try again in a moment.' },
  loading: { zh: '正在读取……', en: 'Loading…' },
  unreadable: { zh: '暂时读不到。', en: 'Cannot load this right now.' },
  retry: { zh: '再试一次', en: 'Try again' },
  badCap: { zh: '请填 0 到 30 之间的整数，或者空着。', en: 'Enter a whole number from 0 to 30, or leave it empty.' },
  ask: { zh: '让分身先问问', en: 'Let my twin ask first' },
  asking: { zh: '正在问…', en: 'Asking…' },
  notOptedIn: { zh: '想让分身先问问对方，先在「分身先聊」里打开「让我的分身先去对一轮」。', en: 'To let your twin ask first, turn on “Let my twin talk first” under “Twins talk first”.' },
  toSettings: { zh: '去打开', en: 'Turn it on' },
  mandateLead: { zh: '你的代表范围没让分身去先聊：', en: 'Your twin was not allowed to talk first: ' },
  askFailed: { zh: '没问成，请稍后再试。', en: 'That did not work. Please try again in a moment.' },
  stillYours: { zh: '批不批准还是你来定。', en: 'Approving is still up to you.' },
  roundTitle: { zh: '两边分身先对的一轮', en: 'What the two twins said first' },
  outcomeLead: { zh: '结论：', en: 'Result: ' },
  basisLead: { zh: '依据：', en: 'Based on: ' },
  conditionLead: { zh: '条件', en: 'Condition' },
  clarifyLead: { zh: '想先确认：', en: 'Would like to check: ' },
  singaporeTime: { zh: '（新加坡时间）', en: ' (Singapore time)' },
  receiptSigned: { zh: '平台已存证', en: 'Recorded by the platform' },
  peerFallback: { zh: '这位同行', en: 'This peer' },
  referrer: { zh: '转介人', en: 'The referrer' },
  responderNote: {
    zh: '这是转介人的分身和你的分身（AI）先对的一轮，你的分身只用了你接单卡上的原话。',
    en: 'This is what the referrer’s twin and your twin (AI) said first. Your twin used only the words on your card.',
  },
} as const satisfies Record<string, Words>;

// ── the card form (the web's TwinPrechatSettings) ─────────────────────────────────────

export type TwinPrechatChoice = 'unset' | 'takes' | 'declines';
export interface TwinPrechatEntryForm {
  choice: TwinPrechatChoice;
  regions: IntroductionNeedRegionV1[];
  text: string;
}
export interface TwinPrechatConditionForm {
  key: number;
  ref: string;
  text: string;
}
export interface TwinPrechatForm {
  initiatorOptIn: boolean;
  responderOptIn: boolean;
  dailyCap: string;
  entries: Record<TwinPrechatCardCategoryV0, TwinPrechatEntryForm>;
  conditions: TwinPrechatConditionForm[];
}
/** Where the form is wrong: which field (`cap`, `entry:<category>:text|regions`, `condition:<key>:ref|text`, `save`) and why. */
export interface TwinPrechatFieldError {
  id: string;
  words: Words[];
  /** What the field is, for the line next to 保存 (the field may be off screen). */
  where: Words | null;
}

export function twinPrechatFormFrom(profile: TwinPrechatProfileV0): TwinPrechatForm {
  const entries = {} as Record<TwinPrechatCardCategoryV0, TwinPrechatEntryForm>;
  for (const category of TWIN_PRECHAT_CARD_CATEGORIES_V0) {
    const entry = profile.card?.entries.find((e) => e.category === category);
    entries[category] = entry ? { choice: entry.takes ? 'takes' : 'declines', regions: [...entry.regions], text: entry.text } : { choice: 'unset', regions: [], text: '' };
  }
  return {
    initiatorOptIn: profile.initiatorOptIn,
    responderOptIn: profile.responderOptIn,
    dailyCap: profile.dailyCap === null ? '' : String(profile.dailyCap),
    entries,
    conditions: (profile.card?.conditions ?? []).map((condition, key) => ({ key, ref: condition.ref, text: condition.text })),
  };
}

/** The card as it would be stored (`null` when nothing is filled in), and which form row each array slot came from. */
export function twinPrechatCardFrom(form: TwinPrechatForm): { card: TwinPrechatCardV0 | null; entryAt: TwinPrechatCardCategoryV0[]; conditionAt: number[] } {
  const entryAt = TWIN_PRECHAT_CARD_CATEGORIES_V0.filter((category) => form.entries[category].choice !== 'unset');
  const rows = form.conditions.filter((condition) => condition.ref.trim() !== '' || condition.text.trim() !== '');
  const entries = entryAt.map((category) => {
    const entry = form.entries[category];
    const takes = entry.choice === 'takes';
    return { category, takes, regions: takes ? INTRODUCTION_NEED_REGIONS_V1.filter((region) => entry.regions.includes(region)) : [], text: entry.text.trim() };
  });
  const conditions = rows.map((condition) => ({ ref: condition.ref.trim(), text: condition.text.trim() }));
  const card = entries.length > 0 || conditions.length > 0 ? { v: TWIN_PRECHAT_CARD_SCHEMA_VERSION_V0, entries, conditions } : null;
  return { card, entryAt, conditionAt: rows.map((condition) => condition.key) };
}

function textWords(reasonCode: string, text: string): Words[] {
  if (reasonCode === 'too_long') return [TWIN_PRECHAT_VIOLATION_WORDS.too_long];
  if (reasonCode === 'text_violation') {
    const kinds = twinPrechatTextViolationsV0(text.trim());
    return kinds.length > 0 ? kinds.map((kind) => TWIN_PRECHAT_VIOLATION_WORDS[kind]) : [TWIN_PRECHAT_WORDS.badField];
  }
  return [TWIN_PRECHAT_WORDS.needText];
}

/** The decoder's field (`profile.card.entries[2].text`) as the form row it came from. */
export function twinPrechatErrorAt(field: string, reasonCode: string, form: TwinPrechatForm, built: ReturnType<typeof twinPrechatCardFrom>): TwinPrechatFieldError {
  const W = TWIN_PRECHAT_WORDS;
  if (field === 'profile.dailyCap') return { id: 'cap', words: [W.badCap], where: W.dailyCap };
  const at = /^profile\.card\.(entries|conditions)\[(\d+)\]\.(\w+)$/.exec(field);
  if (at && at[1] === 'entries') {
    const category = built.entryAt[Number(at[2])];
    if (category && at[3] === 'text') return { id: `entry:${category}:text`, words: textWords(reasonCode, form.entries[category].text), where: NEED_CATEGORY_LABELS[category] };
    if (category && at[3] === 'regions') return { id: `entry:${category}:regions`, words: [W.badField], where: NEED_CATEGORY_LABELS[category] };
  }
  if (at && at[1] === 'conditions') {
    const key = built.conditionAt[Number(at[2])];
    const index = form.conditions.findIndex((condition) => condition.key === key);
    const row = form.conditions[index];
    const where = { zh: `${W.conditionLead.zh} ${index + 1}`, en: `${W.conditionLead.en} ${index + 1}` };
    if (row && at[3] === 'ref') return { id: `condition:${row.key}:ref`, words: [W.badRef], where };
    if (row && at[3] === 'text') return { id: `condition:${row.key}:text`, words: textWords(reasonCode, row.text), where };
  }
  return { id: 'save', words: [W.badField], where: null };
}

/**
 * The patch to save, as the web builds it: the three settings always, the card only when it changed (each saved card is a
 * new version the twin's answers cite). Checked with the shared decoder first; a wrong field says which.
 */
export function twinPrechatSavePatch(form: TwinPrechatForm, profile: TwinPrechatProfileV0): { ok: true; patch: TwinPrechatProfilePatchV0 } | { ok: false; error: TwinPrechatFieldError } {
  const capText = form.dailyCap.trim();
  if (capText !== '' && !/^\d{1,2}$/.test(capText)) return { ok: false, error: { id: 'cap', words: [TWIN_PRECHAT_WORDS.badCap], where: TWIN_PRECHAT_WORDS.dailyCap } };
  const built = twinPrechatCardFrom(form);
  const patch: TwinPrechatProfilePatchV0 = { initiatorOptIn: form.initiatorOptIn, responderOptIn: form.responderOptIn, dailyCap: capText === '' ? null : Number(capText) };
  if (JSON.stringify(built.card) !== JSON.stringify(twinPrechatCardFrom(twinPrechatFormFrom(profile)).card)) patch.card = built.card;
  const checked = decodeTwinPrechatProfilePatchV0(patch);
  if (checked.ok === false) return { ok: false, error: twinPrechatErrorAt(checked.field, checked.reasonCode, form, built) };
  return { ok: true, patch: checked.value };
}

const WEEKDAY: Record<'zh' | 'en', string[]> = {
  zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A slot in Singapore time (UTC+8, no summer time), written without depending on the phone's Intl data. */
export function twinPrechatSlotText(slot: TwinPrechatSlotV0, lang: 'zh' | 'en'): string {
  const sg = (iso: string) => new Date(Date.parse(iso) + 8 * 60 * 60 * 1000);
  const day = (d: Date) =>
    lang === 'zh' ? `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${WEEKDAY.zh[d.getUTCDay()]}` : `${WEEKDAY.en[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_EN[d.getUTCMonth()]}`;
  const time = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  const start = sg(slot.startAt);
  const end = sg(slot.endAt);
  return day(start) === day(end) ? `${day(start)} ${time(start)}–${time(end)}` : `${day(start)} ${time(start)} – ${day(end)} ${time(end)}`;
}
