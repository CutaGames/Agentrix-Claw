export interface AgentDisplayNameSource {
  id?: unknown;
  name?: unknown;
  metadata?: Record<string, unknown> | null;
}

function nonEmptyText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Resolve a stable, non-empty Agent label across current and legacy instance DTOs.
 * The UI must not trust historical persisted data or backend rows to contain a
 * usable `name`, so known metadata aliases are checked before the caller's
 * contextual fallback.
 */
export function resolveAgentDisplayName(
  instance: AgentDisplayNameSource | null | undefined,
  fallback = 'My Agent',
): string {
  const metadata = instance?.metadata;
  const candidates = [
    instance?.name,
    metadata?.displayName,
    metadata?.agentName,
    metadata?.name,
  ];

  for (const candidate of candidates) {
    const value = nonEmptyText(candidate);
    if (value) return value;
  }

  return nonEmptyText(fallback) ?? 'My Agent';
}

const UNCHOSEN_NAMES = new Set(['my agent', 'agent']);

/**
 * The chat title for an Agent. An Agent made with one tap is named `My Agent` by the server, which reads as untranslated
 * text on a Chinese screen, so that default (and a missing name) follows the app language; a chosen name is kept.
 */
export function agentTitleName(name: unknown, t: (desc: { en: string; zh: string }) => string): string {
  const value = nonEmptyText(name);
  if (!value || UNCHOSEN_NAMES.has(value.toLowerCase())) return t({ en: 'My Agent', zh: '我的 Agent' });
  return value;
}

/**
 * The first message of a new chat, in the Agent's own voice. An Agent without a chosen name introduces itself without
 * one: 「我是我的 Agent」 is the owner's words, not the Agent's.
 */
export function agentGreeting(name: unknown, t: (desc: { en: string; zh: string }) => string): string {
  const value = nonEmptyText(name);
  if (!value || UNCHOSEN_NAMES.has(value.toLowerCase())) {
    return t({ en: "Hi! I'm your personal AI agent. What would you like to do next?", zh: '你好！我是你的个人智能体。接下来想让我帮你做什么？' });
  }
  return t({
    en: `Hi! I'm **${value}**, your personal AI agent. What would you like to do next?`,
    zh: `你好！我是 **${value}**，你的个人智能体。接下来想让我帮你做什么？`,
  });
}
