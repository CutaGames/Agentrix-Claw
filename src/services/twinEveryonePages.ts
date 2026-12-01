/**
 * 人人都有分身 v1 on the phone: what the three pages (补充 / 复核 / 公开) decide and say, kept out of React so it can be
 * tested. Same words and limits as the Web home (`frontend/components/digital-twin/TwinEveryoneHome.tsx`); the writes
 * themselves are in twinEveryoneEdit.ts.
 */
import {
  DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1,
  DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1,
  digitalTwinEveryoneAskOutcomeV1,
  digitalTwinEveryoneNoteReadyV1,
  digitalTwinEveryoneTeachPrefillV1,
  type DigitalTwinEveryoneAskOutcomeV1,
} from '../../shared/types/digital-twin-everyone-ask';
import {
  DIGITAL_TWIN_EVERYONE_G1_CODES_V1,
  DIGITAL_TWIN_EVERYONE_LIMITS_V1,
  digitalTwinEveryoneOwnerNameV1,
  type DigitalTwinEveryoneHomeV1,
  type DigitalTwinEveryoneTwinViewV1,
} from '../../shared/types/digital-twin-everyone';
import { zhNameV1 } from '../../shared/types/zh-name-spacing';
import { APP_URL } from '../config/env';
import { twinCardAttributedLink, twinCardShareUrl } from './twinCard';
import { twinEveryoneIdempotencyKey, type TwinEveryoneHomeRead } from './twinEveryone';
import { joinWebUrl } from './webHandoff';

type Copy = { zh: string; en: string };
type Lang = 'zh' | 'en';

const LIMITS = DIGITAL_TWIN_EVERYONE_LIMITS_V1;

/** The query the twin home already uses (TwinHomeScreen): the pages read and update the same cached home. */
export const TWIN_EVERYONE_QUERY_KEY = ['four-zone', 'twin-everyone'] as const;

/** The three pages, as the navigator registers them (分身 stack, no params). */
export const TWIN_EVERYONE_ROUTES = { edit: 'TwinEveryoneEdit', review: 'TwinEveryoneReview', publish: 'TwinEveryonePublish' } as const;

/** A home returned by a write, in the shape the shared query holds. */
export function twinEveryoneHomeRead(home: DigitalTwinEveryoneHomeV1): TwinEveryoneHomeRead {
  if (home.status === 'unavailable') return { kind: 'absent' };
  return { kind: 'ready', home: home as Exclude<DigitalTwinEveryoneHomeV1, { status: 'unavailable' }> };
}

function cleanLine(value: string | null | undefined): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

/**
 * The server names a twin after the confirmed card name, then the owner's nickname, then the Agent, and an Agent made
 * by one tap is called "My Agent" (seen in the emulator, 11-21: a new account's twin read "My Agent 的分身" and the
 * card name came filled in as "My Agent"). That is not the owner's name, so it is treated as no name, as on the Web.
 */
export const twinEveryoneOwnerName: (displayName: string | null | undefined) => string = digitalTwinEveryoneOwnerNameV1;

export function twinEveryoneTitle(displayName: string | null | undefined): Copy {
  const name = twinEveryoneOwnerName(displayName);
  return name ? { zh: `${zhNameV1(name, { leading: false })}的分身`, en: `${name}’s twin` } : { zh: '我的分身', en: 'My twin' };
}

/** The line under the "它懂你多少" bar: what the owner has given it so far. */
export function twinEveryoneGaveCopy(knowledge: DigitalTwinEveryoneTwinViewV1['knowledge']): Copy {
  return {
    zh: `你给了它：${knowledge.hasIntro ? '一句介绍 · ' : ''}${knowledge.answeredQuestions} 道题 · ${knowledge.notes} 件事${knowledge.linkedImports ? ` · ${knowledge.linkedImports} 份资料` : ''}。给得越多，它越懂你；这不是考试分数。`,
    en: `You gave it: ${knowledge.hasIntro ? 'an intro · ' : ''}${knowledge.answeredQuestions} answers · ${knowledge.notes} notes${knowledge.linkedImports ? ` · ${knowledge.linkedImports} imports` : ''}. The more you give, the better it knows you; this is not a test score.`,
  };
}

