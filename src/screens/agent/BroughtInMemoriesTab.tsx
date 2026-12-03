/**
 * 记忆中心 →「带进来的」 (T-20 收尾, release-1203 C 线第 1 项; services/broughtInMemories.ts): what the owner brought in,
 * where and when each came from, removing one (it undoes the bring that wrote it, and the confirm says how many go with it),
 * and whether the platform's models may use it (the `imported` opt-in, `/ai-providers/context-routing`), changed right here.
 * Only shown when EXPO_PUBLIC_MEMORY_BROUGHT_IN=1 (MemoryManagementScreen). Queries are keyed by the signed-in user, so a
 * second account on the same phone never sees the first one's list.
 */
import React from 'react';
import { Alert, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BusySpinner } from '../../components/common/BusySpinner';
import { busyA11yState } from '../../services/a11yReadout';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import {
  BROUGHT_IN_COPY,
  BROUGHT_IN_KIND_COPY,
  BROUGHT_IN_REMOVE_FAILURE_COPY,
  BroughtInError,
  type BroughtInBatch,
  type BroughtInItem,
} from '../../services/broughtInMemories';
import { mobileBroughtInClient } from '../../services/memoryBringInSession';
import { BRING_IN_POOL_COPY, readContextRouting, setImportedForPlatformModels } from '../../services/contextRouting';
import type { ContextRoutingSettingsV1 } from '../../../shared/types/context-data-class';
import { useSignedInUserId } from '../four-zone/referralQueries';

