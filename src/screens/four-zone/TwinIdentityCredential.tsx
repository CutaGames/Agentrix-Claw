/**
 * TwinIdentityCredential — 身份凭证 on the passport screen (L5 backend 9 option B, mobile; identityCredential.ts).
 * Issued date, whether the signature checks out, the DID, public ID and passport number. T-21 (R13): the owner can also
 * issue it here (once per DID; asking again answers the same one), show it to someone through the share sheet (the
 * credential and the issuer's published addresses, to verify offline), and revoke the DID (one way: confirm, then a recent
 * sign-in through StepUpSheet). The list shown afterwards is the server's read-back. Rendered only behind EXPO_PUBLIC_SOUL_CORE_IDENTITY_VC_ENABLED=1; a 404 from the
 * server switch (or for an Agent that is not yours) shows nothing.
 */
import React from 'react';
import { Alert, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StepUpSheet } from '../../components/StepUpSheet';
import { getApiConfig } from '../../services/api';
import {
  IDENTITY_CREDENTIAL_ACTION_COPY,
  IDENTITY_CREDENTIAL_ACTION_FAILURE_COPY,
  identityCredentialShareText,
  issueIdentityCredentialV1,
  revokeIdentityDidV1,
  IDENTITY_CREDENTIAL_SIGNATURE_COPY,
  createMobileIdentityCredentialClient,
  identityCredentialView,
  type MobileIdentityCredentialClientV0,
} from '../../services/identityCredential';
import { mobileV6HttpTransport } from '../../services/mobileV6Runtime';
import { AGENT_VAULT_SETUP_ENABLED } from '../../services/agentVault';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

function httpDeps() {
  return {
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  };
}
function mobileIdentityCredentialClient(): MobileIdentityCredentialClientV0 {
  return createMobileIdentityCredentialClient(httpDeps());
}
const REVOKE_STEP_UP_REASON = { title: IDENTITY_CREDENTIAL_ACTION_COPY.stepUpTitle, why: IDENTITY_CREDENTIAL_ACTION_COPY.stepUpWhy };
type Copy = { zh: string; en: string };