/** What the note box starts with when the owner teaches the twin about a question it could not answer (as on the Web). */
export const twinEveryoneTeachPrefill: (question: string, lang: Lang) => string = digitalTwinEveryoneTeachPrefillV1;

/** A note is worth saving once the owner wrote something of their own: the prefill alone teaches nothing. */
export const twinEveryoneNoteReady: (text: string, prefill?: string) => boolean = digitalTwinEveryoneNoteReadyV1;

/**
 * What a private answer was, for the owner: never told (teach it), a topic it never answers, or no model could answer
 * just now. The cases and their words are the Web home's too (shared/types/digital-twin-everyone-ask.ts).
 */
export type TwinEveryoneAskOutcome = DigitalTwinEveryoneAskOutcomeV1;
export const twinEveryoneAskOutcome = digitalTwinEveryoneAskOutcomeV1;
export const TWIN_EVERYONE_ASK_OUTCOME_COPY: Record<TwinEveryoneAskOutcome, Copy> = DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1;
/** Under 「私下问它一句」: it answers the owner from private-only items too, which a Visitor never hears. */
export const TWIN_EVERYONE_ASK_CAPTION: Copy = DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1;

/** The list with one more never-answer topic, or null when there is nothing to add (empty, already there, list full). */
export function twinEveryoneAddBoundary(topics: readonly string[], draft: string): string[] | null {
  const topic = cleanLine(draft).slice(0, LIMITS.boundaryMaxChars).trim();
  if (!topic || topics.includes(topic) || topics.length >= LIMITS.boundariesMax) return null;
  return [...topics, topic];
}

/**
 * Room kept under the field being typed in while the keyboard is open (hooks/useKeyboardRoom): the "may also be used
 * on the card" row and the row with the button that saves it (104 dp from the bottom of the answer box to the bottom
 * of its buttons, measured in the emulator).
 */
export const TWIN_EVERYONE_ROOM_UNDER_FIELD = 124;

/** How much of what the owner gave may be used on the public card. */
export function twinEveryonePublicCounts(twin: Pick<DigitalTwinEveryoneTwinViewV1, 'answers' | 'notes'>): { answers: number; notes: number } {
  return {
    answers: twin.answers.filter((answer) => answer.facet === 'public').length,
    notes: twin.notes.filter((note) => note.facet === 'public').length,
  };
}

/**
 * A retried save must not add the same thing twice, so the same words keep the same Idempotency-Key; changed words get
 * a new one (the server refuses one key with different words).
 */
export function twinEveryoneDraftKey(
  previous: { text: string; key: string } | null | undefined,
  text: string,
  make: () => string = twinEveryoneIdempotencyKey,
): { text: string; key: string } {
  return previous && previous.text === text ? previous : { text, key: make() };
}

export type TwinEveryonePublishStep =
  /** The card is public: show the link, the visitor count and "take it back". */
  | 'published'
  /** The server says it cannot be published now (`publicCard.blockedBy`). */
  | 'blocked'
  /** A licensed-trade card shows five identity lines; those are filled in and previewed on the Web for now. */
  | 'web_regulated'
  /** This build has no phone key, so the phone cannot confirm it is the owner (D16, owner 10-07). */
  | 'web_build'
  /** Name, statement, preview, confirm. */
  | 'form';

export function twinEveryonePublishStep(twin: Pick<DigitalTwinEveryoneTwinViewV1, 'publicCard' | 'regulated'>, phoneKeyBuild: boolean): TwinEveryonePublishStep {
  if (twin.publicCard.state === 'published') return 'published';
  if (!twin.publicCard.canPublish) return 'blocked';
  if (twin.regulated) return 'web_regulated';
  return phoneKeyBuild ? 'form' : 'web_build';
}

