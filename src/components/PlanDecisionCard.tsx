/**
 * 「批准」「拒绝」 under the plan in 伙伴 (T-30, release-1203 gaps #4; services/planDecision.ts). Reads the server's plan
 * for this chat session; shows the two buttons only while it is `awaiting_approval`. Approving asks once, then
 * `onApproved` lets the chat send 「approve」 (as the desktop's plan card does). Rendered only when
 * EXPO_PUBLIC_MOBILE_PLAN_DECISION=1 (AgentChatScreen).
 */
import React from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BusySpinner } from './common/BusySpinner';
import { busyA11yState } from '../services/a11yReadout';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useI18n } from '../stores/i18nStore';
import { PLAN_DECISION_COPY, decidePlan, planConfirmBody, readPlanDecision, type PlanDecisionOutcome } from '../services/planDecision';

export function PlanDecisionCard({ sessionId, userId, onApproved }: { sessionId: string; userId: string | null; onApproved: () => void }) {
  const { t, language } = useI18n();
  const zh = language === 'zh';
  const plan = useQuery({
    queryKey: ['plan-decision', userId, sessionId],
    queryFn: () => readPlanDecision(sessionId),
    enabled: !!userId && !!sessionId,
    retry: 0,
    staleTime: 0,
  });
  const decide = useMutation({
    mutationFn: (decision: 'approve' | 'reject') => decidePlan(sessionId, decision),
    onSuccess: (outcome: PlanDecisionOutcome) => {
      if (outcome === 'approved') onApproved();
      void plan.refetch();
    },
  });
  if (decide.isSuccess) {
    return <Text style={styles.note} testID="plan-decision-result">{t(PLAN_DECISION_COPY[decide.data])}</Text>;
  }
  if (plan.data?.status !== 'awaiting') return null;
  const goal = plan.data.goal;
  const approve = () =>
    Alert.alert(t(PLAN_DECISION_COPY.confirmTitle), planConfirmBody(t, goal), [
      { text: t(PLAN_DECISION_COPY.cancel), style: 'cancel' },
      { text: t(PLAN_DECISION_COPY.approve), onPress: () => decide.mutate('approve') },
    ]);
  return (
    <View style={styles.card} testID="plan-decision-card">
      <Text style={styles.heading}>{t(PLAN_DECISION_COPY.heading)}</Text>
      <Text style={styles.note}>{t(PLAN_DECISION_COPY.body)}</Text>
      <View style={styles.row}>
        <TouchableOpacity style={[styles.primary, decide.isPending ? styles.disabled : null]} onPress={approve} disabled={decide.isPending} accessibilityRole="button" accessibilityLabel={t(decide.isPending && decide.variables === 'approve' ? PLAN_DECISION_COPY.working : PLAN_DECISION_COPY.approve)} accessibilityState={busyA11yState({ disabled: decide.isPending, busy: decide.isPending && decide.variables === 'approve' }, zh, Platform.OS)} testID="plan-decision-approve">
          {decide.isPending && decide.variables === 'approve' ? <BusySpinner color="#fff" /> : <Text style={styles.primaryText}>{t(PLAN_DECISION_COPY.approve)}</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, decide.isPending ? styles.disabled : null]} onPress={() => decide.mutate('reject')} disabled={decide.isPending} accessibilityRole="button" accessibilityLabel={t(decide.isPending && decide.variables === 'reject' ? PLAN_DECISION_COPY.working : PLAN_DECISION_COPY.reject)} accessibilityState={busyA11yState({ disabled: decide.isPending, busy: decide.isPending && decide.variables === 'reject' }, zh, Platform.OS)} testID="plan-decision-reject">
          {decide.isPending && decide.variables === 'reject' ? <BusySpinner /> : <Text style={styles.buttonText}>{t(PLAN_DECISION_COPY.reject)}</Text>}
        </TouchableOpacity>
      </View>
      {decide.isError ? <Text style={styles.note} testID="plan-decision-error">{t(PLAN_DECISION_COPY.failed)}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 6, padding: 12, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: '#94a3b855' },
  heading: { fontSize: 14, fontWeight: '700', color: '#64748b' },
  note: { fontSize: 12, lineHeight: 17, color: '#94a3b8', paddingHorizontal: 12, paddingBottom: 6 },
  row: { flexDirection: 'row', gap: 8 },
  primary: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  button: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: '#94a3b8', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#64748b', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
