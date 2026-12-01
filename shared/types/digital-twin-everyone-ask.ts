/**
 * 人人都有分身 v1: what the owner is told after asking the twin a question in private, and how teaching it starts.
 * One file for the Web home and the phone, so the two never say different things about the same answer.
 */
import type { DigitalTwinAnswerClassV1, DigitalTwinNoAnswerReasonV1 } from './digital-twin';

/**
 * What a private answer was, for the owner. "No answer" covers three different things: it was never told (teach it),
 * the topic is one it never answers (telling it more changes nothing), or no model could answer just now.
 */
export const DIGITAL_TWIN_EVERYONE_ASK_OUTCOMES_V1 = ['confirmed', 'inferred', 'unknown', 'off_limits', 'unavailable'] as const;
export type DigitalTwinEveryoneAskOutcomeV1 = (typeof DIGITAL_TWIN_EVERYONE_ASK_OUTCOMES_V1)[number];

const NEVER_TOLD: readonly DigitalTwinNoAnswerReasonV1[] = ['insufficient_source', 'source_conflict'];
const NOT_NOW: readonly DigitalTwinNoAnswerReasonV1[] = ['stale_projection', 'self_model_unavailable', 'model_outage', 'provider_unavailable'];

/** A reason this file does not know (a newer server) counts as a topic it never answers: that offers no teaching. */
export function digitalTwinEveryoneAskOutcomeV1(output: {
  marker: DigitalTwinAnswerClassV1;
  decision?: { noAnswerReason?: DigitalTwinNoAnswerReasonV1 } | null;
}): DigitalTwinEveryoneAskOutcomeV1 {
  if (output.marker !== 'no_answer') return output.marker;
  const reason = output.decision?.noAnswerReason;
  if (!reason || NEVER_TOLD.includes(reason)) return 'unknown';
  return NOT_NOW.includes(reason) ? 'unavailable' : 'off_limits';
}

/**
 * Whether a Visitor's question the twin could not answer goes on the owner's list to add a line to: only when it was never
 * told (`unknown` above). A topic the platform, the mandate or the owner closed is refused before anything the owner wrote is
 * read, so a line changes nothing; a moment no model could answer is not something it lacked.
 */
export function digitalTwinEveryoneQuestionTeachableV1(reasonCodes: readonly string[]): boolean {
  return NEVER_TOLD.some((reason) => reasonCodes.includes(reason));
}

export const DIGITAL_TWIN_EVERYONE_ASK_OUTCOME_COPY_V1: Record<DigitalTwinEveryoneAskOutcomeV1, { zh: string; en: string }> = {
  confirmed: { zh: '用的是你说过的话', en: 'From what you said' },
  inferred: { zh: 'AI 推断，没经你确认', en: 'AI inference, not confirmed by you' },
  unknown: { zh: '它不知道，会转给你', en: 'It doesn’t know; it hands this to you' },
  off_limits: { zh: '这类话题它不代答，会转给你', en: 'It never answers this kind of topic; it hands it to you' },
  unavailable: { zh: '它现在答不了，过一会儿再问', en: 'It cannot answer right now; ask again in a moment' },
};

/**
 * Under 「私下问它一句」. The owner's ask also reads what was kept for the owner only, so its answer is not what a Visitor
 * hears; a Visitor's ask reads only what may be used on the card.
 */
export const DIGITAL_TWIN_EVERYONE_ASK_CAPTION_V1: { zh: string; en: string } = {
  zh: '它会用你给它的全部内容回答，连「只私下用」的也用；别人问时，它只用标为「名片上也能用」的。只有你能看到。',
  en: 'It answers from everything you gave it, private-only items included; when others ask, it uses only what is marked usable on the card. Only you can see this.',
};

/** A question can be 2,000 characters and a note 1,000: quote only the start, so there is room for the answer. */
export const DIGITAL_TWIN_EVERYONE_TEACH_QUOTE_MAX_V1 = 120;

/** What the note box starts with when the owner teaches the twin about a question it could not answer. */
export function digitalTwinEveryoneTeachPrefillV1(question: string, lang: 'zh' | 'en'): string {
  const characters = Array.from(question.replace(/\s+/g, ' ').trim());
  const quoted =
    characters.length > DIGITAL_TWIN_EVERYONE_TEACH_QUOTE_MAX_V1
      ? `${characters.slice(0, DIGITAL_TWIN_EVERYONE_TEACH_QUOTE_MAX_V1).join('')}…`
      : characters.join('');
  return lang === 'zh' ? `关于「${quoted}」：` : `About "${quoted}": `;
}

/**
 * A note that still starts the way `digitalTwinEveryoneTeachPrefillV1` started it is the owner's answer to that question:
 * the quoted question and what the owner wrote after it. Null when the start was changed, the quote was cut short (the
 * question it stood for is not known) or nothing follows it.
 */
export function digitalTwinEveryoneTaughtAnswerV1(note: string): { question: string; answer: string } | null {
  const match = /^关于「([^\n]+?)」：([\s\S]*)$/.exec(note) ?? /^About "([^\n]+?)": ([\s\S]*)$/.exec(note);
  if (!match) return null;
  const question = match[1].trim();
  const answer = match[2].trim();
  if (!question || !answer || question.endsWith('…')) return null;
  return { question, answer };
}

/** A question asked again is the same question when the words match; spaces, punctuation and case do not count (three-end-1121 N-6). */
export function digitalTwinEveryoneSameQuestionKeyV1(question: string): string {
  return question.toLowerCase().replace(/[\s\p{P}]+/gu, '');
}

/**
 * A note is worth saving once the owner wrote something of their own. The prefill alone teaches nothing, and saved as
 * the answer to a visitor's question it would take that question off the list.
 */
export function digitalTwinEveryoneNoteReadyV1(text: string, prefill: string = ''): boolean {
  const written = text.trim();
  return written.length > 0 && written !== prefill.trim();
}
