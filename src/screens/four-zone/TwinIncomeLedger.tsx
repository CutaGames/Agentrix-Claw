/**
 * TwinIncomeLedger — the income ledger above the order list in 收入与回执 (A6, IOS-6). Balances per currency and mode, then the
 * latest lines in two groups: 出租与转介分成 and 技能与 Maker 分成（测试账）. Read-only; withdrawing is on the web, or (R13 B1
 * T-19) in TwinWithdrawPanel when the server's summary says `withdrawalFlow: 'v1'`. Shows nothing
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
  INCOME_FILTERS_V1,
  INCOME_LATEST_WORDS_V1,
  filterIncomeEntriesV1,
  groupIncomeEntries,
  hasIncomeOrigins,
  incomeBalanceRows,
  incomeEntryAmount,
  incomeOriginWords,
  incomeOwedWords,
  minorToMajor,
  readAgentIncome,
} from '../../services/agentIncome';
import { getTwinIncomeWebUrl } from '../../services/webHandoff';
import { TwinWithdrawPanel } from './TwinWithdrawPanel';
import type { AgentIncomeEntryViewV0, AgentIncomeGroupV1, AgentIncomeSummaryV0 } from '../../../shared/types/agent-income';

/**
 * R13 B1 T-26: the latest lines by kind (订单、转介分成、设备出租, other shares, withdrawals) with filter chips; tapping a line
 * says where it came from. Only when the server sent the origins (its balances v1 switch); otherwise the two old groups.
 */
function IncomeEntriesV1({ summary, styles, when }: { summary: AgentIncomeSummaryV0; styles: ReturnType<typeof makeStyles>; when: (iso: string) => string }) {
  const { t } = useI18n();
  const [filter, setFilter] = React.useState<'all' | AgentIncomeGroupV1>('all');
  const [open, setOpen] = React.useState<string | null>(null);
  const { shown, counts } = filterIncomeEntriesV1(summary, filter);
  const chips = INCOME_FILTERS_V1.filter((chip) => chip.key === 'all' || chip.key === 'order' || chip.key === 'referral' || chip.key === 'device' || counts[chip.key] > 0);
  return (
    <View style={styles.group} testID="twin-income-entries-v1">
      <View style={styles.chips}>
        {chips.map((chip) => (
          <TouchableOpacity
            key={chip.key}
            onPress={() => setFilter(chip.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === chip.key }}
            style={[styles.chip, filter === chip.key ? styles.chipOn : null]}
            testID={`twin-income-filter-${chip.key}`}
          >
            <Text style={filter === chip.key ? styles.chipTextOn : styles.chipText}>{chip.key === 'all' ? t(chip.label) : `${t(chip.label)} ${counts[chip.key]}`}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.muted} testID="twin-income-latest-note">{t(INCOME_LATEST_WORDS_V1)}</Text>
      {shown.length === 0 ? <Text style={styles.muted} testID="twin-income-filter-empty">{t({ en: 'Nothing of this kind yet.', zh: '这一类还没有记录。' })}</Text> : null}
      {shown.map((entry) => {
        const expanded = open === entry.entryRef;
        return (
          <TouchableOpacity
            key={entry.entryRef}
            onPress={() => setOpen(expanded ? null : entry.entryRef)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            style={styles.line}
            testID={`twin-income-entry-${entry.entryRef}`}
          >
            <Text style={styles.lineText}>{t(INCOME_SOURCE_WORDS[entry.source])}</Text>
            <Text style={styles.lineAmount}>
              {incomeEntryAmount(entry)}
              {entry.environment === 'test' ? t(INCOME_TEST_MODE_WORDS) : ''}
            </Text>
            <Text style={styles.muted}>{when(entry.at)}</Text>
            {expanded && entry.origin ? (
              <Text style={styles.origin} testID={`twin-income-origin-${entry.entryRef}`}>
                {t(incomeOriginWords(entry.origin))}
              </Text>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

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
      {summary.balances.map((balance) =>
        balance.owedMinor !== undefined ? (
          <View key={`${balance.currency}:${balance.environment}`} style={styles.balanceBox} testID={`twin-income-balance-${balance.currency}-${balance.environment}`}>
            {balance.environment === 'test' ? <Text style={styles.muted}>{`${balance.currency}${t(INCOME_TEST_MODE_WORDS)}`}</Text> : null}
            {incomeBalanceRows(balance).map((row) => (
              <View key={row.key} style={styles.balanceRow} testID={`twin-income-${row.key}-${balance.currency}`}>
                <Text style={styles.balanceLabel}>{t(row.label)}</Text>
                <Text style={row.key === 'available' ? styles.balanceStrong : styles.balance}>{`${minorToMajor(row.minor)} ${balance.currency}`}</Text>
              </View>
            ))}
            {balance.owedMinor !== '0' ? (
              <Text style={styles.muted} testID={`twin-income-owed-${balance.currency}`}>
                {t(incomeOwedWords(`${minorToMajor(balance.owedMinor)} ${balance.currency}`))}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text key={`${balance.currency}:${balance.environment}`} style={styles.balance} testID={`twin-income-balance-${balance.currency}-${balance.environment}`}>
            {`${t({ en: 'Withdrawable', zh: '可提' })} ${minorToMajor(balance.availableMinor)} ${balance.currency} · ${t({ en: 'Earned', zh: '累计收入' })} ${minorToMajor(balance.earnedMinor)} ${balance.currency}`}
            {balance.environment === 'test' ? t(INCOME_TEST_MODE_WORDS) : ''}
          </Text>
        ),
      )}
      {hasIncomeOrigins(summary) ? <IncomeEntriesV1 summary={summary} styles={styles} when={when} /> : null}
      {!hasIncomeOrigins(summary) && groups.platform.length > 0 ? (
        <View style={styles.group} testID="twin-income-group-platform">
          <Text style={styles.groupTitle}>{t({ en: 'Rental and referral income', zh: '出租与转介分成' })}</Text>
          {groups.platform.map(line)}
        </View>
      ) : null}
      {!hasIncomeOrigins(summary) && groups.shares.length > 0 ? (
        <View style={styles.group} testID="twin-income-group-shares">
          <Text style={styles.groupTitle}>{t({ en: 'Skill and Maker shares (test ledger)', zh: '技能与 Maker 分成（测试账）' })}</Text>
          {groups.shares.map(line)}
        </View>
      ) : null}
      {summary.withdrawalFlow === 'v1' && agentRef ? (
        <TwinWithdrawPanel agentRef={agentRef} balances={summary.balances} incomeKey={['four-zone', 'agent-income', agentRef]} />
      ) : webUrl ? (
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
    balanceBox: { backgroundColor: c.bgSecondary, borderRadius: 12, padding: 10, gap: 2 },
    balanceRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    balanceLabel: { color: c.textSecondary, fontSize: 13, lineHeight: 20 },
    balanceStrong: { color: c.textPrimary, fontSize: 15, lineHeight: 20, fontWeight: '800' },
    group: { gap: 4, marginTop: 6 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, justifyContent: 'center' },
    chipOn: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.textPrimary, fontSize: 13 },
    chipTextOn: { color: c.onAccent, fontSize: 13, fontWeight: '700' },
    origin: { color: c.textPrimary, fontSize: 13, lineHeight: 19, backgroundColor: c.bgSecondary, borderRadius: 8, padding: 8, marginTop: 4 },
    groupTitle: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    line: { gap: 1, paddingVertical: 2 },
    lineText: { color: c.textPrimary, fontSize: 13 },
    lineAmount: { color: c.textSecondary, fontSize: 13 },
    link: { minHeight: 36, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '700' },
  });