export function TwinIdentityCredential({ agentAccountId }: { agentAccountId: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const query = useQuery({
    queryKey: ['four-zone', 'identity-credential', agentAccountId],
    queryFn: () => mobileIdentityCredentialClient().read(agentAccountId),
    enabled: Boolean(agentAccountId),
    retry: 0,
    staleTime: 30_000,
  });
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ copy: Copy; ok: boolean } | null>(null);
  const [stepUpVisible, setStepUpVisible] = React.useState(false);
  const stepUpAnswer = React.useRef<((confirmed: boolean) => void) | null>(null);
  const confirmStepUp = () =>
    new Promise<boolean>((resolve) => {
      stepUpAnswer.current = resolve;
      setStepUpVisible(true);
    });
  const closeStepUp = (confirmed: boolean) => {
    setStepUpVisible(false);
    stepUpAnswer.current?.(confirmed);
    stepUpAnswer.current = null;
  };
  const reread = () => void queryClient.invalidateQueries({ queryKey: ['four-zone', 'identity-credential', agentAccountId] });
  const issueOrPresent = async (present: boolean) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const outcome = await issueIdentityCredentialV1(httpDeps(), agentAccountId);
    setBusy(false);
    if (outcome.ok === false) {
      setMessage({ copy: IDENTITY_CREDENTIAL_ACTION_FAILURE_COPY[outcome.failure], ok: false });
      reread();
      return;
    }
    if (!present) {
      reread();
      return;
    }
    void Share.share({ message: identityCredentialShareText(outcome.presentation) }).catch(() => undefined);
  };
  const revoke = async () => {
    setBusy(true);
    setMessage(null);
    const outcome = await revokeIdentityDidV1(httpDeps(), agentAccountId, confirmStepUp);
    setBusy(false);
    setMessage(outcome.ok === true ? { copy: IDENTITY_CREDENTIAL_ACTION_COPY.revoked, ok: true } : { copy: IDENTITY_CREDENTIAL_ACTION_FAILURE_COPY[outcome.failure], ok: false });
    reread();
  };
  const confirmRevoke = () =>
    Alert.alert(t(IDENTITY_CREDENTIAL_ACTION_COPY.revokeTitle), t(IDENTITY_CREDENTIAL_ACTION_COPY.revokeBody), [
      { text: t(IDENTITY_CREDENTIAL_ACTION_COPY.cancel), style: 'cancel' },
      { text: t(IDENTITY_CREDENTIAL_ACTION_COPY.revokeConfirm), style: 'destructive', onPress: () => void revoke() },
    ]);
  const unreadable = query.isError || query.data?.kind === 'unreadable';
  // fix7 F-7: with the wallet card on the passport (right above this one), a missing wallet points at it, not at the web.
  const view = identityCredentialView(unreadable ? { kind: 'unreadable' } : query.data ?? 'loading', AGENT_VAULT_SETUP_ENABLED);
  if (!view) return null;
  const state = query.data?.kind === 'ready' ? query.data.state : null;
  const live = state !== null && state.did !== null && !state.revoked;
  const canIssue = live && !state!.credential;
  const canPresent = live && !!state!.credential && state!.verified;
  return (
    <>
      <Text style={styles.section}>{t({ en: 'Identity credential', zh: '身份凭证' })}</Text>
      <View style={styles.block} testID="twin-identity-credential">
        <Text style={styles.headline}>
          {t(view.headline)}
          {view.signature ? (
            <Text style={view.signature === 'checks_out' ? styles.ok : styles.danger} testID={`twin-identity-credential-${view.signature}`}>
              {` · ${t(IDENTITY_CREDENTIAL_SIGNATURE_COPY[view.signature])}`}
            </Text>
          ) : null}
        </Text>
        {view.did ? (
          <Text style={styles.did} selectable>
            {view.did}
          </Text>
        ) : null}
        {view.notes.map((note) => (
          <Text key={note.en} style={styles.note}>
            {t(note)}
          </Text>
        ))}
        {unreadable ? (
          <TouchableOpacity onPress={() => void query.refetch()} accessibilityRole="button" style={styles.linkButton}>
            <Text style={styles.linkText}>{t({ en: 'Read again', zh: '重新读取' })}</Text>
          </TouchableOpacity>
        ) : null}
        {live ? (
          <View style={styles.actions}>
            {canIssue ? (
              <TouchableOpacity onPress={() => void issueOrPresent(false)} disabled={busy} accessibilityRole="button" style={styles.linkButton} testID="twin-identity-credential-issue">
                <Text style={styles.linkText}>{t(busy ? IDENTITY_CREDENTIAL_ACTION_COPY.issuing : IDENTITY_CREDENTIAL_ACTION_COPY.issue)}</Text>
              </TouchableOpacity>
            ) : null}
            {canPresent ? (
              <TouchableOpacity onPress={() => void issueOrPresent(true)} disabled={busy} accessibilityRole="button" style={styles.linkButton} testID="twin-identity-credential-present">
                <Text style={styles.linkText}>{t(IDENTITY_CREDENTIAL_ACTION_COPY.present)}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={confirmRevoke} disabled={busy} accessibilityRole="button" style={styles.linkButton} testID="twin-identity-credential-revoke">
              <Text style={styles.dangerLink}>{t(IDENTITY_CREDENTIAL_ACTION_COPY.revoke)}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {message ? (
          <Text style={message.ok ? styles.ok : styles.danger} accessibilityLiveRegion="polite">
            {t(message.copy)}
          </Text>
        ) : null}
      </View>
      <StepUpSheet visible={stepUpVisible} onConfirmed={() => closeStepUp(true)} onCancel={() => closeStepUp(false)} reason={REVOKE_STEP_UP_REASON} />
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 4 },
    block: { backgroundColor: c.bgCard, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: c.border, gap: 8 },
    headline: { color: c.textPrimary, fontSize: 14, fontWeight: '800' },
    ok: { color: c.success, fontSize: 13, fontWeight: '800' },
    danger: { color: c.danger, fontSize: 13, fontWeight: '800' },
    did: { color: c.textSecondary, fontSize: 12, lineHeight: 18 },
    note: { color: c.textSecondary, fontSize: 13, lineHeight: 20 },
    linkButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '800' },
    dangerLink: { color: c.danger, fontSize: 13, fontWeight: '800' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  });
