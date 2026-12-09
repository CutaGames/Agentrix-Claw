/**
 * R13 B1 T-19: 收入与回执 → 提现 on the phone, shown by TwinIncomeLedger only when the server's summary says
 * `withdrawalFlow: 'v1'`. Amount (at least the minimum, at most 可提) → confirm → 提现记录 with their state
 * (已提交 → 处理中 → 已完成（测试）) → 撤回 while one has not finished. Test mode: nothing is paid out.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AgentIncomeBalanceV0, AgentWithdrawalViewV0 } from '../../../shared/types/agent-income';
import { minorToMajor } from '../../services/agentIncome';
import {
  cancelWithdrawal,
  majorToMinor,
  newWithdrawalKey,
  readWithdrawals,
  submitWithdrawal,
  withdrawableBalance,
  withdrawalAmountProblem,
  withdrawalRefusedWords,
  withdrawalStateWords,
} from '../../services/agentWithdrawals';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

type Copy = { zh: string; en: string };
type Step = { kind: 'edit' } | { kind: 'confirm'; minor: string; key: string };

export function TwinWithdrawPanel({
  agentRef,
  balances,
  incomeKey,
  webUrl = null,
}: {
  agentRef: string;
  balances: AgentIncomeBalanceV0[];
  incomeKey: readonly unknown[];
  /** O-16: the web income page, offered when the server says withdrawing is not ready yet (what is missing is set up there). */
  webUrl?: string | null;
}) {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const balance = withdrawableBalance(balances);
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'edit' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Copy | null>(null);
  const [notReady, setNotReady] = useState(false);
  const recordsKey = ['four-zone', 'agent-withdrawals', agentRef];
  const records = useQuery({
    queryKey: recordsKey,
    queryFn: async () => {
      const read = await readWithdrawals(agentRef);
      return read.kind === 'ok' ? read.value.items : [];
    },
    retry: 0,
    // While one is on its way, read again so 已提交 → 处理中 → 已完成 shows without leaving the page.
    refetchInterval: (query) => ((query.state.data as AgentWithdrawalViewV0[] | undefined) ?? []).some((item) => item.state === 'pending' || item.state === 'processing') ? 5000 : false,
  });
  const reread = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: incomeKey }), queryClient.invalidateQueries({ queryKey: recordsKey })]);
  };
  const when = (iso: string) => new Date(iso).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const review = () => {
    if (!balance) return;
    const minor = majorToMinor(amount);
    const problem = withdrawalAmountProblem(minor, balance.availableMinor);
    if (problem) {
      setNotice(problem);
      return;
    }
    setNotice(null);
    setStep({ kind: 'confirm', minor: minor as string, key: newWithdrawalKey() });
  };

  const confirm = async () => {
    if (!balance || step.kind !== 'confirm' || busy) return;
    setBusy(true);
    setNotice(null);
    setNotReady(false);
    try {
      const result = await submitWithdrawal(agentRef, { amountMinor: step.minor, currency: balance.currency, idempotencyKey: step.key });
      if (result.kind === 'ok') {
        setNotice({ zh: '已提交提现。', en: 'Withdrawal submitted.' });
        setAmount('');
        setStep({ kind: 'edit' });
      } else if (result.kind === 'retry' || result.kind === 'unreadable') {
        // The same key on the next tap: a retry, never a second withdrawal.
        setNotice({ zh: '没有提交成功，可以再点一次确认。', en: 'It did not go through; confirm again to retry.' });
      } else {
        // Refused: said as the server said it; nothing is sent again on its own.
        setNotice(withdrawalRefusedWords(result.code));
        setNotReady(result.code === 'not_ready');
        setStep({ kind: 'edit' });
      }
    } finally {
      setBusy(false);
      await reread();
    }
  };

  const cancel = async (record: AgentWithdrawalViewV0) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await cancelWithdrawal(agentRef, record.withdrawalRef);
      setNotice(result.kind === 'ok' ? { zh: '已撤回，钱已退回可提。', en: 'Cancelled; the money is back.' } : result.kind === 'refused' ? withdrawalRefusedWords(result.code) : { zh: '没能撤回，请重试。', en: 'Could not cancel it. Try again.' });
    } finally {
      setBusy(false);
      await reread();
    }
  };

  const items = records.data ?? [];
  return (
    <View style={styles.box} testID="twin-withdraw-panel">
      <Text style={styles.heading}>{t({ en: 'Withdraw', zh: '提现' })}</Text>
      {!balance ? (
        <Text style={styles.muted} testID="twin-withdraw-none">{t({ en: 'Nothing to withdraw right now.', zh: '现在没有可提的钱。' })}</Text>
      ) : step.kind === 'edit' ? (
        <>
          <Text style={styles.muted}>{t({ en: `Amount (${balance.currency}, up to ${minorToMajor(balance.availableMinor)})`, zh: `提现金额（${balance.currency}，可提 ${minorToMajor(balance.availableMinor)}）` })}</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              accessibilityLabel={t({ en: 'Amount to withdraw', zh: '提现金额' })}
              testID="twin-withdraw-amount"
            />
            <TouchableOpacity style={styles.secondary} onPress={() => setAmount(minorToMajor(balance.availableMinor))} accessibilityRole="button" testID="twin-withdraw-all">
              <Text style={styles.secondaryText}>{t({ en: 'All', zh: '全部' })}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.primary} onPress={review} accessibilityRole="button" testID="twin-withdraw-next">
            <Text style={styles.primaryText}>{t({ en: 'Withdraw', zh: '提现' })}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <View style={styles.confirm} testID="twin-withdraw-confirm">
          <Text style={styles.body}>{t({ en: `Withdraw ${minorToMajor(step.minor)} ${balance.currency}?`, zh: `提现 ${minorToMajor(step.minor)} ${balance.currency}？` })}</Text>
          {balance.environment === 'test' ? (
            <Text style={styles.muted}>{t({ en: 'Test mode: it goes through submitted, processing and completed, but nothing is paid out.', zh: '测试模式：会走完提交、处理中、已完成，但不会真的打款。' })}</Text>
          ) : null}
          <TouchableOpacity style={styles.primary} disabled={busy} onPress={() => void confirm()} accessibilityRole="button" testID="twin-withdraw-confirm-button">
            <Text style={styles.primaryText}>{busy ? t({ en: 'Submitting…', zh: '正在提交…' }) : t({ en: 'Confirm', zh: '确认提现' })}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} disabled={busy} onPress={() => setStep({ kind: 'edit' })} accessibilityRole="button" testID="twin-withdraw-back">
            <Text style={styles.secondaryText}>{t({ en: 'Change it', zh: '返回修改' })}</Text>
          </TouchableOpacity>
        </View>
      )}
      {busy ? <ActivityIndicator /> : null}
      {notice ? <Text style={styles.notice} accessibilityLiveRegion="polite" testID="twin-withdraw-notice">{t(notice)}</Text> : null}
      {notReady && webUrl ? (
        <TouchableOpacity style={styles.secondary} onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} accessibilityRole="link" testID="twin-withdraw-not-ready-web">
          <Text style={styles.secondaryText}>{t({ en: 'See what is missing on the web', zh: '到网页上看还缺什么' })}</Text>
        </TouchableOpacity>
      ) : null}
      {items.length > 0 ? (
        <View style={styles.records} testID="twin-withdraw-records">
          <Text style={styles.label}>{t({ en: 'Withdrawals', zh: '提现记录' })}</Text>
          {items.map((record) => (
            <View key={record.withdrawalRef} style={styles.record} testID={`twin-withdraw-record-${record.withdrawalRef}`}>
              <Text style={styles.body}>{`${minorToMajor(record.amountMinor)} ${record.currency} · ${t(withdrawalStateWords(record))}`}</Text>
              <Text style={styles.muted}>{when(record.createdAt)}</Text>
              {record.cancellable ? (
                <TouchableOpacity style={styles.secondary} disabled={busy} onPress={() => void cancel(record)} accessibilityRole="button" testID={`twin-withdraw-cancel-${record.withdrawalRef}`}>
                  <Text style={styles.secondaryText}>{t({ en: 'Cancel', zh: '撤回' })}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    box: { gap: 6, marginTop: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 },
    heading: { color: c.textPrimary, fontSize: 15, fontWeight: '800' },
    label: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    body: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    muted: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    notice: { color: c.textPrimary, fontSize: 13, lineHeight: 19, backgroundColor: c.bgSecondary, borderRadius: 10, padding: 8 },
    row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    input: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10, color: c.textPrimary },
    primary: { minHeight: 44, borderRadius: 12, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
    secondary: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    secondaryText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    confirm: { gap: 6 },
    records: { gap: 6, marginTop: 6 },
    record: { gap: 2, paddingVertical: 4 },
  });
