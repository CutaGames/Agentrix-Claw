/**
 * AgentPassCard — the Passes the owner has given out, on the passport screen (L8 1b A5, agentPass.ts).
 * Rendered only behind EXPO_PUBLIC_AGENT_PASS=1; renders nothing while the server switch is off.
 * Lists each Pass in plain words, shows what it allows, and revokes (at once, no extra confirmation step on the server).
 */
import React, { useRef, useState } from 'react';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { agentPassPreviewV1, type AgentPassV1 } from '../../shared/types/agent-pass';
import { AGENT_PASS_FAILURE_COPY, AgentPassError, createMobileAgentPassClient, type MobileAgentPassClientV1 } from '../services/agentPass';
import { getApiConfig } from '../services/api';
import { mobileV6HttpTransport } from '../services/mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';
import {
  AGENT_PASS_ISSUE_AUDIENCES,
  AGENT_PASS_ISSUE_AUDIENCE_WORDS,
  AGENT_PASS_ISSUE_ENABLED,
  AGENT_PASS_ISSUE_EXPIRIES,
  AGENT_PASS_ISSUE_EXPIRY_WORDS,
  AGENT_PASS_ISSUE_FIELD_WORDS,
  AGENT_PASS_ISSUE_STEP_UP_REASON,
  AGENT_PASS_ISSUE_WORDS as IW,
  agentPassIssueRequest,
  createAgentPassIssueClient,
  runAgentPassIssue,
  type AgentPassIssueExpiry,
  type AgentPassIssuePreview,
} from '../services/agentPassIssue';
import { AGENT_PASSES_QUERY_KEY, readPassesAndSharesAgain } from '../services/passportShares';
import type { AgentPassportShareRequestV1, PassportAudience } from '../../shared/types/agent-passport';
import { StepUpSheet } from './StepUpSheet';

type IssueState =
  | { kind: 'closed' }
  | { kind: 'choosing'; problem?: keyof typeof IW }
  | { kind: 'previewing' }
  | { kind: 'previewed'; preview: AgentPassIssuePreview; request: AgentPassportShareRequestV1 }
  | { kind: 'creating'; preview: AgentPassIssuePreview; request: AgentPassportShareRequestV1 }
  | { kind: 'made'; url: string };

function mobileAgentPassClient(): MobileAgentPassClientV1 {
  return createMobileAgentPassClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}

