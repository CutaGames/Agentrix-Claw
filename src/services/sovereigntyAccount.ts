/**
 * C-83 #5 ①: 「我的 → 权限与急停」 found the account to show only through the on-chain authorization overview, which names the
 * "pet" agent and has none for an account that just made its twin, so a new account saw 「未找到主宠 agent 账户。」 while 「分身 →
 * 公开状态与急停」 worked. The page now falls back to the agent the app is already using (the same one that page uses).
 */
export function sovereigntyAccountId(
  routeId: string | undefined,
  resolvedId: string | null | undefined,
  active: { agentAccountId?: string | null; metadata?: { agentAccountId?: string | null } | null } | null | undefined,
): string | undefined {
  // QA-15 ② (12-01): the Agent the app is using comes before the overview's answer, so this page and 「分身 → 公开状态与急停」
  // always show the same Agent.
  for (const candidate of [routeId, activeSovereigntyAccountId(active), resolvedId]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate;
  }
  return undefined;
}

/**
 * The Agent account the app is using, or undefined. QA-15 ② (12-01): the overview the page used to ask first
 * (GET /v1/pet-earnings/onchain/mandates) makes a whole new Agent named after the pet (「Aira」) when the pet has none
 * bound, so opening 「权限与急停」 once gave a staging account a second Agent, and the page then showed and changed that one.
 * The page asks the overview only when the app has no Agent account of its own.
 */
export function activeSovereigntyAccountId(
  active: { agentAccountId?: string | null; metadata?: { agentAccountId?: string | null } | null } | null | undefined,
): string | undefined {
  for (const candidate of [active?.agentAccountId, active?.metadata?.agentAccountId]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate;
  }
  return undefined;
}
