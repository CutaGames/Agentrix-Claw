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
  for (const candidate of [routeId, resolvedId, active?.agentAccountId, active?.metadata?.agentAccountId]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate;
  }
  return undefined;
}