function shortDate(iso: string | null, language: string): string {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return language === 'zh'
    ? `${date.getMonth() + 1}月${date.getDate()}日`
    : date.toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

export function BroughtInMemoriesTab() {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const userId = useSignedInUserId();
  const queryClient = useQueryClient();
  const listKey = ['brought-in-memories', userId] as const;
  const list = useQuery({
    queryKey: listKey,
    queryFn: () => mobileBroughtInClient().list(),
    enabled: !!userId,
    retry: 0,
  });
  const routing = useQuery({
    queryKey: ['context-routing', userId],
    queryFn: () => readContextRouting(),
    enabled: !!userId,
    retry: 0,
  });
  const remove = useMutation({
    mutationFn: (input: { agentAccountId: string; batch: BroughtInBatch }) => mobileBroughtInClient().remove(input.agentAccountId, input.batch),
    onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
  });
  const setRouting = useMutation({
    mutationFn: (input: { current: ContextRoutingSettingsV1; allowed: boolean }) => setImportedForPlatformModels(input.current, input.allowed),
    onSuccess: (next) => queryClient.setQueryData(['context-routing', userId], next),
  });

  const confirmRemove = (agentAccountId: string, item: BroughtInItem) => {
    if (!item.batch) return;
    const batch = item.batch;
    Alert.alert(t(BROUGHT_IN_COPY.confirmTitle), t(BROUGHT_IN_COPY.confirmBody(batch)), [
      { text: t(BROUGHT_IN_COPY.cancel), style: 'cancel' },
      { text: t(BROUGHT_IN_COPY.remove), style: 'destructive', onPress: () => remove.mutate({ agentAccountId, batch }) },
    ]);
  };

  // Opening private brought-in content to the platform's models asks once (the same words as the bring-in offer);
  // closing it does not.
  const toggleRouting = (current: ContextRoutingSettingsV1, allowed: boolean) => {
    if (!allowed) {
      setRouting.mutate({ current, allowed });
      return;
    }
    Alert.alert(t(BRING_IN_POOL_COPY.heading), t(BRING_IN_POOL_COPY.body), [
      { text: t(BROUGHT_IN_COPY.cancel), style: 'cancel' },
      { text: t(BROUGHT_IN_COPY.routingAllow), onPress: () => setRouting.mutate({ current, allowed }) },
    ]);
  };

  const refresh = () => {
    remove.reset();
    void list.refetch();
    void routing.refetch();
  };

  const data = list.data;
  const open = routing.data?.status === 'open' ? routing.data : null;
  const routingFailed = setRouting.isError || (setRouting.isSuccess && setRouting.data.status !== 'open');

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={refresh} />}
      testID="memory-brought-in-tab"
    >
      {open ? (
        <View style={styles.card} testID="memory-brought-in-routing">
          <Text style={styles.heading}>{t(BROUGHT_IN_COPY.routingHeading)}</Text>
          <Text style={styles.muted} testID={open.importedAllowed ? 'memory-brought-in-routing-on' : 'memory-brought-in-routing-off'}>
            {t(open.importedAllowed ? BROUGHT_IN_COPY.routingOn : BROUGHT_IN_COPY.routingOff)}
          </Text>
          <TouchableOpacity
            style={[styles.button, setRouting.isPending ? styles.disabled : null]}
            onPress={() => toggleRouting(open.settings, !open.importedAllowed)}
            disabled={setRouting.isPending}
            accessibilityRole="button"
            accessibilityLabel={t(setRouting.isPending ? BROUGHT_IN_COPY.working : open.importedAllowed ? BROUGHT_IN_COPY.routingStop : BROUGHT_IN_COPY.routingAllow)}
            accessibilityState={busyA11yState({ disabled: setRouting.isPending, busy: setRouting.isPending }, language === 'zh', Platform.OS)}
            testID="memory-brought-in-routing-toggle"
          >
            {setRouting.isPending ? (
              <BusySpinner />
            ) : (
              <Text style={styles.buttonText}>{t(open.importedAllowed ? BROUGHT_IN_COPY.routingStop : BROUGHT_IN_COPY.routingAllow)}</Text>
            )}
          </TouchableOpacity>
          {routingFailed ? <Text style={styles.error} testID="memory-brought-in-routing-error">{t(BROUGHT_IN_COPY.routingFailed)}</Text> : null}
        </View>
      ) : null}

      {list.isLoading ? (
        <BusySpinner style={styles.loading} />
      ) : list.isError ? (
        <Text style={styles.muted} testID="memory-brought-in-failed">
          {list.error instanceof BroughtInError ? t(BROUGHT_IN_REMOVE_FAILURE_COPY[list.error.failure]) : t(BROUGHT_IN_COPY.failed)}
        </Text>
      ) : !data || data.status === 'closed' ? (
        <Text style={styles.muted} testID="memory-brought-in-closed">{t(BROUGHT_IN_COPY.closed)}</Text>
      ) : data.status === 'no_agent' ? (
        <Text style={styles.muted} testID="memory-brought-in-no-agent">{t(BROUGHT_IN_COPY.noAgent)}</Text>
      ) : data.status === 'unreadable' ? (
        <Text style={styles.muted} testID="memory-brought-in-unreadable">{t(BROUGHT_IN_COPY.unreadable)}</Text>
      ) : data.items.length === 0 ? (
        <Text style={styles.muted} testID="memory-brought-in-empty">{t(BROUGHT_IN_COPY.empty)}</Text>
      ) : (
        <>
          <Text style={styles.muted}>{t(BROUGHT_IN_COPY.banner)}</Text>
          {data.batchesUnreadable ? <Text style={styles.muted} testID="memory-brought-in-batches-unreadable">{t(BROUGHT_IN_COPY.batchesUnreadable)}</Text> : null}
          {remove.isSuccess ? <Text style={styles.muted} testID="memory-brought-in-removed">{t(BROUGHT_IN_COPY.removed(remove.data.removed))}</Text> : null}
          {remove.isError ? (
            <Text style={styles.error} testID="memory-brought-in-remove-error">
              {t(BROUGHT_IN_REMOVE_FAILURE_COPY[remove.error instanceof BroughtInError ? remove.error.failure : 'unavailable'])}
            </Text>
          ) : null}
          {data.items.map((item) => {
            const when = shortDate(item.batch?.broughtAt ?? item.createdAt, language);
            const removing = remove.isPending && remove.variables?.batch.receiptId === item.batch?.receiptId;
            return (
              <View key={item.canonicalId} style={styles.row} testID={`memory-brought-in-item-${item.canonicalId}`}>
                <View style={styles.rowBody}>
                  <Text style={styles.kind}>{t(BROUGHT_IN_KIND_COPY[item.kind])}{item.sourceName ? ` · ${item.sourceName}` : ''}</Text>
                  <Text style={styles.text} numberOfLines={4}>
                    {item.text}
                    {item.truncated ? '…' : ''}
                  </Text>
                  <Text style={styles.meta}>{t(BROUGHT_IN_COPY.from(item.batch, when))}</Text>
                  {data.removable && !data.batchesUnreadable && !item.batch ? <Text style={styles.meta}>{t(BROUGHT_IN_COPY.noBatch)}</Text> : null}
                </View>
                {data.removable && item.batch ? (
                  <TouchableOpacity
                    style={styles.remove}
                    onPress={() => confirmRemove(data.agentAccountId, item)}
                    disabled={remove.isPending}
                    accessibilityRole="button"
                    accessibilityLabel={t(removing ? BROUGHT_IN_COPY.working : BROUGHT_IN_COPY.remove)}
                    accessibilityState={busyA11yState({ disabled: remove.isPending, busy: removing }, language === 'zh', Platform.OS)}
                    testID={`memory-brought-in-remove-${item.canonicalId}`}
                  >
                    {removing ? <BusySpinner /> : <Text style={styles.removeText}>{t(BROUGHT_IN_COPY.remove)}</Text>}
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          {data.truncated ? <Text style={styles.muted}>{t(BROUGHT_IN_COPY.truncated)}</Text> : null}
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 32 },
    loading: { marginTop: 32 },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    heading: { color: c.textPrimary, fontSize: 15, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    error: { color: c.textPrimary, fontSize: 13, lineHeight: 19, fontWeight: '600' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 12, padding: 12 },
    rowBody: { flex: 1, gap: 4 },
    kind: { color: c.textMuted, fontSize: 12, fontWeight: '700' },
    text: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    meta: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    remove: { minHeight: 44, minWidth: 56, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    removeText: { color: c.textPrimary, fontSize: 13, fontWeight: '700' },
  });
