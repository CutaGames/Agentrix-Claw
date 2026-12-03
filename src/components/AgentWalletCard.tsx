/**
 * AgentWalletCard — 钱包 on the passport screen (T-22, R13; agentVault.ts). Rendered only behind
 * EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED=1; a 404 (server switch off, or not your Agent) shows nothing.
 * - No wallet: 「建钱包」 (the web's 建立金库). A new wallet's recovery code is shown once, to be saved through the share
 *   sheet. Review M2: it is held in memory by agentVault.ts (`setupVaultHoldingRecovery`) the moment it arrives, so leaving
 *   the page or the card unmounting early does not lose it; a card mounted again shows it again. 「我已经存好了」 works only
 *   after the share sheet says it was shared, and leaving the page while it shows asks first. Never stored or logged.
 * - A wallet: kind, short address, balance and chain, then a pointer to the spending budget card below it.
 * - The Agent's own wallet (own-wallet switch on): only a pointer to the economic identity card.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiConfig } from '../services/api';
import { mobileV6HttpTransport } from '../services/mobileV6Runtime';
import {
  AGENT_VAULT_FAILURE_COPY,
  AGENT_WALLET_COPY,
  AgentVaultError,
  clearPendingVaultRecovery,
  createMobileAgentVaultClient,
  keepVaultDeviceShard,
  pendingVaultRecovery,
  setupVaultHoldingRecovery,
  vaultRecoveryText,
  type MobileAgentVaultClientV1,
  type PendingVaultRecoveryV1,
} from '../services/agentVault';
import { useAuthStore } from '../stores/authStore';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';

type Copy = { zh: string; en: string };

function mobileAgentVaultClient(): MobileAgentVaultClientV1 {
  return createMobileAgentVaultClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}

const shardStore = {
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};

export function AgentWalletCard({ agentAccountId }: { agentAccountId: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const key = ['four-zone', 'agent-wallet', agentAccountId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => mobileAgentVaultClient().read(agentAccountId),
    enabled: Boolean(agentAccountId),
    retry: 0,
    staleTime: 30_000,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ copy: Copy; ok: boolean } | null>(null);
  // Review M2: a code that arrived while no card was showing (or before this one unmounted) is shown again here.
  const [fresh, setFresh] = useState<PendingVaultRecoveryV1 | null>(() => pendingVaultRecovery(agentAccountId));
  const [shared, setShared] = useState(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const navigation = useNavigation<any>();
  usePreventRemove(fresh !== null, ({ data }) => {
    Alert.alert(t(AGENT_WALLET_COPY.leaveTitle), t(AGENT_WALLET_COPY.leaveBody), [
      { text: t(AGENT_WALLET_COPY.leaveStay), style: 'cancel' },
      { text: t(AGENT_WALLET_COPY.leaveAnyway), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const read = query.data;
  if (read?.kind === 'hidden') return null;

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      // The code is held before anything else happens; an unmounted card only skips the screen updates below.
      const result = await setupVaultHoldingRecovery(mobileAgentVaultClient(), agentAccountId, (shard) =>
        userId ? keepVaultDeviceShard(shardStore, userId, shard) : Promise.resolve(false),
      );
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['four-zone', 'identity-credential', agentAccountId] });
      if (!alive.current) return;
      if (result.outcome === 'created') {
        setShared(false);
        setFresh(pendingVaultRecovery(agentAccountId));
      } else {
        setMessage({ copy: AGENT_WALLET_COPY.linked, ok: true });
      }
    } catch (error) {
      if (!alive.current) return;
      setMessage({ copy: AGENT_VAULT_FAILURE_COPY[error instanceof AgentVaultError ? error.failure : 'unavailable'], ok: false });
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const saveCode = () => {
    if (!fresh) return;
    Share.share({ message: vaultRecoveryText(fresh.walletAddress, fresh.recoveryCode) })
      .then((outcome) => {
        if (!alive.current) return;
        const done = outcome.action === Share.sharedAction;
        setShared(done);
        setMessage(done ? null : { copy: AGENT_WALLET_COPY.shareDismissed, ok: false });
      })
      .catch(() => {
        if (alive.current) setMessage({ copy: AGENT_WALLET_COPY.shareDismissed, ok: false });
      });
  };

  const codeSaved = () => {
    if (!shared) return;
    clearPendingVaultRecovery(agentAccountId);
    setFresh(null);
    setShared(false);
  };

  const view = read?.kind === 'ready' ? read.view : null;

  return (
    <>
      <Text style={styles.section}>{t(AGENT_WALLET_COPY.title)}</Text>
      <View style={styles.block} testID="agent-wallet-card">
        {fresh ? (
          <View style={styles.fresh} testID="agent-wallet-recovery">
            <Text style={styles.headline}>{t(AGENT_WALLET_COPY.savedTitle)}</Text>
            <Text style={styles.note}>{t(AGENT_WALLET_COPY.savedBody)}</Text>
            <Text style={styles.code} selectable>
              {fresh.recoveryCode}
            </Text>
            {fresh.shardKept === false ? <Text style={styles.danger}>{t(AGENT_WALLET_COPY.shardNotKept)}</Text> : null}
            <View style={styles.row}>
              <TouchableOpacity onPress={saveCode} accessibilityRole="button" style={styles.primary} testID="agent-wallet-save-code">
                <Text style={styles.primaryText}>{t(AGENT_WALLET_COPY.saveCode)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={codeSaved}
                disabled={!shared}
                accessibilityRole="button"
                accessibilityState={{ disabled: !shared }}
                style={[styles.secondary, !shared ? styles.disabled : null]}
                testID="agent-wallet-code-saved"
              >
                <Text style={styles.secondaryText}>{t(AGENT_WALLET_COPY.savedDone)}</Text>
              </TouchableOpacity>
            </View>
            {!shared ? <Text style={styles.note}>{t(AGENT_WALLET_COPY.shareFirst)}</Text> : null}
          </View>
        ) : null}
        {!read ? (
          <Text style={styles.note}>…</Text>
        ) : read.kind === 'unreadable' || query.isError ? (
          <>
            <Text style={styles.note}>{t(AGENT_WALLET_COPY.unreadable)}</Text>
            <TouchableOpacity onPress={() => void query.refetch()} accessibilityRole="button" style={styles.linkButton}>
              <Text style={styles.linkText}>{t(AGENT_WALLET_COPY.retry)}</Text>
            </TouchableOpacity>
          </>
        ) : view && view.kind === 'none' ? (
          <>
            <Text style={styles.note}>{t(AGENT_WALLET_COPY.none)}</Text>
            <TouchableOpacity
              onPress={() => void create()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              style={[styles.primary, busy ? styles.disabled : null]}
              testID="agent-wallet-create"
            >
              <Text style={styles.primaryText}>{busy ? t(AGENT_WALLET_COPY.creating) : t(AGENT_WALLET_COPY.create)}</Text>
            </TouchableOpacity>
          </>
        ) : view && view.kind === 'own_account' ? (
          <>
            <Text style={styles.headline}>{t(AGENT_WALLET_COPY.ownAccount)}</Text>
            <Text style={styles.note}>{t(AGENT_WALLET_COPY.ownAccountMore)}</Text>
          </>
        ) : view ? (
          <>
            <Text style={styles.headline} testID={`agent-wallet-kind-${view.kind}`}>
              {t(view.kind === 'external' ? AGENT_WALLET_COPY.external : AGENT_WALLET_COPY.custody)}
            </Text>
            <View style={styles.valueRow}>
              <Text style={styles.label}>{t(AGENT_WALLET_COPY.address)}</Text>
              <Text style={styles.value}>{view.shortAddress}</Text>
            </View>
            <View style={styles.valueRow}>
              <Text style={styles.label}>{t(AGENT_WALLET_COPY.balance)}</Text>
              <Text style={styles.value} testID="agent-wallet-balance">{view.balance ?? t(AGENT_WALLET_COPY.noBalance)}</Text>
            </View>
            {view.chain ? (
              <View style={styles.valueRow}>
                <Text style={styles.label}>{t(AGENT_WALLET_COPY.chain)}</Text>
                <Text style={styles.value}>{view.chain}</Text>
              </View>
            ) : null}
            <Text style={styles.note}>{t(AGENT_WALLET_COPY.limitsBelow)}</Text>
          </>
        ) : null}
        {message ? (
          <Text style={message.ok ? styles.ok : styles.danger} accessibilityLiveRegion="polite">
            {t(message.copy)}
          </Text>
        ) : null}
      </View>
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 4 },
    block: { backgroundColor: c.bgCard, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: c.border, gap: 8 },
    fresh: { gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.border },
    headline: { color: c.textPrimary, fontSize: 14, fontWeight: '800' },
    note: { color: c.textSecondary, fontSize: 13, lineHeight: 20 },
    code: { color: c.textPrimary, fontSize: 12, lineHeight: 18, fontFamily: 'monospace' },
    label: { color: c.textPrimary, fontSize: 13, fontWeight: '700' },
    valueRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    value: { color: c.textPrimary, fontSize: 14, fontWeight: '800' },
    row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    primary: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    secondary: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    ok: { color: c.success, fontSize: 13, fontWeight: '800' },
    danger: { color: c.danger, fontSize: 13, fontWeight: '800' },
    linkButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '800' },
  });
