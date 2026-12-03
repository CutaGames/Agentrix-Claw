/**
 * chatChrome — what the 伙伴 chat shows around the conversation (T7 r1, 10-16). Pure, so the rules are pinned by a test.
 *
 * The first simulated-user round on the phone found the composer carrying a "执行 🔒端侧 / 🤖智能 / ☁️云端" switch and a
 * permanent "LLM 预算 $0.00 / $0.30 FREE 0%" strip under it for every chat, in the default 入门 interface mode.
 */
import type { ExecutionMode, UiComplexity } from '../stores/settingsStore';

/**
 * The "where does it run" switch: shown in 进阶 and 专业, and in 入门 only once a tier other than the default 自动 is
 * chosen (so the choice stays visible and can be undone).
 */
export function chatExecutionModeVisible(uiComplexity: UiComplexity, executionMode: ExecutionMode): boolean {
  return uiComplexity !== 'beginner' || executionMode !== 'auto';
}

/** The monthly AI usage strip: shown when it matters (80 % used or more, or used up), and always in 专业. */
export function llmBudgetBarVisible(input: { usagePercent: number; quotaExhausted: boolean; uiComplexity: UiComplexity }): boolean {
  if (input.quotaExhausted) return true;
  if (input.uiComplexity === 'professional') return true;
  return Number.isFinite(input.usagePercent) && input.usagePercent >= 80;
}

type ChromeCopy = { zh: string; en: string };

/**
 * C-121 F1 item 2 (inventory 3.1 item 3): the strip showed the tier as `FREE` / `PRO` in the Chinese interface. Tier
 * names follow `SubscriptionTier` (services/subscription.api.ts); an unknown tier says 「套餐」 rather than the raw id.
 */
const LLM_BUDGET_TIER_LABELS: Record<string, ChromeCopy> = {
  free: { zh: '免费版', en: 'Free' },
  lite: { zh: '轻量版', en: 'Lite' },
  plus: { zh: '进阶版', en: 'Plus' },
  pro: { zh: '专业版', en: 'Pro' },
  elite: { zh: '尊享版', en: 'Elite' },
  enterprise: { zh: '企业版', en: 'Enterprise' },
};

export function llmBudgetTierLabel(tier: unknown): ChromeCopy {
  const key = typeof tier === 'string' ? tier.trim().toLowerCase() : '';
  return LLM_BUDGET_TIER_LABELS[key] ?? { zh: '套餐', en: 'Plan' };
}

export type LlmBudgetChoice = { key: 'axp' | 'upgrade' | 'byok'; label: ChromeCopy; screen: 'AxpCenter' | 'Subscribe' | 'ApiKeys' };

/**
 * The choices when the month's AI usage is used up. 「AXP 抵扣」 opens AxpCenter, which an M0 build does not register
 * (mobileM0.ts), so the button did nothing there; it is offered only when that screen exists.
 */
export function llmBudgetExhaustedChoices(axpCenterRegistered: boolean): LlmBudgetChoice[] {
  const choices: LlmBudgetChoice[] = [];
  if (axpCenterRegistered) choices.push({ key: 'axp', label: { zh: 'AXP 抵扣', en: 'AXP Deduct' }, screen: 'AxpCenter' });
  choices.push({ key: 'upgrade', label: { zh: '升级套餐', en: 'Upgrade Plan' }, screen: 'Subscribe' });
  choices.push({ key: 'byok', label: { zh: '用自己的 AI 账号', en: 'BYOK (Use own key)' }, screen: 'ApiKeys' });
  return choices;
}