export function AgentPassCard({ agentAccountId }: { agentAccountId?: string } = {}) {
  const { language } = useI18n();
  const lang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const key = AGENT_PASSES_QUERY_KEY;
  // fix7 F-1: read again every time the passport page opens (the app-wide 5-minute staleTime kept an old list).
  const query = useQuery({ queryKey: key, queryFn: () => mobileAgentPassClient().list(), retry: 0, refetchOnMount: 'always' });
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  // C-121 F1 item 4: a new Pass (a share link) for the signed-in owner's own Agent, only in AGENT_PASS_ISSUE builds.
  const canIssue = AGENT_PASS_ISSUE_ENABLED && !!agentAccountId;
  const [issue, setIssue] = useState<IssueState>({ kind: 'closed' });
  const [audience, setAudience] = useState<PassportAudience>('public');
  const [expiresIn, setExpiresIn] = useState<AgentPassIssueExpiry>('7d');
  const [stepUpVisible, setStepUpVisible] = useState(false);
  const stepUpAnswer = useRef<((confirmed: boolean) => void) | null>(null);

  const failure = query.error instanceof AgentPassError ? query.error.failure : query.error ? 'unavailable' : null;
  if (failure === 'closed') return null;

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
  const previewIssue = async () => {
    if (!canIssue) return;
    setIssue({ kind: 'previewing' });
    // The request previewed is the one sent on confirm (the choices are locked while previewing and creating).
    const request = agentPassIssueRequest(audience, expiresIn);
    try {
      setIssue({ kind: 'previewed', preview: await createAgentPassIssueClient(agentAccountId!).preview(request), request });
    } catch {
      setIssue({ kind: 'choosing', problem: 'previewFailed' });
    }
  };
  const createIssue = async (preview: AgentPassIssuePreview, request: AgentPassportShareRequestV1) => {
    if (!canIssue) return;
    setIssue({ kind: 'creating', preview, request });
    const outcome = await runAgentPassIssue({
      client: createAgentPassIssueClient(agentAccountId!),
      request,
      previewDigest: preview.previewDigest,
      confirmStepUp,
    });
    if (outcome.kind === 'made') setIssue({ kind: 'made', url: outcome.url });
    else setIssue({ kind: 'choosing', problem: outcome.failure });
    await readPassesAndSharesAgain(queryClient);
  };
  const choicesLocked = issue.kind === 'previewing' || issue.kind === 'creating';
  const pill = (on: boolean, label: string, onPress: () => void, testID: string) => (
    <TouchableOpacity key={testID} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on, disabled: choicesLocked }} disabled={choicesLocked} onPress={onPress} testID={testID}>
      <Text style={[styles.pill, on ? styles.pillOn : null]}>{label}</Text>
    </TouchableOpacity>
  );

  const revoke = async (pass: AgentPassV1) => {
    try {
      await mobileAgentPassClient().revoke(pass.id);
      setNotice(lang === 'zh' ? '已撤销，马上生效。' : 'Revoked. It takes effect now.');
    } catch (error) {
      setNotice(AGENT_PASS_FAILURE_COPY[error instanceof AgentPassError ? error.failure : 'unavailable'][lang]);
    }
    setConfirming(null);
    // fix7 F-1: the link this Pass belongs to is closed too; the share list below shows the server's read-back of it.
    await readPassesAndSharesAgain(queryClient);
  };

  return (
    <View style={styles.card} testID="agent-pass-card">
      <Text style={styles.title}>{lang === 'zh' ? '你发出去的通行证' : 'Passes you have given out'}</Text>
      <Text style={styles.muted}>
        {lang === 'zh'
          ? '每张通行证写明：谁、能读什么、为了什么、多久、几次。撤销马上生效。'
          : 'Each Pass says who, what they can read, for what, for how long and how often. Revoking takes effect at once.'}
      </Text>
      {canIssue && issue.kind === 'closed' ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setIssue({ kind: 'choosing' })} testID="agent-pass-issue-start">
          <Text style={styles.link}>{IW.start[lang]}</Text>
        </TouchableOpacity>
      ) : null}
      {canIssue && issue.kind !== 'closed' ? (
        <View style={styles.issue} testID="agent-pass-issue">
          {issue.kind === 'made' ? (
            <>
              <Text style={styles.text} accessibilityLiveRegion="polite">{IW.made[lang]}</Text>
              <View style={styles.actions}>
                <TouchableOpacity accessibilityRole="button" onPress={() => void Share.share({ message: issue.url }).catch(() => undefined)} testID="agent-pass-issue-share">
                  <Text style={styles.danger}>{IW.shareLink[lang]}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" onPress={() => setIssue({ kind: 'closed' })} testID="agent-pass-issue-done">
                  <Text style={styles.link}>{IW.done[lang]}</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.muted}>{IW.intro[lang]}</Text>
              <Text style={styles.text}>{IW.forWhom[lang]}</Text>
              <View style={styles.actions}>
                {AGENT_PASS_ISSUE_AUDIENCES.map((a) =>
                  pill(audience === a, AGENT_PASS_ISSUE_AUDIENCE_WORDS[a][lang], () => { setAudience(a); setIssue({ kind: 'choosing' }); }, `agent-pass-issue-audience-${a}`),
                )}
              </View>
              <Text style={styles.text}>{IW.howLong[lang]}</Text>
              <View style={styles.actions}>
                {AGENT_PASS_ISSUE_EXPIRIES.map((e) =>
                  pill(expiresIn === e, AGENT_PASS_ISSUE_EXPIRY_WORDS[e][lang], () => { setExpiresIn(e); setIssue({ kind: 'choosing' }); }, `agent-pass-issue-expiry-${e}`),
                )}
              </View>
              {issue.kind === 'previewed' || issue.kind === 'creating' ? (
                <>
                  <Text style={styles.text} testID="agent-pass-issue-will-see">
                    {`${IW.willSee[lang]}${issue.preview.fields.map((f) => AGENT_PASS_ISSUE_FIELD_WORDS[f][lang]).join(lang === 'zh' ? '、' : ', ')}`}
                  </Text>
                  <Text style={styles.muted}>{IW.revokeNote[lang]}</Text>
                  <View style={styles.actions}>
                    <TouchableOpacity accessibilityRole="button" disabled={issue.kind === 'creating'} onPress={() => void createIssue(issue.preview, issue.request)} testID="agent-pass-issue-confirm">
                      <Text style={styles.danger}>{issue.kind === 'creating' ? IW.working[lang] : IW.confirm[lang]}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" onPress={() => setIssue({ kind: 'closed' })}>
                      <Text style={styles.link}>{IW.cancel[lang]}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <View style={styles.actions}>
                  <TouchableOpacity accessibilityRole="button" disabled={issue.kind === 'previewing'} onPress={() => void previewIssue()} testID="agent-pass-issue-preview">
                    <Text style={styles.danger}>{issue.kind === 'previewing' ? IW.working[lang] : IW.preview[lang]}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" onPress={() => setIssue({ kind: 'closed' })}>
                    <Text style={styles.link}>{IW.cancel[lang]}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {issue.kind === 'choosing' && issue.problem ? (
                <Text style={styles.muted} accessibilityLiveRegion="polite" testID="agent-pass-issue-problem">{IW[issue.problem][lang]}</Text>
              ) : null}
            </>
          )}
        </View>
      ) : null}
      {failure ? <Text style={styles.muted}>{AGENT_PASS_FAILURE_COPY[failure][lang]}</Text> : null}
      {query.data && query.data.length === 0 ? <Text style={styles.muted}>{lang === 'zh' ? '还没有通行证。' : 'No Passes yet.'}</Text> : null}
      {query.data
        ? query.data.map((pass) => {
            const preview = agentPassPreviewV1(pass);
            return (
              <View key={pass.id} style={styles.item}>
                <Text style={styles.text}>
                  <Text style={styles.strong}>{preview.who[lang]}</Text>
                  {` · ${preview.statusCopy[lang]} · ${preview.uses[lang]}`}
                </Text>
                <View style={styles.actions}>
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open === pass.id }} onPress={() => setOpen(open === pass.id ? null : pass.id)}>
                    <Text style={styles.link}>{open === pass.id ? (lang === 'zh' ? '收起' : 'Hide') : lang === 'zh' ? '看它能做什么' : 'See what it allows'}</Text>
                  </TouchableOpacity>
                  {preview.revocable && confirming !== pass.id ? (
                    <TouchableOpacity accessibilityRole="button" onPress={() => setConfirming(pass.id)}>
                      <Text style={styles.link}>{lang === 'zh' ? '撤销' : 'Revoke'}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                {confirming === pass.id ? (
                  <View style={styles.actions}>
                    <Text style={styles.muted}>{lang === 'zh' ? '撤销后对方马上读不到了。' : 'They lose access at once.'}</Text>
                    <TouchableOpacity accessibilityRole="button" onPress={() => void revoke(pass)}>
                      <Text style={styles.danger}>{lang === 'zh' ? '确认撤销' : 'Revoke'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" onPress={() => setConfirming(null)}>
                      <Text style={styles.link}>{lang === 'zh' ? '取消' : 'Cancel'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {open === pass.id ? (
                  <View style={styles.detail}>
                    <Text style={styles.muted}>{lang === 'zh' ? '它可以：' : 'It allows:'}</Text>
                    {preview.can.map((line) => (
                      <Text key={line.en} style={styles.muted}>{`• ${line[lang]}`}</Text>
                    ))}
                    <Text style={styles.muted}>{`${preview.duration[lang]}${preview.expiresAt ? ` · ${new Date(preview.expiresAt).toLocaleString()}` : ''}`}</Text>
                  </View>
                ) : null}
              </View>
            );
          })
        : null}
      {notice ? <Text style={styles.muted}>{notice}</Text> : null}
      {canIssue ? (
        <StepUpSheet visible={stepUpVisible} onConfirmed={() => closeStepUp(true)} onCancel={() => closeStepUp(false)} reason={AGENT_PASS_ISSUE_STEP_UP_REASON} />
      ) : null}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: p.card, borderRadius: 16, padding: 16, marginTop: 12, gap: 8 },
    title: { color: p.text, fontSize: 16, fontWeight: '700' },
    item: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, paddingTop: 8, gap: 4 },
    text: { color: p.text, fontSize: 13 },
    strong: { fontWeight: '700' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
    detail: { gap: 2 },
    link: { color: p.accent, fontSize: 13 },
    danger: { color: p.accent, fontSize: 13, fontWeight: '700' },
    muted: { color: p.textMuted, fontSize: 13 },
    issue: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, paddingTop: 8, gap: 6 },
    pill: { color: p.text, fontSize: 13, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: p.border, overflow: 'hidden' },
    pillOn: { borderColor: p.accent, color: p.accent, fontWeight: '700' },
  });
