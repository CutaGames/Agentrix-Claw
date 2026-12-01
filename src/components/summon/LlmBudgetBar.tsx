/**
 * LlmBudgetBar — Sprint G #14
 *
 * Displays LLM monthly budget usage in the Summon Tab footer.
 * Per cross-platform PRD §13.10: "Quota 可视化：钱包 / AXP 中心显示
 * '本月已用 $12.30 / $20'"
 *
 * Shows:
 *   - Progress bar (used / total)
 *   - Dollar amount used vs budget
 *   - Tier label
 *   - Tap → opens upgrade / AXP deduct / BYOK three-choice modal
 */
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../../theme/colors';
import { useI18n } from '../../stores/i18nStore';
import { fetchMyQuota, type TierQuota } from '../../services/subscription.api';
import { fetchQuotaStatus, type QuotaStatus } from '../../services/token-quota.service';
import { themedStyles } from '../../theme/useTheme';
import { useSettingsStore } from '../../stores/settingsStore';
import { useAuthStore } from '../../stores/authStore';
import { llmBudgetBarVisible } from '../../services/chatChrome';

export function LlmBudgetBar() {
  const { t } = useI18n();
  const uiComplexity = useSettingsStore((s) => s.uiComplexity);
  const navigation = useNavigation<any>();
  // A guest holds a token too, but GET /v1/me/quota answers 500 for a guest id (D-6, C-14); the bar needs both reads.
  const signedIn = useAuthStore((state) => state.isAuthenticated);

  const quotaQ = useQuery({
    queryKey: ['me-quota'],
    queryFn: fetchMyQuota,
    enabled: signedIn,
    staleTime: 60_000,
    retry: 1,
  });

  const usageQ = useQuery({
    queryKey: ['token-quota-me'],
    queryFn: fetchQuotaStatus,
    enabled: signedIn,
    staleTime: 30_000,
    retry: 1,
  });

  const quota = quotaQ.data;
  const usage = usageQ.data;

  const handlePress = useCallback(() => {
    if (usage?.quotaExhausted) {
      // Show three-choice modal per PRD §13.7 超额策略
      Alert.alert(
        t({ en: 'Budget Exhausted', zh: '预算已用完' }),
        t({
          en: 'Your monthly LLM budget is used up. Choose how to continue:',
          zh: '本月 LLM 预算已耗尽，选择继续方式：',
        }),
        [
          {
            text: t({ en: 'AXP Deduct', zh: 'AXP 抵扣' }),
            onPress: () => navigation.getParent?.()?.navigate('Me', { screen: 'AxpCenter' }),
          },
          {
            text: t({ en: 'Upgrade Plan', zh: '升级订阅' }),
            onPress: () => navigation.getParent?.()?.navigate('Me', { screen: 'Subscribe' }),
          },
          {
            text: t({ en: 'BYOK (Use own key)', zh: '自带 API Key' }),
            onPress: () => navigation.getParent?.()?.navigate('Me', { screen: 'ApiKeys' }),
          },
          { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
        ],
      );
    } else {
      // Navigate to subscription page
      navigation.getParent?.()?.navigate('Me', { screen: 'Subscribe' });
    }
  }, [usage?.quotaExhausted, navigation, t]);

  // ⚠️ Rules of Hooks: this early-return MUST come after ALL hooks above.
  // First-mount crash fix (2026-06-01): quota/usage can resolve as a partial
  // payload before the auth token fully hydrates, so guard the NESTED fields
  // we dereference (not just the top-level objects). Missing any → render
  // nothing until the next settled fetch (no throw → no AppErrorBoundary
  // remount that bounced the Summon tab back to World).
  if (
    !quota ||
    !usage ||
    typeof quota.llm_budget_cents_monthly !== 'number' ||
    typeof usage.usagePercent !== 'number' ||
    typeof quota.effective_tier !== 'string'
  ) {
    return null;
  }

  const budgetCents = quota.llm_budget_cents_monthly;
  const usedCents = Math.round((usage.usagePercent / 100) * budgetCents);
  const pct = Math.min(100, usage.usagePercent);
  // T7 r1 (10-16): a permanent "LLM 预算 $0.00 / $0.30 FREE 0%" strip sat between the composer and the tab bar for
  // every chat. It now shows when it matters (80 % used or more, or used up), and always in 专业 mode.
  if (!llmBudgetBarVisible({ usagePercent: usage.usagePercent, quotaExhausted: !!usage.quotaExhausted, uiComplexity })) {
    return null;
  }
  const isExhausted = usage.quotaExhausted;
  const isWarning = pct >= 80;

  const barColor = isExhausted
    ? '#ef4444'
    : isWarning
      ? '#f59e0b'
      : colors.accent;

  return (
    <Pressable style={styles.container} onPress={handlePress}>
      <View style={styles.row}>
        <Text style={styles.label}>
          {t({ en: 'AI usage this month', zh: '本月 AI 额度' })}
        </Text>
        <Text style={[styles.amount, isExhausted && styles.amountExhausted]}>
          ${(usedCents / 100).toFixed(2)} / ${(budgetCents / 100).toFixed(2)}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: barColor }]} />
      </View>
      <View style={styles.row}>
        <Text style={styles.tier}>
          {quota.effective_tier.toUpperCase()}
        </Text>
        <Text style={styles.pct}>
          {Math.round(pct)}%
          {isExhausted && ` · ${t({ en: 'Tap for options', zh: '点击选择' })}`}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  amount: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  amountExhausted: {
    color: '#ef4444',
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.bgSecondary,
    marginVertical: 6,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
  tier: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.accent,
  },
  pct: {
    fontSize: 10,
    color: colors.textMuted,
  },
}));
