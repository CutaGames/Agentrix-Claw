/**
 * MyWalletScreen — 我的 → 钱包与预算 (T-22, R13; inventory 3.1 #2).
 *
 * Before R13 this row opened WalletConnectScreen, the sign-in page's 连接钱包: a signature there calls
 * `walletSignatureLogin`, which replaces the signed-in account with the wallet's (another account when the wallet is bound
 * elsewhere). WalletConnectScreen now lives only in the sign-in flow; this screen never signs anything and never changes
 * who is signed in. It shows the active Agent's wallet (`AgentWalletCard`, behind EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED)
 * and its spending budget (`SpendBudgetCard`, behind EXPO_PUBLIC_SPEND_BUDGET_CARD); with both build switches off it
 * only says where they are managed.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AgentWalletCard } from '../../components/AgentWalletCard';
import { SpendBudgetCard } from '../../components/SpendBudgetCard';
import { AGENT_VAULT_SETUP_ENABLED } from '../../services/agentVault';
import { SPEND_BUDGET_CARD_ENABLED } from '../../services/spendBudget';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

export const MY_WALLET_COPY = {
  noAgent: { zh: '先选一个 Agent，再看它的钱包和花费预算。', en: 'Pick an Agent first to see its wallet and spending budget.' },
  notOnPhone: { zh: '钱包和花费预算现在在网页上管理。', en: 'The wallet and spending budget are managed on the web for now.' },
} as const;

export function MyWalletScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const anyCard = AGENT_VAULT_SETUP_ENABLED || SPEND_BUDGET_CARD_ENABLED;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="my-wallet-screen">
      {!anyCard ? (
        <View style={styles.block}>
          <Text style={styles.note}>{t(MY_WALLET_COPY.notOnPhone)}</Text>
        </View>
      ) : !agentAccountId ? (
        <View style={styles.block}>
          <Text style={styles.note}>{t(MY_WALLET_COPY.noAgent)}</Text>
        </View>
      ) : (
        <>
          {AGENT_VAULT_SETUP_ENABLED ? <AgentWalletCard agentAccountId={agentAccountId} /> : null}
          {SPEND_BUDGET_CARD_ENABLED ? <SpendBudgetCard agentAccountId={agentAccountId} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 18, paddingBottom: 48 + GLOBAL_PTT_SCROLL_INSET, gap: 14 },
    block: { backgroundColor: c.bgCard, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: c.border, gap: 8 },
    note: { color: c.textSecondary, fontSize: 13, lineHeight: 20 },
  });
