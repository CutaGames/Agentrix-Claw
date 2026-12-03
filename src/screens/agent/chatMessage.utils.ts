/**
 * Chat message utilities — A5 minimal extraction (Sprint D, 2026-05-10).
 *
 * Pure string-processing helpers lifted out of AgentChatScreen.tsx. No
 * React / RN imports — 100% portable. These functions power message
 * bubble rendering (extract images/audio/video/file URLs, build display
 * text with markdown stripped, get copyable text).
 *
 * Why a separate file: AgentChatScreen.tsx is 4097 lines; moving these
 * 5 pure functions out trims the main file ~75 lines without touching
 * any runtime-critical path (SSE / local model / voice / tool calling).
 * The full A5 decomposition (MessageBubble, useStreamChunkBuffer, etc.)
 * stays deferred pending Maestro device regression coverage — see
 * docs/MOBILE_REFACTOR_AND_ECOSYSTEM_PLAN_2026-05.zh-CN.md §9.1 A5.
 */

import { findAgentPlanInTextV1 } from '../../../shared/types/agent-plan-text';

export interface ChatAttachmentLike {
  originalName: string;
  publicUrl?: string;
  localUri?: string;
}

export interface ChatMessageLike {
  content: string;
  attachments?: ChatAttachmentLike[] | null;
}

export function dedupeUrls(urls: string[]): string[] {
  return [...new Set(urls)];
}

export function extractUrlsFromMessage(content: string) {
  const markdownImageUrls = Array.from(
    content.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g),
  ).map((match) => match[1]);
  const plainUrls = Array.from(content.matchAll(/https?:\/\/[^\s)]+/g)).map((match) =>
    match[0].replace(/[),.;]+$/, ''),
  );
  const allUrls = dedupeUrls([...markdownImageUrls, ...plainUrls]);
  const imageUrls = allUrls.filter((url) =>
    /\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(url),
  );
  const audioUrls = allUrls.filter((url) =>
    /\.(mp3|wav|m4a|ogg|aac|flac|opus|wma)(\?.*)?$/i.test(url),
  );
  const videoUrls = allUrls.filter((url) =>
    /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url),
  );
  const fileUrls = allUrls.filter(
    (url) =>
      !imageUrls.includes(url) &&
      !audioUrls.includes(url) &&
      !videoUrls.includes(url) &&
      // `/api/uploads/…` is a platform uploads namespace — treat any URL
      // under that path as a file attachment regardless of extension.
      // Otherwise, only well-known document extensions qualify as files.
      (/\/api\/uploads\//.test(url) ||
        /\.(pdf|txt|md|csv|json|docx?|xlsx?|pptx?)(\?.*)?$/i.test(url)),
  );
  return { imageUrls, audioUrls, videoUrls, fileUrls };
}

export function getCopyableMessageText(message: ChatMessageLike): string {
  const attachmentLines = (message.attachments || []).map(
    (attachment) =>
      `${attachment.originalName}: ${attachment.publicUrl || attachment.localUri || ''}`,
  );
  return [message.content.trim(), ...attachmentLines].filter(Boolean).join('\n');
}

/** Strip basic markdown: **bold** → bold, *italic* → italic, `code` → code. */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1');
}

/**
 * QA-3 ② (12-01): a plan the model wrote into its answer in Plan mode (usually a desktop session, which the phone shows
 * through the chat mirror) came out on the phone as a screen of raw JSON. The phone has no plan card, so the plan is
 * read as a short list instead: 「计划：<goal>」, the reasoning, then the numbered steps. The text before and after the
 * plan stays. Same rule as the desktop for finding it (`findAgentPlanInTextV1`, fenced or not); on top of that every
 * step must have a plain description, so an answer that only looks a bit like a plan is left alone. Tool names are
 * internal and are not shown. Only for finished assistant answers; copy still gives the original text.
 */
/**
 * T-30 (release-1203 gaps #4): the newest finished assistant answer that reads as a plan (the rule above), or null.
 * Only the newest one gets 「批准」「拒绝」; the server decides whether it is still waiting.
 */
export function latestPlanMessageIdOf(messages: readonly { id: string; role: string; content?: string; streaming?: boolean; error?: boolean }[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'assistant') continue;
    if (message.streaming || message.error) return null;
    const content = message.content || '';
    return readablePlanText(content, 'zh') !== content ? message.id : null;
  }
  return null;
}

export function readablePlanText(content: string, language: 'zh' | 'en'): string {
  const match = findAgentPlanInTextV1(content);
  if (!match || match.plan.steps.length === 0) return content;
  const steps: string[] = [];
  for (const step of match.plan.steps) {
    if (!step || typeof step !== 'object' || Array.isArray(step)) return content;
    const description = (step as { description?: unknown }).description;
    if (typeof description !== 'string' || !description.trim()) return content;
    steps.push(description.trim());
  }
  const goal = match.plan.goal.trim();
  const reasoning = typeof match.plan.reasoning === 'string' ? match.plan.reasoning.trim() : '';
  const lines = [language === 'zh' ? `计划：${goal}` : `Plan: ${goal}`];
  if (reasoning) lines.push(reasoning);
  steps.forEach((description, index) => lines.push(`${index + 1}. ${description}`));
  const before = content.slice(0, match.start).trim();
  const after = content.slice(match.end).trim();
  return [before, lines.join('\n'), after].filter(Boolean).join('\n\n');
}

/**
 * QA-24 (12-01): with the model pool out of accounts, 伙伴 showed 「...」 for about 80 seconds before 「AI 暂时用不了」. The
 * stream route gave up after trying every pool model, then the chat asked again on the non-stream route, which runs
 * the same models and failed the same way. When the stream's error already says no model can answer (the pool is out,
 * busy or over its quota), the chat says so at once instead of asking again. A network drop or any other error still
 * gets the second try.
 */
const MODEL_UNAVAILABLE =
  /no available accounts|model(?:s)? (?:is |are )?(?:currently )?unavailable|service unavailable|\b503\b|\b429\b|rate.?limit|quota|overloaded|limit exceeded|payment required|\b402\b/i;

export function chatModelUnavailable(error: string | null | undefined): boolean {
  return typeof error === 'string' && MODEL_UNAVAILABLE.test(error);
}

/** QA-24: after this long with no word of the answer, 「...」 becomes the sentence below. */
export const CHAT_STILL_WAITING_AFTER_MS = 15_000;
export const CHAT_STILL_WAITING_TEXT = {
  zh: '还在等回答，可能要多等一会儿。',
  en: 'Still waiting for the answer. It may take a little longer.',
} as const;

export function buildDisplayMessageText(content: string): string {
  if (!content) return '';
  const { imageUrls, audioUrls, videoUrls, fileUrls } = extractUrlsFromMessage(content);
  let display = content
    .replace(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g, '')
    .replace(/\[User Attachments\][\s\S]*$/g, '')
    .trim();

  for (const url of [...imageUrls, ...audioUrls, ...videoUrls, ...fileUrls]) {
    display = display.replace(
      new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
      '',
    );
  }

  return stripInlineMarkdown(display)
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
