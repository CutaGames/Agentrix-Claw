/**
 * C-86 #1: with the model pool out of accounts, 伙伴 showed the server's own error to the person, red and in English:
 * 「⚠️ 503 No available accounts: no available accounts」. A failure the server or the stream reports is now said in one
 * plain sentence in the app's language, with no status code and no English. The app's own sentences (「你的 Agent 不在线…」)
 * pass through unchanged.
 *
 * Pure data and functions only (no React Native import).
 */
export const CHAT_UNAVAILABLE_TEXT = {
  en: "AI can't reply right now. Please try again in a little while.",
  zh: 'AI 暂时用不了，过一会儿再试。',
} as const;

const HAN = /[\u3400-\u9fff]/;
/** A status code, or the words servers, gateways and the network use for a failure. */
const TECHNICAL =
  /\b[1-5]\d\d\b|no available accounts|upstream|quota|rate.?limit|exceeded|\bECONN|\bETIMEDOUT|timed? ?out|gateway|service unavailable|internal server error|unauthori[sz]ed|forbidden|stream error|^AI error$|UnknownError|AI service error|fetch failed|network request failed|status code/i;

export function chatFailureText(raw: string | null | undefined, language: 'en' | 'zh'): string {
  const text = (raw ?? '').trim();
  if (!text || TECHNICAL.test(text)) return CHAT_UNAVAILABLE_TEXT[language];
  // Chinese on screen: a sentence with no Chinese in it came from a server, not from the app.
  if (language === 'zh' && !HAN.test(text)) return CHAT_UNAVAILABLE_TEXT.zh;
  return text;
}
