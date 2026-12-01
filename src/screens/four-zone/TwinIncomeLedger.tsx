/**
 * TwinIncomeLedger — the income ledger above the order list in 收入与回执 (A6, IOS-6). Balances per currency and mode, then the
 * latest lines in two groups: 出租与转介分成 and 技能与 Maker 分成（测试账）. Read-only; withdrawing is on the web. Shows nothing
 * while the server switch is off (404) or while reading, so the order list is never pushed down by a placeholder.
 */
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import {
  INCOME_SOURCE_WORDS,
  INCOME_TEST_MODE_WORDS,
  INCOME_WITHDRAW_ON_WEB_WORDS,
  groupIncomeEntries,
  incomeEntryAmount,
  minorToMajor,
  readAgentIncome,
} from '../../services/agentIncome';
import { getTwinIncomeWebUrl } from '../../services/webHandoff';
import type { AgentIncomeEntryViewV0 } from '../../../shared/types/agent-income';

export function TwinIncomeLedger({ agentRef, agentAccountId }: { agentRef: string | null; agentAccountId: string }) {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const token = useAuthStore((state) => state.token);
  const query = useQuery({
    queryKey: ['four-zone', 'agent-income', agentRef ?? ''],
    queryFn: () => readAgentIncome(agentRef),
    enabled: Boolean(token && agentRef),
    retry: 0,
  });
  const read = query.data;
  if (!read || read.kind === 'closed' || read.kind === 'unavailable') return null;
  if (read.kind === 'error') {
    return (
      <View style={styles.card} testID="twin-income-ledger-error">
        <Text style={styles.muted}>{t({ en: 'The income ledger could not be read right now.', zh: '收入账本暂时读不到。' })}</Text>
        <TouchableOpacity onPress={() => void query.refetch()} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>{t({ en: 'Read again', zh: '重新读取' })}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const { summary } = read;
  const groups = groupIncomeEntries(summary);
  const webUrl = getTwinIncomeWebUrl(agentAccountId);
  const when = (iso: string) => new Date(iso).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const line = (entry: AgentIncomeEntryViewV0) => (
    <View key={entry.entryRef} style={styles.line} testID={`twin-income-entry-${entry.entryRef}`}>
      <Text style={styles.lineText}>{t(INCOME_SOURCE_WORDS[entry.source])}</Text>
      <Text style={styles.lineAmount}>
        {incomeEntryAmount(entry)}
        {entry.environment === 'test' ? t(INCOME_TEST_MODE_WORDS) : ''}
      </Text>
      <Text style={styles.muted}>{when(entry.at)}</Text>
    </View>
  );
  return (
    <View style={styles.card} testID="twin-income-ledger">
      <Text style={styles.heading}>{t({ en: 'Income ledger', zh: '收入账本' })}</Text>
      {summary.balances.length === 0 ? <Text style={styles.muted}>{t({ en: 'No income yet.', zh: '还没有收入。' })}</Text> : null}
      {summary.balances.map((balance) => (
        <Text key={`${balance.currency}:${balance.environment}`} style={styles.balance} testID={`twin-income-balance-${balance.currency}-${balance.environment}`}>
          {`${t({ en: 'Withdrawable', zh: '可提' })} ${minorToMajor(balance.availableMinor)} ${balance.currency} · ${t({ en: 'Earned', zh: '累计收入' })} ${minorToMajor(balance.earnedMinor)} ${balance.currency}`}
          {balance.environment === 'test' ? t(INCOME_TEST_MODE_WORDS) : ''}
        </Text>
      ))}
      {groups.platform.length > 0 ? (
        <View style={styles.group} testID="twin-income-group-platform">
          <Text style={styles.groupTitle}>{t({ en: 'Rental and referral income', zh: '出租与转介分成' })}</Text>
          {groups.platform.map(line)}
        </View>
      ) : null}
      {groups.shares.length > 0 ? (
        <View style={styles.group} testID="twin-income-group-shares">
          <Text style={styles.groupTitle}>{t({ en: 'Skill and Maker shares (test ledger)', zh: '技能与 Maker 分成（测试账）' })}</Text>
          {groups.shares.map(line)}
        </View>
      ) : null}
      {webUrl ? (
        <TouchableOpacity onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} accessibilityRole="link" style={styles.link} testID="twin-income-withdraw-web">
          <Text style={styles.linkText}>{t(INCOME_WITHDRAW_ON_WEB_WORDS)}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
    heading: { color: c.textPrimary, fontSize: 16, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    balance: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    group: { gap: 4, marginTop: 6 },
    groupTitle: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    line: { gap: 1, paddingVertical: 2 },
    lineText: { color: c.textPrimary, fontSize: 13 },
    lineAmount: { color: c.textSecondary, fontSize: 13 },
    link: { minHeight: 36, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '700' },
  });