/** Why the card cannot be published now. The licensed-trade steps point to the Web, where they are done. */
export function twinEveryoneBlockedCopy(blockedBy: string | null | undefined): Copy {
  switch (blockedBy) {
    case 'twin_stop':
      return { zh: '分身停用时不能公开。', en: 'A stopped twin cannot be published.' };
    case 'twin_everyone:revoked':
      return { zh: '你的身份核验已被撤销，暂时不能公开名片。', en: 'Your identity verification was revoked, so the card cannot be published for now.' };
    case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing:
      return { zh: '请先在网页上填五项身份信息。', en: 'Fill in the five identity lines on the web first.' };
    case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaCheckPending:
      return {
        zh: '等后台核对：后台和 CEA 公共登记册比对好以后，名片才能公开。',
        en: 'Waiting for the back-office check: the card can go public once your lines are checked against the CEA Public Register.',
      };
    case DIGITAL_TWIN_EVERYONE_G1_CODES_V1.agencyReviewMissing:
      return {
        zh: '等公司审核：在网页上把摘要值发给公司，审核好以后名片才能公开。',
        en: 'Waiting for your agency’s review: send it the digest from the web; the card can go public once it is reviewed.',
      };
    default:
      return { zh: '公开名片暂时没有开放。', en: 'Public cards are not open yet.' };
  }
}

/** Where a blocked card sends the owner: the status page for a stopped twin, the Web for the licensed-trade steps. */
export function twinEveryoneBlockedAction(blockedBy: string | null | undefined): 'status' | 'web' | null {
  if (blockedBy === 'twin_stop') return 'status';
  const onWeb: readonly string[] = [
    DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaIdentityMissing,
    DIGITAL_TWIN_EVERYONE_G1_CODES_V1.ceaCheckPending,
    DIGITAL_TWIN_EVERYONE_G1_CODES_V1.agencyReviewMissing,
  ];
  return blockedBy && onWeb.includes(blockedBy) ? 'web' : null;
}

/**
 * The public page of a published card, and the same link as it is handed out from the phone: copied or shared
 * (`via=twin_card&ch=mobile`) and as a QR code (`ch=qr`).
 */
export function twinEveryoneShareLink(
  twin: Pick<DigitalTwinEveryoneTwinViewV1, 'agentAccountId' | 'publicCard'>,
  baseUrl: string = APP_URL,
): { page: string; shared: string; qr: string } | null {
  if (twin.publicCard.state !== 'published') return null;
  const page = twinCardShareUrl(twin.agentAccountId, { shareRoute: twin.publicCard.shareRoute, baseUrl });
  return page ? { page, shared: twinCardAttributedLink(page, 'mobile'), qr: twinCardAttributedLink(page, 'qr') } : null;
}

/** Share-sheet text: whose twin it is, what it does, and the link. Nothing private. */
export function twinEveryoneShareMessage(displayName: string | null | undefined, lang: Lang, url: string): string {
  const name = cleanLine(displayName);
  if (lang === 'zh') {
    return [`${name ? zhNameV1(name, { leading: false }) : '我'}的 AI 分身`, '可以直接问它。它只说本人说过的，不知道的会转给本人。', url].join('\n');
  }
  return [name ? `${name}’s AI twin` : 'My AI twin', 'Ask it anything. It only says what the person told it and hands the rest to them.', url].join('\n');
}

/** Articles, services, prices and bookings are set up in the professional settings, on the Web. */
export function twinEveryoneProWebUrl(twin: Pick<DigitalTwinEveryoneTwinViewV1, 'proSettingsRoute'>, baseUrl: string = APP_URL): string {
  return joinWebUrl(baseUrl, twin.proSettingsRoute);
}

/** The day a visitor asked, on this phone's calendar, for the review list. '' when the time cannot be read. */
export function twinEveryoneAskedOn(askedAt: string): string {
  const at = new Date(askedAt);
  if (Number.isNaN(at.getTime())) return '';
  const two = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** The question 需要你 sent the owner to answer, while it is still on the list; null once it was answered or dropped off. */
export function twinEveryoneReviewToAnswer<T extends { reviewRef: string }>(questions: readonly T[], reviewRef: unknown): T | null {
  if (typeof reviewRef !== 'string' || reviewRef === '') return null;
  return questions.find((item) => item.reviewRef === reviewRef) ?? null;
}
