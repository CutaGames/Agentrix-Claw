/**
 * AgentRequestsCard — 别人的 Agent 发来的请求 on the passport screen (L6-1, agentCollaboration.ts).
 * Rendered only behind EXPO_PUBLIC_AGENT_COLLABORATION=1; renders nothing while the server switch is off.
 * Counterpart text is outside content: plain text only, and the owner's only action is giving the counterpart a tier.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View, type ViewProps } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  agentCollaborationIdentityLabelV1,
  agentCollaborationPresetPreviewV1,
  type AgentCollaborationAudienceV1,
  type AgentCollaborationRequestViewV0,
} from '../../shared/types/agent-collaboration';
import {
  AGENT_COLLABORATION_FAILURE_COPY,
  AGENT_COLLABORATION_KIND_COPY,
  AGENT_COLLABORATION_TIER_CHOICES,
  AGENT_COLLABORATION_PASS_PRESETS_ENABLED,
  AgentCollaborationError,
  agentCollaborationVerificationCopy,
  agentTierDoneWords,
  counterpartTier,
  createMobileAgentCollaborationClient,
  type MobileAgentCollaborationClientV0,
} from '../services/agentCollaboration';
import { getApiConfig } from '../services/api';
import { mobileV6HttpTransport } from '../services/mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';
import { AgentTierChoice } from './AgentTierChoice';

function mobileAgentCollaborationClient(): MobileAgentCollaborationClientV0 {
  return createMobileAgentCollaborationClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}

/** The requests and the tiers given. The start forms read it too, to offer 「去分档」 only once someone has asked (TwinNoOneToPick). */
export const AGENT_REQUESTS_QUERY_KEY = ['four-zone', 'agent-collaboration'] as const;

export async function readAgentRequests() {
  const client = mobileAgentCollaborationClient();
  const [requests, relationships] = await Promise.all([client.requests(), client.relationships()]);
  return { requests, relationships };
}

export function AgentRequestsCard(props: { onLayout?: ViewProps['onLayout'] }) {
  const { language } = useI18n();
  const lang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0 });
  const [notice, setNotice] = useState('');

  const failure = query.error instanceof AgentCollaborationError ? query.error.failure : query.error ? 'unavailable' : null;
  if (failure === 'closed') return null;

  const setTier = async (request: AgentCollaborationRequestViewV0, choice: AgentCollaborationAudienceV1) => {
    try {
      await mobileAgentCollaborationClient().setTier(request.identity, choice === 'stranger' ? null : choice);
      setNotice(agentTierDoneWords(request.counterpartName, choice)[lang]);
      await queryClient.invalidateQueries({ queryKey: AGENT_REQUESTS_QUERY_KEY });
    } catch (error) {
      setNotice(AGENT_COLLABORATION_FAILURE_COPY[error instanceof AgentCollaborationError ? error.failure : 'unavailable'][lang]);
    }
  };

  const data = query.data;
  return (
    <View style={styles.card} onLayout={props.onLayout} testID="agent-requests-card">
      <Text style={styles.title}>{lang === 'zh' ? '别人的 Agent 发来的请求' : "Requests from other people's Agents"}</Text>
      <Text style={styles.muted}>
        {lang === 'zh'
          ? '只有标「已核实」的身份证明过（护照签名或域名 DNS）；内容仍来自外人，请自己判断。陌生人只能提问，给对方分档后才能约时间、发定金意向或文件。'
          : 'Only identities marked verified were proven (passport signature or domain DNS); the text still comes from outside. Strangers may only ask; give a tier to allow bookings, deposits or files.'}
      </Text>
      {failure ? <Text style={styles.muted}>{AGENT_COLLABORATION_FAILURE_COPY[failure][lang]}</Text> : null}
      {data && data.requests.length === 0 ? <Text style={styles.muted}>{lang === 'zh' ? '还没有请求。' : 'No requests yet.'}</Text> : null}
      {data
        ? data.requests.map((request) => {
            const current = counterpartTier(data.relationships, request.identity);
            return (
              <View key={request.receiptId} style={styles.request}>
                <Text style={styles.text}>
                  <Text style={styles.strong}>{request.counterpartName}</Text>
                  {/* fix7 F-9: an e-mail claim comes as a stand-in and is not shown; a passport or domain is. */}
                  {`${agentCollaborationIdentityLabelV1(request.identity) ? ` · ${agentCollaborationIdentityLabelV1(request.identity)}` : ''} · ${agentCollaborationVerificationCopy(request)[lang]} · ${AGENT_COLLABORATION_KIND_COPY[request.kind][lang]}`}
                  {request.proposedStartAt ? ` · ${new Date(request.proposedStartAt).toLocaleString()}` : ''}
                  {request.amountMinor !== null && request.currency ? ` · ${(request.amountMinor / 100).toFixed(2)} ${request.currency}` : ''}
                </Text>
                <Text style={styles.message} selectable>
                  {request.message}
                </Text>
                {request.fileUrl ? <Text style={styles.muted}>{request.fileUrl}</Text> : null}
                <AgentTierChoice
                  choices={AGENT_COLLABORATION_TIER_CHOICES}
                  current={current}
                  lang={lang}
                  onConfirm={(choice) => void setTier(request, choice)}
                  testID={`agent-requests-tier-${request.receiptId}`}
                />
                {AGENT_COLLABORATION_PASS_PRESETS_ENABLED && current !== 'stranger' ? (
                  <Text style={styles.muted}>{agentCollaborationPresetPreviewV1(current)[lang]}</Text>
                ) : null}
              </View>
            );
          })
        : null}
      {notice ? <Text style={styles.muted}>{notice}</Text> : null}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: p.card, borderRadius: 16, padding: 16, marginTop: 12, gap: 8 },
    title: { color: p.text, fontSize: 16, fontWeight: '700' },
    request: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, paddingTop: 8, gap: 4 },
    text: { color: p.text, fontSize: 13 },
    strong: { fontWeight: '700' },
    message: { color: p.text, fontSize: 13, lineHeight: 19 },
    muted: { color: p.textMuted, fontSize: 13 },
  });
