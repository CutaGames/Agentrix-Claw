import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Image,
  FlatList, Platform, ActivityIndicator, Alert,
} from 'react-native';
import { useRoute, useNavigation, useFocusEffect, RouteProp } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { colors } from '../../theme/colors';
import { useAuthStore } from '../../stores/authStore';
import { useOpenSignIn } from '../../components/SignInRequired';
import { useSettingsStore, SUPPORTED_MODELS, type ModelOption, type LocalAiStatus } from '../../stores/settingsStore';
import { modelDisplayLabel } from '../../utils/modelDisplayLabel';
import { PLATFORM_DEFAULT_MODEL_LABEL, chatBarModelId, modelsWhileServerUnreachable } from '../../services/serverModelList';
import { agentGreeting, agentTitleName } from '../../utils/agentDisplayName';
import { streamProxyChatSSE, streamDirectClaude } from '../../services/realtime.service';
import { findOwnCloudInstance, getInstanceStatus, hasOwnAgentAccount, sendAgentMessage } from '../../services/openclaw.service';
import { DeviceBridgingService } from '../../services/deviceBridging.service';
import { buildCompanionChatContext } from '../../services/companionContext';
import { API_BASE } from '../../config/env';
import { useTokenQuota } from '../../hooks/useTokenQuota';
import { useVoiceSession } from '../../hooks/useVoiceSession';
import { ChatKeyboardShell } from '../../components/ChatKeyboardShell';
import type { AgentStackParamList } from '../../navigation/types';
import { runSelectionHaptic, type Message } from './chat/chatShared';
import { MessageBubble } from './chat/MessageBubble';
import { MessageCards } from './chat/MessageCards';
import { ChatMessageList } from './chat/ChatMessageList';
import { ChatVoiceStatus } from './chat/ChatVoiceStatus';
import { ChatVoiceTalkButton } from './chat/ChatVoiceTalkButton';
import { ChatSettingsSheet, VoiceDiagnosticsModal } from './chat/ChatSettingsSheet';
import { applyCardStreamEvent } from './chat/messageCardEvents';
import { buildOutgoingMessageContent, serializeMessageForModel, transcribeAudioAttachments } from './chat/chatAttachments';
import { AttachToolbar, ChatCameraModal, ImagePreviewModal, PendingAttachmentRow } from './chat/ChatAttachmentViews';
import { useChatAttachmentActions } from './chat/useChatAttachmentActions';
import { estimateTokens, getLocalModelLabel, isLocalOnlyModelId, trimHistoryToTokenBudget } from './chat/chatModels';
import { useChatModelList } from './chat/useChatModelList';
import { ChatModelPicker } from './chat/ChatModelPicker';
import { mmkv } from '../../stores/mmkvStorage';
import { useI18n } from '../../stores/i18nStore';
import DesktopDiscoveryBanner from '../../components/DesktopDiscoveryBanner';
import { VoiceOnboardingTooltip } from '../../components/VoiceOnboardingTooltip';
import { ChatSessionTabs, loadSessions, saveSessions, MAX_SESSIONS, type ChatSession } from '../../components/ChatSessionTabs';
import { apiFetch, syncLocalConversation, type UploadedChatAttachment } from '../../services/api';
import { isNetworkFailure, withRequestDeadline } from '../../services/connectivity';
import { mapRawInstance } from '../../services/auth';
import { refreshResolvedModel } from '../../services/instanceResolvedModel';
import { fetchLatestDesktopClipboard, type MobileDesktopClipboardSnapshot } from '../../services/desktopSync';
import { useCameraPermissions } from 'expo-camera';
import { addVoiceDiagnostic } from '../../services/voiceDiagnostics';
import { MobileLocalInferenceService, StreamThinkingFilter } from '../../services/mobileLocalInference.service';
import { planLocalVoiceCapabilitySplit } from '../../services/localVoiceCapabilityPlanner.service';
import {
  buildLocalUserContent,
  resolveLocalTurnExecution,
} from '../../services/mobileLocalMultimodalRouting.service';
import {
  resolveExecutionTier,
  classifyTurnForAuto,
  parseExplicitTierHint,
} from '../../utils/turnRouter';
import { buildSystemPrompt, sanitizeAgentContext } from '../../utils/agentPersona';
import { trackLocalInferenceOutcome } from '../../services/localInferenceTelemetry';
import type { StreamEvent } from '../../../shared/stream-parser';
import {
  publishConversation,
  consumePendingPrefill,
  getConversationSnapshot,
  type ConversationMessageSnapshot,
} from '../../services/conversationStore';
// world-growth-mobile-experience · task 8.2 (R6.1/6.2/6.3/6.6) —— 对话式创作结果卡片。
// create_shop/create_place 的 tool_result（流式）或 toolCalls（非流式）经**跨端单一来源**
// `extractConversationalCreate` 解析为 4-state ConversationalCreateResult，挂到助手气泡内联
// 渲染 ConversationalCreateCard；两条 chat 路径 envelope 一致，故渲染完全一致（AGENTS.md 硬规则 2）。
// O-33: the cards (create result, spend approval, automation proposal, risk labels, machine compare, plan decision)
// render in chat/MessageCards.tsx; the stream events that add them are read in chat/messageCardEvents.ts.
import { readChatRiskLabels, withTurnRiskLabels, type ChatRiskLabels as ChatRiskLabelsData } from '../../services/chatRiskLabels';
import { readMachineCompareMeta, withMachineCompareCard } from '../../services/machineMarket';
import type { MachineCompareCardV1 } from '../../../shared/types/machine-market';
import { GLOBAL_PTT_ENABLED } from '../../services/pushToTalk';
import { chatFailureText } from '../../../shared/types/chat-failure-text';

type RouteT = RouteProp<AgentStackParamList, 'AgentChat'>;

const MOBILE_AUTO_CONTINUE_LIMIT = 3;
const MOBILE_STREAM_CHUNK_FLUSH_MS = 50;
/** 36 px header icons + 4 px on each side = 44 px touch targets (T7 r1). */
const CHAT_BAR_HIT_SLOP = { top: 4, bottom: 4, left: 4, right: 4 } as const;
const MOBILE_CONTINUE_PROMPT = 'Continue from exactly where you stopped. Do not repeat completed content. Preserve the same language, structure, and formatting. If you were in the middle of a tool-driven task, resume the unfinished steps first and only summarize after the task is complete.';

function dedupeUrls(urls: string[]) {
  return [...new Set(urls)];
}

// 2026-05-10 A5 minimal extraction: these 4 helpers moved to
// `chatMessage.utils.ts` for unit-test coverage & main-file size reduction.
// Re-exported locally so the rest of this 4000+ line file doesn't change.
// (O-33: the message bubble that used the rest now lives in chat/MessageBubble.tsx.)
import {
  getCopyableMessageText as _getCopyableMessageText,
  buildDisplayMessageText as _buildDisplayMessageText,
  stripInlineMarkdown as _stripInlineMarkdown,
  readablePlanText,
  chatModelUnavailable,
  latestPlanMessageIdOf,
} from './chatMessage.utils';
import { MOBILE_PLAN_DECISION_ENABLED } from '../../services/planDecision';
import { themedStyles } from '../../theme/useTheme';
import { chatExecutionModeVisible } from '../../services/chatChrome';
const getCopyableMessageText = _getCopyableMessageText;
const buildDisplayMessageText = _buildDisplayMessageText;
const renderContent = _stripInlineMarkdown;

export function AgentChatScreen() {
  const route = useRoute<RouteT>();
  const navigation = useNavigation<any>();
  const { t, language } = useI18n();
  const activeInstance = useAuthStore((s) => s.activeInstance);
  const updateInstance = useAuthStore((s) => s.updateInstance);
  const token = useAuthStore((s) => s.token) || '';
  const instanceId = route.params?.instanceId || activeInstance?.id || '';
  const instanceName = route.params?.instanceName || activeInstance?.name || 'Agent';
  const voiceModeRequested = !!route.params?.voiceMode;
  const duplexModeRequested = !!route.params?.duplexMode;
  const selectedModelId = useSettingsStore((s) => s.selectedModelId);
  const setSelectedModel = useSettingsStore((s) => s.setSelectedModel);
  const localAiStatus = useSettingsStore((s) => s.localAiStatus);
  const localAiModelId = useSettingsStore((s) => s.localAiModelId);
  const setLocalAiStatus = useSettingsStore((s) => s.setLocalAiStatus);
  const setLocalAiEnabled = useSettingsStore((s) => s.setLocalAiEnabled);
  const preferOnDeviceVoice = useSettingsStore((s) => s.preferOnDeviceVoice);
  const setPreferOnDeviceVoice = useSettingsStore((s) => s.setPreferOnDeviceVoice);
  const speechRate = useSettingsStore((s) => s.speechRate);
  const setSpeechRate = useSettingsStore((s) => s.setSpeechRate);
  const executionMode = useSettingsStore((s) => s.executionMode);
  const uiComplexity = useSettingsStore((s) => s.uiComplexity);
  const setExecutionMode = useSettingsStore((s) => s.setExecutionMode);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionFailed, setProvisionFailed] = useState(false);
  // A guest (「先逛逛」) has no account to make an Agent for; the welcome page offers sign-in instead (Q-5).
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const signedInUserId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const openSignIn = useOpenSignIn();
  const [remoteClipboard, setRemoteClipboard] = useState<MobileDesktopClipboardSnapshot | null>(null);

  // Dynamic model list from backend (platform default + user's configured providers)
  // Until the server answers: on-device models plus the server's last list kept on this phone (m154 fix 2).
  const [availableModels, setAvailableModels] = useState<ModelOption[]>(() => modelsWhileServerUnreachable(SUPPORTED_MODELS).models);
  // Set when the server's list could not be read: says the list is the kept copy, or that cloud models need the server.
  const [modelListLine, setModelListLine] = useState<{ zh: string; en: string } | null>(null);
  // The ACTUAL model this agent is running on (resolved by backend)
  const [resolvedModelLabel, setResolvedModelLabel] = useState<string | null>(null);
  // Per-agent preferred model (from agent account)
  const [agentPreferredModel, setAgentPreferredModel] = useState<string | null>(null);
  const [agentVoiceId, setAgentVoiceId] = useState<string | null>(null);
  // Cached agent context for local model system prompt enrichment
  const localAgentContextRef = useRef<string>('');
  const isLocalModelSelected = isLocalOnlyModelId(selectedModelId);
  const localCapabilityModelId = isLocalModelSelected ? selectedModelId : localAiModelId;
  const localVoiceRuntimeCapabilities = MobileLocalInferenceService.getDeclaredCapabilities({ model: localCapabilityModelId });
  const localVoicePlan = planLocalVoiceCapabilitySplit({
    localModelSelected: isLocalModelSelected,
    preferOnDeviceVoice,
    selectedVoiceId: agentVoiceId,
    runtimeCapabilities: localVoiceRuntimeCapabilities,
  });
  const duplexUsesRealtimeChannel = localVoicePlan.useRealtimeVoiceChannel;
  // The user's explicit pick in the model selector wins over a (possibly stale)
  // per-agent preferredModel. We only treat it as "explicitly chosen" when it
  // differs from the bare default (claude-haiku-4-5) so users who never touched
  // the selector still inherit their agent's preferred model as before.
  // Fixes: voice was sending the agent's stale preferredModel (e.g. a
  // copilot gemini-3.1-pro that the user's plan rejects → 400) instead of the
  // BYO model the user actually selected (e.g. Claude Sonnet 4.6).
  const userPickedModelId = selectedModelId
    && selectedModelId !== 'claude-haiku-4-5'
    && !isLocalOnlyModelId(selectedModelId)
    ? selectedModelId
    : null;
  const remoteResolvedModelId = userPickedModelId
    || (!isLocalOnlyModelId(agentPreferredModel) ? agentPreferredModel : null)
    || (!isLocalOnlyModelId(activeInstance?.resolvedModel) ? activeInstance?.resolvedModel : null)
    || (!isLocalOnlyModelId(selectedModelId) ? selectedModelId : null)
    || 'claude-haiku-4-5';
  // The effective model ID to display and send
  const effectiveModelId = isLocalModelSelected
    ? selectedModelId
    : (userPickedModelId || agentPreferredModel || activeInstance?.resolvedModel || selectedModelId);
  // The bar under the title names the server's model for this Agent, not the phone's routing default (m154 fix 2).
  const chatBarModelLabel = modelDisplayLabel(
    resolvedModelLabel || chatBarModelId({
      localModelSelected: isLocalModelSelected,
      selectedModelId,
      userPickedModelId,
      agentPreferredModel,
      instanceResolvedModel: activeInstance?.resolvedModel,
    }),
    [availableModels, SUPPORTED_MODELS],
  ) || t(PLATFORM_DEFAULT_MODEL_LABEL);

  const sessionIdRef = useRef<string>(`session-${Date.now()}`);
  const storageKey = `chat_hist_${instanceId}`;
  const draftStorageKey = `chat_draft_${instanceId}`;
  const streamAbortRef = useRef<AbortController | null>(null);
  const autoContinueCountRef = useRef(0);
  const pendingAutoContinuePromptRef = useRef<string | null>(null);
  const pendingAutoContinueReasonRef = useRef<'max_tokens' | 'tool_use' | null>(null);
  const pendingAutoContinueSessionIdRef = useRef<string | null>(null);
  const autoContinueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Multi-session state
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => {
    const saved = loadSessions(instanceId);
    if (saved.length > 0) {
      sessionIdRef.current = saved[0].id;
      return saved;
    }
    const initial: ChatSession = { id: sessionIdRef.current, label: t({ en: 'New Chat', zh: '新对话' }), createdAt: Date.now() };
    return [initial];
  });
  const [activeSessionId, setActiveSessionId] = useState(sessionIdRef.current);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: agentGreeting(instanceName, t),
      createdAt: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [quotedMessage, setQuotedMessage] = useState<Message | null>(null);
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<UploadedChatAttachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [showAttachToolbar, setShowAttachToolbar] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const cameraRef = useRef<any>(null);
  const isNearBottomRef = useRef(true);
  const listHeightRef = useRef(0);
  const activeAssistantMessageIdRef = useRef<string | null>(null);
  const responseInterruptedRef = useRef(false);
  const streamChunkBufferRef = useRef<Map<string, string[]>>(new Map());
  // 「已隐去 N 条」 that came before this turn's bubble was in the list (handleChatRiskMeta).
  const pendingRiskLabelsRef = useRef<{ turnId: string; labels: ChatRiskLabelsData } | null>(null);
  const pendingMachineCompareRef = useRef<{ turnId: string; card: MachineCompareCardV1 } | null>(null);
  const streamChunkFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSendRef = useRef<(overrideText?: string | any, overrideAttachments?: UploadedChatAttachment[]) => Promise<void>>(async () => {});
  /** The next handleSend carries something the owner said (voice-first builds): its reply is read aloud. Taken by that send. */
  const readReplyAloudOnNextSendRef = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  // Token quota for energy bar
  const { data: quota } = useTokenQuota();
  const used = quota?.usedTokens ?? 0;
  const total = quota?.totalQuota ?? 100000;
  const tokenPct = quota?.energyLevel ?? (total > 0 ? Math.min(100, (used / total) * 100) : 0);
  const tokenBarColor = tokenPct > 80 ? '#ef4444' : tokenPct > 50 ? '#f59e0b' : '#22c55e';

  // Offline detection + message queue
  const [isOffline, setIsOffline] = useState(false);
  const isOfflineRef = useRef(false);
  const offlineQueueRef = useRef<Array<{ text: string; attachments: UploadedChatAttachment[] }>>([]);
  const flushingOfflineQueueRef = useRef(false);
  const lastOfflineDiagnosticRef = useRef<string | null>(null);

  // Check connectivity periodically
  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        if (instanceId) {
          const status = await getInstanceStatus(instanceId);
          const normalizedStatus = String(status?.status || '').toLowerCase();
          const nextState = normalizedStatus === 'offline' || normalizedStatus === 'disconnected' || normalizedStatus === 'error';
          const nextDiagnostic = `instance:${instanceId}:${normalizedStatus}`;
          if (lastOfflineDiagnosticRef.current !== nextDiagnostic) {
            lastOfflineDiagnosticRef.current = nextDiagnostic;
            addVoiceDiagnostic('agent-chat', 'instance-status-check', {
              instanceId,
              status: normalizedStatus,
              isOffline: nextState,
            });
          }
          if (mounted) {
            setIsOffline(nextState);
          }
          return;
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = setTimeout(() => controller?.abort(), 8000);
        try {
          const res = await fetch(`${API_BASE}/health`, {
            method: 'GET',
            signal: controller?.signal,
          });
          const nextDiagnostic = `api-health:${res.status}`;
          if (lastOfflineDiagnosticRef.current !== nextDiagnostic) {
            lastOfflineDiagnosticRef.current = nextDiagnostic;
            addVoiceDiagnostic('agent-chat', 'api-health-check', {
              status: res.status,
              ok: res.ok,
            });
          }
          if (mounted) setIsOffline(!res.ok);
        } finally {
          clearTimeout(timeout);
        }
      } catch (error) {
        addVoiceDiagnostic('agent-chat', 'connectivity-check-failed', {
          instanceId: instanceId || null,
          error,
        });
        if (mounted) setIsOffline(true);
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => { mounted = false; clearInterval(timer); };
  }, [instanceId]);

  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  useEffect(() => {
    // A guest holds a token too, but GET /desktop-sync/state answers 500 for a guest id (D-6, C-14).
    if (!token || !signedIn) {
      setRemoteClipboard(null);
      return;
    }

    let cancelled = false;
    const pollDesktopClipboard = async () => {
      try {
        const latest = await fetchLatestDesktopClipboard();
        if (!cancelled) {
          setRemoteClipboard((previous) => {
            if (!latest) return null;
            if (
              previous &&
              previous.deviceId === latest.deviceId &&
              previous.lastSeenAt === latest.lastSeenAt &&
              previous.text === latest.text
            ) {
              return previous;
            }
            return latest;
          });
        }
      } catch {
        if (!cancelled) {
          setRemoteClipboard(null);
        }
      }
    };

    void pollDesktopClipboard();
    const timer = setInterval(pollDesktopClipboard, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token, signedIn]);

  // Auto-send queued messages when back online
  useEffect(() => {
    if (isOffline || flushingOfflineQueueRef.current || offlineQueueRef.current.length === 0) return;

    let cancelled = false;
    const flushQueuedMessages = async () => {
      flushingOfflineQueueRef.current = true;
      try {
        while (!cancelled && !isOfflineRef.current && offlineQueueRef.current.length > 0) {
          const item = offlineQueueRef.current.shift();
          if (!item) break;
          await handleSendRef.current(item.text, item.attachments);
        }
      } finally {
        flushingOfflineQueueRef.current = false;
      }
    };

    void flushQueuedMessages();
    return () => {
      cancelled = true;
    };
  }, [isOffline]);

  // Fetch dynamic model list from backend and per-agent model (chat/useChatModelList.ts)
  useChatModelList({
    instanceId,
    activeInstance,
    isLocalModelSelected,
    selectedModelId,
    localAiModelId,
    localAiStatus,
    setAvailableModels,
    setModelListLine,
    setResolvedModelLabel,
    setAgentPreferredModel,
    setAgentVoiceId,
    localAgentContextRef,
  });

  // Eagerly preload local model context when a local model is selected.
  // Model loading on Android (CPU-only, 3.1GB) takes ~20-30s. By starting
  // the load as soon as the chat screen mounts, the model is warm by the
  // time the user types their first message.
  useEffect(() => {
    if (!isLocalModelSelected) return;
    void MobileLocalInferenceService.isAvailable(effectiveModelId).catch(() => {});
  }, [isLocalModelSelected, effectiveModelId]);

  // All messages (persisted) and visible slice for lazy rendering
  const allMessagesRef = useRef<Message[]>([]);
  const PAGE_SIZE = 15;
  const [loadingOlder, setLoadingOlder] = useState(false);

  const loadOlderMessages = useCallback(() => {
    const all = allMessagesRef.current;
    if (all.length <= messages.length || loadingOlder) return;
    setLoadingOlder(true);
    const currentLen = messages.length;
    const nextSlice = all.slice(Math.max(0, all.length - currentLen - PAGE_SIZE), all.length - currentLen);
    setMessages((prev) => [...nextSlice, ...prev]);
    setLoadingOlder(false);
  }, [messages.length, loadingOlder]);

  // Load chat history on mount — MMKV is synchronous, then try API
  useEffect(() => {
    if (!instanceId) return;
    const raw = mmkv.getString(storageKey);
    if (raw) {
      try {
        const saved: Message[] = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length > 0) {
          allMessagesRef.current = saved;
          // Show only last PAGE_SIZE messages initially
          setMessages(saved.slice(-PAGE_SIZE));
        }
      } catch {}
    }
    const draft = mmkv.getString(draftStorageKey);
    if (draft) setInput(draft);
    loadHistory();
    return () => {
      // Cancel any in-flight stream on unmount
      streamAbortRef.current?.abort();
    };
  }, [draftStorageKey, instanceId, storageKey]);

  // Persist messages to local storage whenever they change
  useEffect(() => {
    if (messages.length > 1) {
      const visibleMessages = messages.filter((m) => !m.streaming);
      const previousAll = allMessagesRef.current.filter((m) => !m.streaming);
      const visibleById = new Map(visibleMessages.map((message) => [message.id, message]));
      const seenIds = new Set<string>();

      const mergedMessages: Message[] = [];
      for (const message of previousAll) {
        const nextMessage = visibleById.get(message.id) ?? message;
        mergedMessages.push(nextMessage);
        seenIds.add(nextMessage.id);
      }

      for (const message of visibleMessages) {
        if (!seenIds.has(message.id)) {
          mergedMessages.push(message);
          seenIds.add(message.id);
        }
      }

      allMessagesRef.current = mergedMessages;
      try { mmkv.set(storageKey, JSON.stringify(mergedMessages.slice(-80))); } catch {}
    }
  }, [messages]);

  // P-9 Q2 (T5.2/T5.4) — mirror the live conversation into the shared
  // conversationStore so the CompanionBall's ConversationBubble (65% sheet)
  // can render the SAME messages + routing badge without re-mounting this
  // ~2000-line screen. Read-only snapshot; this screen stays the single
  // owner of the send/stream pipeline.
  useEffect(() => {
    const snapshot: ConversationMessageSnapshot[] = messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      streaming: m.streaming,
      error: m.error,
      createdAt: m.createdAt,
      attachmentCount: m.attachments?.length ?? 0,
    }));
    publishConversation({
      sessionId: activeSessionId ?? sessionIdRef.current ?? null,
      agentName: instanceName,
      messages: snapshot,
      routing: isLocalModelSelected ? 'local' : 'cloud',
      busy: sending,
    });
  }, [messages, activeSessionId, instanceName, isLocalModelSelected, sending]);

  useEffect(() => {
    try { mmkv.set(draftStorageKey, input); } catch {}
  }, [draftStorageKey, input]);

  const loadHistory = async () => {
    if (!instanceId || !token) return;
    try {
      setLoadingHistory(true);
      const _acH = new AbortController();
      const _tH = setTimeout(() => _acH.abort(), 6000);
      let resp: Response;
      try {
        resp = await fetch(
          `${API_BASE}/openclaw/proxy/${instanceId}/history?sessionId=${sessionIdRef.current}`,
          { headers: { Authorization: `Bearer ${token}` }, signal: _acH.signal },
        );
      } finally {
        clearTimeout(_tH);
      }
      if (!resp.ok) return;
      const data = await resp.json();
      const historyItems: any[] = Array.isArray(data) ? data : data.messages ?? [];
      if (historyItems.length > 0) {
        const historyMessages: Message[] = historyItems.map((m: any) => ({
          id: m.id || `hist-${Math.random()}`,
          role: m.role,
          content: m.content,
          attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
          createdAt: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
        }));
        allMessagesRef.current = historyMessages;
        setMessages(historyMessages.slice(-PAGE_SIZE));
      }
    } catch {
      // Silently ignore — instance may not support history endpoint
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleInsertDesktopClipboard = useCallback(() => {
    if (!remoteClipboard?.text) return;
    setInput((previous) => {
      const next = previous.trim().length > 0
        ? `${previous.trim()}\n\n${remoteClipboard.text}`
        : remoteClipboard.text;
      return next.slice(0, 2000);
    });
    void runSelectionHaptic();
  }, [remoteClipboard]);

  const handleCopyDesktopClipboard = useCallback(async () => {
    if (!remoteClipboard?.text) return;
    await DeviceBridgingService.writeClipboard(remoteClipboard.text);
    void runSelectionHaptic();
    Alert.alert(
      t({ en: 'Desktop Clipboard Copied', zh: '桌面剪贴板已复制' }),
      t({ en: 'The latest desktop clipboard text is now on your phone.', zh: '最新桌面剪贴板内容已复制到手机剪贴板。' }),
    );
  }, [remoteClipboard, t]);

  const scrollToBottom = useCallback((force = false, animated = false) => {
    if (!force && !isNearBottomRef.current) return;
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated }), 50);
  }, []);

  useEffect(() => {
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage) return;
    scrollToBottom(lastMessage.role === 'user', lastMessage.role === 'user');
  }, [messages.length, scrollToBottom]);

  const flushBufferedStreamChunks = useCallback(() => {
    streamChunkFlushTimerRef.current = null;
    const entries = Array.from(streamChunkBufferRef.current.entries());
    streamChunkBufferRef.current.clear();
    if (entries.length === 0) return;

    setMessages((prev) => {
      const flushed = prev.map((m) => {
        const chunks = entries.find(([id]) => id === m.id)?.[1];
        if (!chunks?.length) return m;
        return { ...m, content: m.content + chunks.join('') };
      });
      // Labels that came before this turn's bubble was in the list go on now. Merging is idempotent, so a replayed
      // updater (StrictMode / concurrent render) puts them on again; the effect below clears them once committed.
      // Machine economy stage 1: a compare card that came before this turn's bubble goes on the same way.
      const card = pendingMachineCompareRef.current;
      const updated = card ? withMachineCompareCard(flushed, card.turnId, card.card).messages : flushed;
      const pending = pendingRiskLabelsRef.current;
      if (!pending) return updated;
      return withTurnRiskLabels(updated, pending.turnId, pending.labels).messages;
    });
  }, []);

  // Clear held labels only after a committed list has this turn's bubble (they were merged onto it by then).
  useEffect(() => {
    const pending = pendingRiskLabelsRef.current;
    if (pending && messages.some((m) => m.id === pending.turnId && m.role === 'assistant')) pendingRiskLabelsRef.current = null;
  }, [messages]);
  // The same for a held compare card (machine economy stage 1).
  useEffect(() => {
    const card = pendingMachineCompareRef.current;
    if (card && messages.some((m) => m.id === card.turnId && m.role === 'assistant')) pendingMachineCompareRef.current = null;
  }, [messages]);

  useEffect(() => () => {
    if (streamChunkFlushTimerRef.current) {
      clearTimeout(streamChunkFlushTimerRef.current);
      streamChunkFlushTimerRef.current = null;
    }
    streamChunkBufferRef.current.clear();
  }, []);

  // C-120 (A5-49): `stoppedWords` lets the text-mode stop button say 「已停止回复。」 instead of the voice wording.
  const stopCurrentResponse = useCallback((showInterruptedHint = false, stoppedWords?: { en: string; zh: string }) => {
    responseInterruptedRef.current = true;
    if (autoContinueTimerRef.current) {
      clearTimeout(autoContinueTimerRef.current);
      autoContinueTimerRef.current = null;
    }
    pendingAutoContinuePromptRef.current = null;
    pendingAutoContinueReasonRef.current = null;
    pendingAutoContinueSessionIdRef.current = null;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setSending(false);
    const activeMessageId = activeAssistantMessageIdRef.current;
    if (!activeMessageId) return;

    flushBufferedStreamChunks();

    setMessages((prev) => prev.map((m) => {
      if (m.id !== activeMessageId || !m.streaming) return m;
      if (m.content || m.thoughts?.length) {
        return { ...m, streaming: false };
      }
      return {
        ...m,
        content: showInterruptedHint
          ? t(stoppedWords ?? { en: 'Reply stopped. You can continue speaking.', zh: '当前回复已停止，你可以继续说话。' })
          : m.content,
        streaming: false,
      };
    }));

    activeAssistantMessageIdRef.current = null;
  }, [flushBufferedStreamChunks, t]);

  const clearAutoContinueTimer = useCallback(() => {
    if (autoContinueTimerRef.current) {
      clearTimeout(autoContinueTimerRef.current);
      autoContinueTimerRef.current = null;
    }
  }, []);

  const clearPendingAutoContinue = useCallback(() => {
    pendingAutoContinuePromptRef.current = null;
    pendingAutoContinueReasonRef.current = null;
    pendingAutoContinueSessionIdRef.current = null;
  }, []);

  const markAutoContinueNeeded = useCallback((reason: 'max_tokens' | 'tool_use') => {
    pendingAutoContinuePromptRef.current = MOBILE_CONTINUE_PROMPT;
    pendingAutoContinueReasonRef.current = reason;
    pendingAutoContinueSessionIdRef.current = sessionIdRef.current;
  }, []);

  // L8 1b A3 / A4：流里的 meta 若是「已隐去 N 条」或风险标签，挂到这一轮的助手气泡下面；认不出的不显示。
  // release-1203 gaps（T-20）：只挂这一轮的气泡（activeAssistantMessageIdRef），不挂上一轮的；气泡还没出来就先记下，出来再挂。
  const handleChatRiskMeta = useCallback((meta: unknown) => {
    const labels = readChatRiskLabels(meta);
    if (!labels) return;
    const turnId = activeAssistantMessageIdRef.current;
    if (!turnId) return;
    setMessages((prev) => {
      const result = withTurnRiskLabels(prev, turnId, labels);
      if (!result.attached) {
        const held = pendingRiskLabelsRef.current?.turnId === turnId ? pendingRiskLabelsRef.current.labels : {};
        pendingRiskLabelsRef.current = { turnId, labels: { ...held, ...labels } };
      }
      return result.messages;
    });
  }, []);
  // Machine economy stage 1: the `machine_compare` card goes on this turn's bubble; the decoder (and the phone switch) decide.
  const handleMachineCompareMeta = useCallback((meta: unknown) => {
    const card = readMachineCompareMeta(meta);
    if (!card) return;
    const turnId = activeAssistantMessageIdRef.current;
    if (!turnId) return;
    setMessages((prev) => {
      const result = withMachineCompareCard(prev, turnId, card);
      if (!result.attached) pendingMachineCompareRef.current = { turnId, card };
      return result.messages;
    });
  }, []);
  const handleStructuredStreamEvent = useCallback((event: StreamEvent) => {
    // Cards that a stream event puts on the latest answer (chat/messageCardEvents.ts); the rest is about the turn's end.
    if (applyCardStreamEvent(event, setMessages)) return;

    if (event.type !== 'done') {
      return;
    }

    if (event.reason === 'max_tokens' || event.reason === 'tool_use') {
      markAutoContinueNeeded(event.reason);
      return;
    }

    clearPendingAutoContinue();
  }, [clearPendingAutoContinue, markAutoContinueNeeded]);

  useEffect(() => () => clearAutoContinueTimer(), [clearAutoContinueTimer]);

  const appendToStreamingMessage = useCallback((msgId: string, chunk: string) => {
    if (chunk.includes('[Tool Call]') || chunk.includes('Thinking...')) {
      flushBufferedStreamChunks();
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          const newThoughts = [...(m.thoughts || []), chunk.trim()];
          return { ...m, thoughts: newThoughts };
        })
      );
      return;
    }

    const existing = streamChunkBufferRef.current.get(msgId);
    if (existing) {
      existing.push(chunk);
    } else {
      streamChunkBufferRef.current.set(msgId, [chunk]);
    }

    if (!streamChunkFlushTimerRef.current) {
      streamChunkFlushTimerRef.current = setTimeout(flushBufferedStreamChunks, MOBILE_STREAM_CHUNK_FLUSH_MS);
    }
  }, [flushBufferedStreamChunks]);

  const completeStreamingAssistantMessage = useCallback((errorMessage?: string) => {
    const activeMessageId = activeAssistantMessageIdRef.current;
    activeAssistantMessageIdRef.current = null;
    setSending(false);

    if (!activeMessageId) {
      return;
    }

    if (streamChunkFlushTimerRef.current) {
      clearTimeout(streamChunkFlushTimerRef.current);
      streamChunkFlushTimerRef.current = null;
    }
    flushBufferedStreamChunks();

    setMessages((prev) => prev.map((message) => {
      if (message.id !== activeMessageId) {
        return message;
      }
      return {
        ...message,
        content: errorMessage || message.content,
        streaming: false,
        error: !!errorMessage,
      };
    }));
  }, []);

  const beginRealtimeVoiceTurn = useCallback((text: string) => {
    const normalized = text.trim();
    if (!normalized) {
      return;
    }

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: normalized,
      createdAt: Date.now(),
    };
    const assistantMsgId = `assistant-${Date.now()}`;
    const assistantMsg: Message = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      streaming: true,
      createdAt: Date.now(),
    };

    responseInterruptedRef.current = false;
    activeAssistantMessageIdRef.current = assistantMsgId;
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setSending(true);

    setChatSessions((prev) => {
      const idx = prev.findIndex((session) => session.id === activeSessionId);
      if (idx >= 0 && (prev[idx].label === t({ en: 'New Chat', zh: '新对话' }) || prev[idx].label === 'New Chat' || prev[idx].label === '新对话')) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          label: normalized.slice(0, 24) + (normalized.length > 24 ? '…' : ''),
        };
        saveSessions(instanceId, updated);
        return updated;
      }
      return prev;
    });
  }, [activeSessionId, instanceId, t]);

  const {
    voiceMode,
    setVoiceMode,
    duplexMode,
    setDuplexMode,
    voicePhase,
    setVoicePhase,
    isRecording,
    isSpeaking,
    liveListening,
    liveVoiceVolume,
    transcriptPreview,
    setTranscriptPreview,
    voiceInteractionMode,
    setVoiceInteractionMode,
    autoSpeak,
    setAutoSpeak,
    liveVoiceAvailable,
    liveSpeechPermissionState,
    realtimeConnected,
    sendRealtimeInterrupt,
    speakingMessageId,
    handleVoicePressIn,
    handleVoicePressOut,
    handleVoiceTapToggle,
    speakText,
    stopSpeaking,
    handleSpeakMessage: speakMessageText,
    enqueueStreamedSpeech,
    setReadReplyAloud,
    resetVoicePhaseAfterResponse,
    resumeLiveSpeech,
    sendRealtimeImageFrame,
  } = useVoiceSession({
    token,
    language,
    voiceModeRequested,
    duplexModeRequested,
    agentVoiceId: agentVoiceId || undefined,
    instanceName,
    instanceId,
    isSending: sending,
    useRealtimeChannel: duplexUsesRealtimeChannel,
    realtimeModelId: remoteResolvedModelId,
    preferLocalSpeechRecognition: localVoicePlan.preferLocalSpeechRecognition,
    preferLocalTextToSpeech: localVoicePlan.preferLocalTextToSpeech,
    localModelSelected: isLocalModelSelected,
    localModelId: isLocalModelSelected ? localCapabilityModelId : undefined,
    localAudioInputAvailable: isLocalModelSelected && localVoiceRuntimeCapabilities.supportsAudioInput,
    speechRate,
    onSendMessage: (text, attachments) => {
      if (GLOBAL_PTT_ENABLED) readReplyAloudOnNextSendRef.current = true;
      void handleSendRef.current(text, attachments);
    },
    onRealtimeUserMessage: beginRealtimeVoiceTurn,
    onRealtimeAssistantChunk: (chunk) => {
      const activeMessageId = activeAssistantMessageIdRef.current;
      if (!activeMessageId) {
        return;
      }
      appendToStreamingMessage(activeMessageId, chunk);
    },
    onRealtimeAssistantResponseEnd: () => {
      completeStreamingAssistantMessage();
    },
    onRealtimeError: (message) => {
      completeStreamingAssistantMessage(message || t({ en: 'Realtime voice reply failed.', zh: '实时语音回复失败。' }));
    },
    onStopCurrentResponse: stopCurrentResponse,
    t,
  });
  const duplexSessionConnected = !duplexUsesRealtimeChannel || realtimeConnected;
  const shouldShowVoiceQuickGuide = voiceMode && (voiceModeRequested || duplexModeRequested || liveSpeechPermissionState === 'denied' || messages.length <= 1);

  // Sync voiceMode/duplexMode when route params change on an already-mounted screen
  // (e.g. floating ball navigates here while this screen is still mounted in the tab).
  useEffect(() => {
    if (voiceModeRequested && !voiceMode) {
      setVoiceMode(true);
    }
    if (duplexModeRequested && !duplexMode) {
      setDuplexMode(true);
    }
  }, [voiceModeRequested, duplexModeRequested, voiceMode, duplexMode, setVoiceMode, setDuplexMode]);

  // Re-sync voice mode when screen gains focus (tab switch).
  // React Navigation may not re-run useEffect dependencies on a tab switch
  // because the component stays mounted. useFocusEffect fires every time the
  // screen comes back into view, ensuring voice params are consumed.
  useFocusEffect(
    React.useCallback(() => {
      if (voiceModeRequested && !voiceMode) {
        addVoiceDiagnostic('agent-chat', 'focus-voice-sync', { voiceModeRequested, duplexModeRequested, voiceMode, duplexMode });
        setVoiceMode(true);
      }
      if (duplexModeRequested && !duplexMode) {
        setDuplexMode(true);
      }
    }, [voiceModeRequested, duplexModeRequested, voiceMode, duplexMode, setVoiceMode, setDuplexMode])
  );

  // Clear stale voiceMode/duplexMode route params after they've been consumed,
  // so returning to this screen later doesn't re-activate voice.
  useEffect(() => {
    if (voiceMode && (voiceModeRequested || duplexModeRequested)) {
      navigation.setParams({ voiceMode: undefined, duplexMode: undefined });
    }
  }, [voiceMode, voiceModeRequested, duplexModeRequested, navigation]);

  // P-9 Q2 (T5.2) — consume any draft the ConversationBubble handed off when
  // the user expanded to full-screen Summon. The bubble writes to the shared
  // conversationStore (navigator-agnostic) instead of relying on route params
  // that don't survive the Summon→AgentChat nesting. Applied once per focus.
  useFocusEffect(
    React.useCallback(() => {
      const prefill = consumePendingPrefill();
      if (!prefill) return;
      if (prefill.text && prefill.autoSend) {
        const spoken = prefill.text;
        const readAloud = !!prefill.speakReply;
        setTimeout(() => {
          readReplyAloudOnNextSendRef.current = readAloud;
          void handleSendRef.current(spoken);
        }, 0);
      } else if (prefill.text) {
        setInput((prev) => (prev ? prev : prefill.text!));
      }
      if (prefill.autoVoice && !voiceMode) {
        setVoiceMode(true);
      }
      addVoiceDiagnostic('agent-chat', 'consumed-bubble-prefill', {
        hasText: !!prefill.text,
        attachmentCount: prefill.attachments?.length ?? 0,
        autoVoice: !!prefill.autoVoice,
      });
      // Note: image/audio attachment re-upload from a local uri is handled by
      // the existing attach pipeline; the bubble only forwards uris, so we
      // surface them as a hint in the input rather than silently dropping.
      if (prefill.attachments?.length) {
        const note = `（已带 ${prefill.attachments.length} 个附件，请在下方重新选择以上传）`;
        setInput((prev) => (prev ? prev : note));
      }
    }, [voiceMode, setVoiceMode])
  );

  // Merge any pet-ball VOICE turns the ConversationBubble wrote to the shared
  // store while Summon was not focused, so they appear here too (one history).
  // Dedup by id; only adds turns we don't already have. Becomes permanent
  // (persisted to MMKV + re-published) once merged.
  useFocusEffect(
    React.useCallback(() => {
      const snap = getConversationSnapshot();
      if (!snap.messages.length) return;
      setMessages((prev) => {
        const have = new Set(prev.map((m) => m.id));
        const additions = snap.messages
          .filter((m) => !have.has(m.id) && m.id !== 'welcome' && m.role !== 'system' && !!m.content)
          .map((m) => ({
            id: m.id,
            role: m.role as 'user' | 'assistant',
            content: m.content,
            createdAt: m.createdAt || Date.now(),
          } as Message));
        if (additions.length === 0) return prev;
        return [...prev, ...additions].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      });
    }, [])
  );

  // Diagnostic: log render state when voice mode is requested via navigation.
  // This helps debug the white-screen issue (screen navigated but appears blank).
  useEffect(() => {
    if (voiceModeRequested || duplexModeRequested) {
      addVoiceDiagnostic('agent-chat', 'voice-nav-render-state', {
        voiceModeRequested,
        duplexModeRequested,
        voiceMode,
        duplexMode,
        instanceId: instanceId || null,
        hasActiveInstance: !!activeInstance,
        realtimeConnected,
        voicePhase,
        messageCount: messages.length,
        token: token ? 'present' : 'missing',
      });
    }
  }, [voiceModeRequested, duplexModeRequested, voiceMode, duplexMode, instanceId, activeInstance, realtimeConnected, voicePhase, messages.length, token]);

  const handleSpeakMessage = useCallback((message: Message) => {
    const text = buildDisplayMessageText(readablePlanText(message.content || '', language));
    if (!text) return;
    speakMessageText(text, message.id);
  }, [speakMessageText, language]);

  // Build conversation history for Claude direct fallback
  const buildHistory = (msgs: Message[], newText: string) =>
    [
      ...msgs
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
        .slice(-20)
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: serializeMessageForModel(m) })),
      { role: 'user' as const, content: newText },
    ];

  const {
    enqueueAttachment,
    removePendingAttachment,
    handleAttachmentAction,
    openInAppCamera,
    handleCaptureCameraPhoto,
    handleAttachCamera,
    handleAttachAlbum,
    handleAttachFile,
  } = useChatAttachmentActions({
    t,
    localAiModelId,
    setUploadingAttachment,
    setPendingAttachments,
    setShowAttachToolbar,
    setShowCameraModal,
    cameraPermission,
    requestCameraPermission,
    capturingPhoto,
    setCapturingPhoto,
    cameraRef,
    localVoicePlan,
    duplexSessionConnected,
    sendRealtimeImageFrame,
  });

  const handleSend = async (overrideText?: string | any, overrideAttachments?: UploadedChatAttachment[]) => {
    const readReplyAloud = readReplyAloudOnNextSendRef.current;
    readReplyAloudOnNextSendRef.current = false;
    const rawText = typeof overrideText === 'string' ? overrideText : input;
    const text = rawText.trim();
    const attachments = overrideAttachments ?? pendingAttachments;
    const isSyntheticContinueTurn = text === MOBILE_CONTINUE_PROMPT;
    const shouldDisplayUserTurn = !isSyntheticContinueTurn;
    if ((!text && attachments.length === 0) || sending || uploadingAttachment) return;
    setReadReplyAloud(readReplyAloud);

    // O-06 (12-06 inventory, E335): every message goes to the model. The chat used to answer 「推荐几个好用的工具」-style
    // messages and /找 /搜 itself with opportunity cards (a bet button on prediction markets) and never asked the model.

    clearAutoContinueTimer();
    clearPendingAutoContinue();
    if (!isSyntheticContinueTurn) {
      autoContinueCountRef.current = 0;
    }

    // Offline: queue the message instead of streaming
    if (isOffline) {
      offlineQueueRef.current.push({ text, attachments });
      const queueMsg: Message = { id: `user-${Date.now()}`, role: 'user', content: text, attachments, createdAt: Date.now() };
      if (shouldDisplayUserTurn) {
        setMessages((prev) => [...prev, queueMsg]);
      }
      setInput('');
      setPendingAttachments([]);
      return;
    }

    // Transcribe audio attachments server-side before sending to model
    let resolvedAttachments = attachments;
    let audioTranscriptText = '';
    const hasAudioAttachment = attachments.some(
      (a) => a.mimetype?.startsWith('audio/') || a.originalName.match(/\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i),
    );
    if (hasAudioAttachment && token) {
      try {
        const transcribeResult = await transcribeAudioAttachments(attachments, token);
        resolvedAttachments = transcribeResult.attachments;
        if (transcribeResult.transcribedTexts.length > 0 && !text) {
          audioTranscriptText = transcribeResult.transcribedTexts.join('\n');
        }
      } catch (err) {
        console.warn('[handleSend] audio transcription failed, sending as-is:', err);
      }
      // If transcription produced no text and the only attachments are audio,
      // do NOT silently send the raw m4a to a text-only chat model — it will
      // just answer "I cannot process audio". Surface the failure instead.
      const stillHasUntranscribedAudio = resolvedAttachments.some(
        (a) => (a.mimetype?.startsWith('audio/') || a.originalName.match(/\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i))
          && !(a as any)._transcriptText,
      );
      if (stillHasUntranscribedAudio && !audioTranscriptText && !text.trim()) {
        const firstTranscribeError = (resolvedAttachments as any[]).find((a) => a?._transcribeErrorDetail)?._transcribeErrorDetail;
        const detail = firstTranscribeError ? `\n\n${String(firstTranscribeError).slice(0, 200)}` : '';
        try {
          const { Alert } = require('react-native');
          Alert.alert(
            t({ en: 'Transcription Failed', zh: '转写失败' }),
            t({
              en: `We could not transcribe the audio. Please try again or type your message.${detail}`,
              zh: `语音转写失败。请稍后重试或直接输入文字。${detail}`,
            }),
          );
        } catch {}
        setSending(false);
        if (voicePhase !== 'idle') setVoicePhase('idle');
        return;
      }
    }

    const effectiveText = audioTranscriptText || text;
    const outgoingText = buildOutgoingMessageContent(effectiveText, resolvedAttachments);

    if (voiceMode || voicePhase !== 'idle') {
      setVoicePhase('thinking');
    }

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      attachments,
      createdAt: Date.now(),
    };

    const assistantMsgId = `assistant-${Date.now()}`;
    const assistantMsg: Message = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      streaming: true,
      createdAt: Date.now(),
    };

    // Capture current messages before state update for history
    const currentMsgs = messages;
    responseInterruptedRef.current = false;
    activeAssistantMessageIdRef.current = assistantMsgId;
    setMessages((prev) => [...prev, ...(shouldDisplayUserTurn ? [userMsg] : []), assistantMsg]);
    setInput('');
    setPendingAttachments([]);
    try { mmkv.delete(draftStorageKey); } catch {}
    setTranscriptPreview('');
    setSending(true);
    streamAbortRef.current?.abort();

    // Auto-label session from first user message
    if (text && shouldDisplayUserTurn) {
      setChatSessions((prev) => {
        const idx = prev.findIndex(s => s.id === activeSessionId);
        if (idx >= 0 && (prev[idx].label === t({ en: 'New Chat', zh: '新对话' }) || prev[idx].label === 'New Chat' || prev[idx].label === '新对话')) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], label: text.slice(0, 24) + (text.length > 24 ? '…' : '') };
          saveSessions(instanceId, updated);
          return updated;
        }
        return prev;
      });
    }

    try {
      await runSelectionHaptic();

      let streamSucceeded = false;
      let proxyFailureMessage: string | null = null;
      // QA-24: the server already said no model can answer, so asking again on the non-stream route only doubles the wait.
      let modelUnavailable = false;
      const finishAssistantWithError = (message: string) => {
        resetVoicePhaseAfterResponse();
        enqueueStreamedSpeech('', true);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `⚠️ ${message}`, streaming: false, error: true }
              : m
          )
        );
      };
      const localModelLabel = isLocalOnlyModelId(effectiveModelId)
        ? (effectiveModelId === MobileLocalInferenceService.modelId
          ? MobileLocalInferenceService.modelLabel
          : getLocalModelLabel(effectiveModelId))
        : null;
      const localRuntimeCapabilities = isLocalOnlyModelId(effectiveModelId)
        ? await MobileLocalInferenceService.getCapabilities({ model: effectiveModelId }).catch(() => (
          MobileLocalInferenceService.getDeclaredCapabilities({ model: effectiveModelId })
        ))
        : null;
      const localRuntimeSnapshot = isLocalOnlyModelId(effectiveModelId)
        ? (localRuntimeCapabilities || MobileLocalInferenceService.getDeclaredCapabilities({ model: effectiveModelId }))
        : null;
      const localRuntimeReady = Boolean(localRuntimeSnapshot?.available);
      const localTurnDecision = isLocalOnlyModelId(effectiveModelId) && localRuntimeReady && localRuntimeSnapshot
        ? resolveLocalTurnExecution(text, attachments, localRuntimeSnapshot)
        : null;
      let localAttempted = false;

      // Tri-tier router: user preference (local-only / auto / cloud-only) gates everything below.
      const tierDecision = resolveExecutionTier({
        selectedModelId: effectiveModelId,
        executionMode,
        agentPreferredModel: null,
        instanceResolvedModel: remoteResolvedModelId || null,
        finalFallbackModel: 'claude-haiku-4-5',
        isLocalModelId: isLocalOnlyModelId,
        localRuntimeReady,
        autoClassification: classifyTurnForAuto({
          text,
          attachmentCount: attachments.length,
          hasNonImageAttachment: attachments.some((a) => !a.isImage),
          approxContextTokens: estimateTokens(currentMsgs.map((m) => m.content || '').join('\n')),
          explicitTierHint: parseExplicitTierHint(text),
        }),
      });
      const shouldTryLocalNano =
        tierDecision.tier === 'local' &&
        isLocalOnlyModelId(effectiveModelId) &&
        localTurnDecision?.mode === 'local';

      if (tierDecision.tier === 'local' && localTurnDecision?.mode === 'blocked' && localModelLabel) {
        addVoiceDiagnostic('agent-chat', 'local-turn-blocked-fallback-cloud', {
          model: effectiveModelId,
          reason: localTurnDecision.reason,
        });
        trackLocalInferenceOutcome({
          platform: 'mobile',
          tier: 'local',
          outcome: tierDecision.allowCloudFallback ? 'fallback-to-cloud' : 'error',
          modelId: effectiveModelId,
          reason: `local-turn-blocked:${localTurnDecision.reason}`,
        });
        if (!tierDecision.allowCloudFallback) {
          const reason = localTurnDecision.reason;
          const blockedMessage = reason === 'projector-required'
            ? t({
                en: 'This local model cannot see images yet — the vision add-on (≈986 MB) has not been downloaded. Open "Me → Local AI Model" to download it, or switch to Auto / Cloud mode.',
                zh: '端侧模型暂时看不到图片：尚未下载视觉插件（约 986 MB）。请到「我的 → 本机模型」下载完整包，或切换到「自动 / 云端」模式。',
              })
            : reason === 'audio-format-unsupported'
            ? t({
                en: 'This audio format isn\'t supported on-device yet. Record or convert to wav/mp3, or switch to Auto / Cloud mode.',
                zh: '端侧模型暂时不支持该音频格式，请使用 wav/mp3，或切换到「自动 / 云端」模式。',
              })
            : reason === 'audio-input-unavailable'
            ? t({
                en: 'On-device audio input is not enabled for this local model. Download the full multimodal package or switch to Auto / Cloud mode.',
                zh: '当前端侧模型未启用直连音频输入。请下载完整多模态包，或切换到「自动 / 云端」模式。',
              })
            : reason === 'attachment-not-local'
            ? t({
                en: 'This attachment can\'t be read locally. Pick it from your device library or switch to Auto / Cloud mode.',
                zh: '该附件无法在本地读取，请从设备相册/文件选择，或切换到「自动 / 云端」模式。',
              })
            : t({
                en: 'This local model cannot handle this turn. Switch to Auto / Cloud mode or adjust the request.',
                zh: '当前端侧模型无法处理此轮。请切换到「自动 / 云端」模式或调整输入。',
              });
          finishAssistantWithError(blockedMessage);
          return;
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `⏳ ${t({ en: 'Local model unavailable for this turn, switching to cloud...', zh: '本地模型无法处理此轮，正在切换到云端…' })}\n`, streaming: true }
              : m
          )
        );
      }

      if (shouldTryLocalNano) {
        localAttempted = true;
        const localAbort = new AbortController();
        streamAbortRef.current = localAbort;
        if (localModelLabel) {
          setResolvedModelLabel(localModelLabel);
        }
        let localAssistantText = '';
        const localUserContent = await buildLocalUserContent(text, attachments, localRuntimeSnapshot || undefined, effectiveModelId);

        // Show a clear progress placeholder for multimodal turns so users
        // don't interpret the slow first-token path (mmproj image encoding
        // takes 1–3 min on a phone CPU) as the app being frozen.
        const placeholderIsMultimodal = Array.isArray(localUserContent)
          && localUserContent.some((p) => p.type === 'image_url' || p.type === 'input_audio');
        const placeholderHasImage = Array.isArray(localUserContent)
          && localUserContent.some((p) => p.type === 'image_url');
        let progressTickerId: ReturnType<typeof setInterval> | null = null;
        const progressStartedAt = Date.now();
        if (placeholderIsMultimodal) {
          const renderPlaceholder = (elapsedSec: number) => {
            const expected = placeholderHasImage
              ? t({ en: 'image ~30–60 s after first run', zh: '图片首轮约 30-60 秒，已缓存后再发同张图会更快' })
              : t({ en: 'audio ~10–25 s typical', zh: '音频通常 10-25 秒' });
            return t({
              en: `🖼️ Encoding on-device… ${elapsedSec}s elapsed (${expected}). Keep the app in the foreground for best speed.\n`,
              zh: `🖼️ 正在端侧处理…已用 ${elapsedSec} 秒（${expected}）。请保持前台以获得最佳速度。\n`,
            });
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsgId ? { ...m, content: renderPlaceholder(0), streaming: true } : m))
          );
          progressTickerId = setInterval(() => {
            const elapsedSec = Math.round((Date.now() - progressStartedAt) / 1000);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId && !m.error
                ? { ...m, content: renderPlaceholder(elapsedSec), streaming: true }
                : m))
            );
          }, 2000);
        }

        const rawLocalHistory = currentMsgs
          .filter((message) => (message.role === 'user' || message.role === 'assistant') && message.content.trim())
          .map((message) => ({
            role: message.role as 'user' | 'assistant',
            content: message.content,
          }));

        // Multimodal turns (image / audio): skip all prior chat history.
        // Rationale: image+history can easily exceed 2k context tokens, and
        // each extra token adds ~30–80 ms on Android CPU for Qwen2.5-Omni 3B
        // before the first output token. History almost never helps a vision
        // answer; the visible question + the image is what matters. For
        // text-only turns keep the normal budget so conversation continuity
        // stays intact.
        const isMultimodalUserTurn = Array.isArray(localUserContent)
          && localUserContent.some((p) => p.type === 'image_url' || p.type === 'input_audio');
        const userTokens = estimateTokens(typeof localUserContent === 'string' ? localUserContent : text);
        const trimmedHistory = isMultimodalUserTurn
          ? []
          : trimHistoryToTokenBudget(rawLocalHistory, userTokens);
        const localHistory = await Promise.all(trimmedHistory.map(async (message) => ({
          role: message.role as 'user' | 'assistant',
          content: message.role === 'user'
            ? await buildLocalUserContent(message.content, [], localRuntimeSnapshot || undefined, effectiveModelId)
            : message.content,
        })));

        resetVoicePhaseAfterResponse();
        const localStartedAt = Date.now();

        try {
          let localProducedOutput = false;
          const thinkFilter = new StreamThinkingFilter();
          const agentContext = localAgentContextRef.current;
          const systemPrompt = buildSystemPrompt({
            agentName: instanceName,
            agentContext: sanitizeAgentContext(agentContext),
            tier: 'local',
            locale: language === 'zh' ? 'zh' : 'en',
          });

          const localMessages: Parameters<typeof MobileLocalInferenceService.generateTextStream>[0] = [
            { role: 'system', content: systemPrompt },
            ...localHistory,
            { role: 'user', content: localUserContent },
          ];

          // Multimodal turns on a phone CPU are dramatically slower than
          // text: mmproj has to encode every image, and Gemma 4 2B vision
          // commonly takes 2–5 minutes for the first token on an 8-core
          // mid-tier Android CPU with a single 2 MB JPEG. Detect image /
          // audio content and pick a much more generous watchdog; text-only
          // turns keep the tighter bounds so stuck runs still get aborted.
          const isMultimodalTurn = Array.isArray(localUserContent)
            && localUserContent.some((p) => p.type === 'image_url' || p.type === 'input_audio');
          // In 'auto' mode with cloud fallback available, fail fast to cloud
          // instead of making the user wait the full 5-min stall budget.
          const canFailFastToCloud = tierDecision.allowCloudFallback && executionMode === 'auto';
          const localTurnTimeoutMs = isMultimodalTurn
            ? (canFailFastToCloud ? 240_000 : 600_000)
            : 180_000;
          const localTurnStallMs = isMultimodalTurn
            ? (canFailFastToCloud ? 120_000 : 300_000)
            : 90_000;

          // Direct streaming — the primary local inference path.
          // Tool calling is disabled for now: Gemma 4's Generic format handler
          // in llama.cpp is unreliable (often returns empty text), and basic chat
          // doesn't need tools. Re-enable when model support stabilises.
          //
          // Multimodal output cap: a phone doesn't need a 2000-token essay
          // about a photo. Capping image / audio turns at 384 output tokens
          // saves ~30s of generation time on Android CPU and keeps answers
          // chat-appropriate.
          const localMaxTokens = isMultimodalTurn ? 384 : undefined;
          for await (const chunk of MobileLocalInferenceService.generateTextStream(localMessages, {
            model: effectiveModelId,
            timeoutMs: localTurnTimeoutMs,
            stallTimeoutMs: localTurnStallMs,
            maxTokens: localMaxTokens,
            signal: localAbort.signal,
          })) {
            if (localAbort.signal.aborted || responseInterruptedRef.current) break;
            if (!chunk) continue;
            const visible = thinkFilter.push(chunk);
            if (!visible) continue;
            // On the first real visible token, clear the multimodal
            // "encoding…" placeholder so we don't prepend it to the answer.
            if (!localProducedOutput && placeholderIsMultimodal) {
              if (progressTickerId) {
                clearInterval(progressTickerId);
                progressTickerId = null;
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: '', streaming: true } : m
                )
              );
            }
            localProducedOutput = true;
            streamSucceeded = true;
            localAssistantText += visible;
            appendToStreamingMessage(assistantMsgId, visible);
            enqueueStreamedSpeech(visible);
          }
          // Flush any remaining buffered content
          const flushed = thinkFilter.flush();
          if (flushed) {
            localAssistantText += flushed;
            appendToStreamingMessage(assistantMsgId, flushed);
            enqueueStreamedSpeech(flushed);
          }
          enqueueStreamedSpeech('', true);

          if (responseInterruptedRef.current || localAbort.signal.aborted) {
            return;
          }

          const finalAssistant = localAssistantText.trim();
          if (!localProducedOutput || !finalAssistant) {
            addVoiceDiagnostic('agent-chat', 'local-empty-response', {
              model: effectiveModelId,
            });
            // Clear partial local output and fall through to cloud
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: `⏳ ${t({ en: 'Local model returned empty, switching to cloud...', zh: '本地模型返回为空，正在切换到云端…' })}\n`, streaming: true }
                  : m
              )
            );
          }

          if (token && finalAssistant) {
            void syncLocalConversation({
              sessionId: sessionIdRef.current,
              messages: [
                { role: 'user', content: text },
                { role: 'assistant', content: finalAssistant },
              ],
              model: effectiveModelId,
              platform: 'mobile',
            });
          }

          trackLocalInferenceOutcome({
            platform: 'mobile',
            tier: 'local',
            outcome: finalAssistant ? 'success' : tierDecision.allowCloudFallback ? 'fallback-to-cloud' : 'error',
            modelId: effectiveModelId,
            durationMs: Date.now() - localStartedAt,
            tokensOut: finalAssistant ? estimateTokens(finalAssistant) : 0,
            reason: finalAssistant ? 'ok' : 'empty-output',
          });
        } catch (error: any) {
          if (progressTickerId) {
            clearInterval(progressTickerId);
            progressTickerId = null;
          }
          if (responseInterruptedRef.current || localAbort.signal.aborted) {
            trackLocalInferenceOutcome({
              platform: 'mobile',
              tier: 'local',
              outcome: 'aborted',
              modelId: effectiveModelId,
              durationMs: Date.now() - localStartedAt,
            });
            return;
          }

          const localErrorMessage = error?.message || t({ en: 'Local model inference failed.', zh: '本地模型推理失败。' });
          const timedOut = /timeout/i.test(localErrorMessage);
          const stalled = /stall/i.test(localErrorMessage);
          trackLocalInferenceOutcome({
            platform: 'mobile',
            tier: 'local',
            outcome: timedOut ? 'timeout' : stalled ? 'stall' : 'error',
            modelId: effectiveModelId,
            durationMs: Date.now() - localStartedAt,
            reason: localErrorMessage.slice(0, 160),
          });
          addVoiceDiagnostic('agent-chat', 'local-inference-failed', {
            model: effectiveModelId,
            message: localErrorMessage,
          });
          if (tierDecision.allowCloudFallback) {
            // Clear partial local output and fall through to cloud
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: `⏳ ${t({ en: `Local failed (${localErrorMessage}), switching to cloud...`, zh: `端侧失败（${localErrorMessage}），正在切换到云端…` })}\n`, streaming: true }
                  : m
              )
            );
          }
        }
      }

      // Router decides whether to try cloud next. In local-only mode we surface the error instead.
      const proxyModelId = tierDecision.activeModelId;
      const localRuntimeUnavailableInForcedLocalMode =
        executionMode === 'local-only' &&
        isLocalOnlyModelId(effectiveModelId) &&
        tierDecision.reason === 'local-runtime-not-ready' &&
        !streamSucceeded;
      if (localRuntimeUnavailableInForcedLocalMode) {
        trackLocalInferenceOutcome({
          platform: 'mobile',
          tier: 'local',
          outcome: 'error',
          modelId: effectiveModelId,
          reason: 'local-runtime-not-ready',
        });
        finishAssistantWithError(
          t({
            en: 'Local model is unavailable or timed out. Switch to Auto / Cloud mode or try again.',
            zh: '端侧模型不可用或超时。请切换到「自动 / 云端」模式或稍后重试。',
          })
        );
        return;
      }
      const localFellBack = localAttempted && !streamSucceeded;
      if (!streamSucceeded && localFellBack && !tierDecision.allowCloudFallback) {
        // Surface the concrete underlying error (timeout / stall / runtime
        // load failure / mmproj init failure) instead of a generic catch-all.
        // The turn has already set `localErrorMessage` in the inner catch;
        // recorded in voice diagnostics. Here we replay it so the user sees
        // what actually went wrong instead of the misleading "unavailable or
        // timed out" placeholder.
        finishAssistantWithError(
          t({
            en: 'Local inference did not finish. Please try again, or switch to Auto / Cloud mode. (Check Me → Local AI Model for a full on-device diagnostic.)',
            zh: '端侧推理未能完成，请重试，或切换到「自动 / 云端」模式。（详情可在「我的 → 本机模型」查看端侧诊断日志。）',
          })
        );
        return;
      }
      if (!streamSucceeded && instanceId) {
        // If falling back from local, clear the transitional status and reset content
        if (localFellBack) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: '', streaming: true } : m
            )
          );
          setResolvedModelLabel(null); // let cloud resolve its own label
        }
        await new Promise<void>((resolve) => {
          const ac = streamProxyChatSSE({
            instanceId,
            message: outgoingText,
            sessionId: sessionIdRef.current,
            token,
            model: proxyModelId,
            voiceId: agentVoiceId || undefined,
            context: buildCompanionChatContext('mobile'),
            onEvent: handleStructuredStreamEvent,
            onMeta: (meta) => {
              handleChatRiskMeta(meta);
              handleMachineCompareMeta(meta);
              if (meta.resolvedModelLabel) setResolvedModelLabel(meta.resolvedModelLabel);
            },
            onChunk: (chunk) => {
              streamSucceeded = true;
              resetVoicePhaseAfterResponse();
              appendToStreamingMessage(assistantMsgId, chunk);
              enqueueStreamedSpeech(chunk);
            },
            onDone: () => resolve(),
            onError: (err) => {
              proxyFailureMessage = chatFailureText(err, language);
              modelUnavailable = chatModelUnavailable(err);
              resolve();
            },
          });
          streamAbortRef.current = ac;
        });
      }

      if (responseInterruptedRef.current) return;

      if (!streamSucceeded && !modelUnavailable) {
        if (instanceId) {
          try {
            const proxyResult = await sendAgentMessage(instanceId, outgoingText, sessionIdRef.current, proxyModelId, buildCompanionChatContext('mobile'));
            const proxyReply = typeof proxyResult?.reply === 'string'
              ? proxyResult.reply
              : proxyResult?.reply?.content || '';

            if (proxyReply) {
              streamSucceeded = true;
              resetVoicePhaseAfterResponse();
              appendToStreamingMessage(assistantMsgId, proxyReply);
              enqueueStreamedSpeech(proxyReply, true);
              if (proxyResult?.stopReason === 'max_tokens' || proxyResult?.stopReason === 'tool_use') {
                markAutoContinueNeeded(proxyResult.stopReason);
              }
            }
            // task 8.2（R6.1/6.6）：非流式路径下 create_shop/create_place 结果经 toolCalls 解析，
            // 挂到该助手气泡内联渲染 ConversationalCreateCard（与流式路径同一 4-state 契约/渲染）。
            if (proxyResult?.conversationalCreate) {
              const parsed = proxyResult.conversationalCreate;
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, conversationalCreate: parsed } : m)),
              );
            }
          } catch (error: any) {
            proxyFailureMessage = error?.message ? chatFailureText(error.message, language) : proxyFailureMessage || t({ en: 'Your agent is not available right now.', zh: '你的 Agent 现在用不了。' });
          }
        }
      }

      if (!streamSucceeded) {
        if (instanceId) {
          const message = proxyFailureMessage || t({ en: 'Your agent is offline. Reconnect it or try again shortly.', zh: '你的 Agent 不在线，请重新连接后再试。' });
          addVoiceDiagnostic('agent-chat', 'proxy-send-failed', {
            instanceId,
            message,
          });
          resetVoicePhaseAfterResponse();
          appendToStreamingMessage(assistantMsgId, `⚠️ ${message}`);
        } else {
          const history = buildHistory(
            currentMsgs,
            typeof outgoingText === 'string' ? outgoingText : serializeMessageForModel(userMsg),
          );
          await new Promise<void>((resolve) => {
            const ac = streamDirectClaude({
              messages: history,
              token,
              model: proxyModelId,
              sessionId: sessionIdRef.current,
              context: buildCompanionChatContext('mobile'),
              onEvent: handleStructuredStreamEvent,
              onMeta: (meta) => {
                handleChatRiskMeta(meta);
                handleMachineCompareMeta(meta);
              },
              onChunk: (chunk) => {
                streamSucceeded = true;
                resetVoicePhaseAfterResponse();
                appendToStreamingMessage(assistantMsgId, chunk);
                enqueueStreamedSpeech(chunk);
              },
              onDone: () => resolve(),
              onError: (err) => {
                resetVoicePhaseAfterResponse();
                appendToStreamingMessage(assistantMsgId, `⚠️ ${chatFailureText(err, language)}`);
                resolve();
              },
            });
            streamAbortRef.current = ac;
          });
        }
      }

      if (responseInterruptedRef.current) return;

      if (streamChunkFlushTimerRef.current) {
        clearTimeout(streamChunkFlushTimerRef.current);
        streamChunkFlushTimerRef.current = null;
      }
      flushBufferedStreamChunks();

      // If stream ran but produced no content, show a friendly error
      setMessages((prev) => {
        let finalContent = '';
        const updated = prev.map((m) => {
          if (m.id !== assistantMsgId) return m;
          if (!m.streaming) {
            finalContent = m.content;
            return m;
          }
          if (!m.content && !m.thoughts?.length) {
            return { ...m, content: t({ en: '⚠️ No response received. Please check your connection or try again.', zh: '⚠️ 暂未收到回复，请检查网络或稍后重试。' }), streaming: false, error: true };
          }
          finalContent = m.content;
          return { ...m, streaming: false };
        });
        if (finalContent && !finalContent.startsWith('⚠️')) {
          enqueueStreamedSpeech('', true);
        }
        return updated;
      });
    } catch (err: any) {
      resetVoicePhaseAfterResponse();
      if (responseInterruptedRef.current) {
        return;
      }
      const friendlyMsg = chatFailureText(err?.message, language);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: `⚠️ ${friendlyMsg}`, streaming: false, error: true }
            : m
        )
      );
    } finally {
      if (activeAssistantMessageIdRef.current === assistantMsgId) {
        activeAssistantMessageIdRef.current = null;
      }
      resetVoicePhaseAfterResponse();
      setSending(false);
      streamAbortRef.current = null;

      const autoContinuePrompt = pendingAutoContinuePromptRef.current;
      const autoContinueReason = pendingAutoContinueReasonRef.current;
      const autoContinueSessionId = pendingAutoContinueSessionIdRef.current;
      if (
        !responseInterruptedRef.current
        && autoContinuePrompt
        && autoContinueReason
        && autoContinueSessionId === sessionIdRef.current
        && autoContinueCountRef.current < MOBILE_AUTO_CONTINUE_LIMIT
      ) {
        const scheduledSessionId = autoContinueSessionId;
        autoContinueCountRef.current += 1;
        clearPendingAutoContinue();
        autoContinueTimerRef.current = setTimeout(() => {
          autoContinueTimerRef.current = null;
          if (responseInterruptedRef.current || sessionIdRef.current !== scheduledSessionId) {
            return;
          }
          readReplyAloudOnNextSendRef.current = readReplyAloud;
          void handleSendRef.current(autoContinuePrompt, []);
        }, 180);
      } else if (
        autoContinuePrompt
        && autoContinueReason
        && autoContinueSessionId === sessionIdRef.current
        && autoContinueCountRef.current >= MOBILE_AUTO_CONTINUE_LIMIT
      ) {
        clearPendingAutoContinue();
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-${Date.now()}-continue-hint`,
            role: 'assistant',
            content: autoContinueReason === 'tool_use'
              ? t({ en: '⚠️ The task paused before finishing. Send "Continue" to resume the remaining steps.', zh: '⚠️ 任务在完成前暂停了，发送“继续”即可接着执行剩余步骤。' })
              : t({ en: '⚠️ The reply is still incomplete. Send "Continue" to keep generating.', zh: '⚠️ 回复仍未完成，发送“继续”即可继续生成。' }),
            createdAt: Date.now(),
          },
        ]);
      }

      resumeLiveSpeech();
    }
  };

  handleSendRef.current = handleSend;

  const openModelPicker = () => setShowModelPicker(true);

  const handleDeviceGPS = async () => {
    setShowAttachToolbar(false);
    try {
      const loc = await DeviceBridgingService.getCurrentLocation();
      handleSend(`[System] Current GPS Location:\nLatitude: ${loc.latitude}\nLongitude: ${loc.longitude}\nAccuracy: ${loc.accuracy}m`);
    } catch (e: any) {
      Alert.alert(t({ en: 'Location Error', zh: '定位错误' }), e.message);
    }
  };

  const handleCopyDraft = useCallback(async () => {
    if (!input) return;
    try {
      await DeviceBridgingService.writeClipboard(input);
      void runSelectionHaptic();
      Alert.alert(t({ en: 'Copied', zh: '已复制' }), t({ en: 'Draft copied to clipboard.', zh: '未发送内容已复制到剪贴板。' }));
    } catch (error: any) {
      Alert.alert(t({ en: 'Copy Failed', zh: '复制失败' }), error?.message || t({ en: 'Failed to copy draft.', zh: '复制草稿失败。' }));
    }
  }, [input, t]);

  const handleClearChat = () => {
    Alert.alert(t({ en: 'Start new session?', zh: '开始新会话？' }), t({ en: 'Chat history will be cleared.', zh: '当前聊天记录将被清空。' }), [
      { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
      {
        text: t({ en: 'New Session', zh: '新会话' }),
        style: 'destructive',
        onPress: () => {
          streamAbortRef.current?.abort();
          sessionIdRef.current = `session-${Date.now()}`;
          try { mmkv.delete(storageKey); } catch {}
          try { mmkv.delete(draftStorageKey); } catch {}
          setInput('');
          setMessages([{
            id: 'welcome',
            role: 'assistant',
            content: agentGreeting(instanceName, t),
            createdAt: Date.now(),
          }]);
          // Update multi-session tracking
          const newSession: ChatSession = { id: sessionIdRef.current, label: t({ en: 'New Chat', zh: '新对话' }), createdAt: Date.now() };
          setChatSessions((prev) => {
            const updated = [newSession, ...prev].slice(0, MAX_SESSIONS);
            saveSessions(instanceId, updated);
            return updated;
          });
          setActiveSessionId(sessionIdRef.current);
        },
      },
    ]);
  };

  // Multi-session: switch to a different session
  const handleSessionSelect = useCallback((sid: string) => {
    if (sid === activeSessionId) return;
    // Save current messages
    try {
      const currentKey = `chat_hist_${instanceId}_${activeSessionId}`;
      mmkv.set(currentKey, JSON.stringify(messages.filter(m => !m.streaming)));
    } catch {}
    // Switch
    streamAbortRef.current?.abort();
    sessionIdRef.current = sid;
    setActiveSessionId(sid);
    // Load messages for new session
    try {
      const newKey = `chat_hist_${instanceId}_${sid}`;
      const raw = mmkv.getString(newKey);
      if (raw) {
        setMessages(JSON.parse(raw));
      } else {
        setMessages([{
          id: 'welcome',
          role: 'assistant',
          content: agentGreeting(instanceName, t),
          createdAt: Date.now(),
        }]);
      }
    } catch {
      setMessages([]);
    }
    setInput('');
  }, [activeSessionId, instanceId, instanceName, messages, t]);

  // Multi-session: create new session
  const handleSessionNew = useCallback(() => {
    if (chatSessions.length >= MAX_SESSIONS) return;
    // Save current messages first
    try {
      const currentKey = `chat_hist_${instanceId}_${activeSessionId}`;
      mmkv.set(currentKey, JSON.stringify(messages.filter(m => !m.streaming)));
    } catch {}
    const newId = `session-${Date.now()}`;
    const newSession: ChatSession = { id: newId, label: t({ en: 'New Chat', zh: '新对话' }), createdAt: Date.now() };
    streamAbortRef.current?.abort();
    sessionIdRef.current = newId;
    setActiveSessionId(newId);
    setChatSessions((prev) => {
      const updated = [newSession, ...prev].slice(0, MAX_SESSIONS);
      saveSessions(instanceId, updated);
      return updated;
    });
    setMessages([{
      id: 'welcome',
      role: 'assistant',
      content: agentGreeting(instanceName, t),
      createdAt: Date.now(),
    }]);
    setInput('');
  }, [activeSessionId, chatSessions.length, instanceId, instanceName, messages, t]);

  // Multi-session: close a session
  const handleSessionClose = useCallback((sid: string) => {
    setChatSessions((prev) => {
      const updated = prev.filter(s => s.id !== sid);
      if (updated.length === 0) return prev; // Don't close last session
      saveSessions(instanceId, updated);
      // If we closed the active session, switch to the first remaining one
      if (sid === activeSessionId) {
        const nextSession = updated[0];
        sessionIdRef.current = nextSession.id;
        setActiveSessionId(nextSession.id);
        try {
          const key = `chat_hist_${instanceId}_${nextSession.id}`;
          const raw = mmkv.getString(key);
          if (raw) setMessages(JSON.parse(raw));
        } catch {}
      }
      return updated;
    });
    // Clean up stored messages for closed session
    try { mmkv.delete(`chat_hist_${instanceId}_${sid}`); } catch {}
  }, [activeSessionId, instanceId]);

  const handleQuoteMessage = useCallback((msg: Message) => {
    setQuotedMessage(msg);
    const snippet = msg.content?.slice(0, 60)?.replace(/\n/g, ' ') || '';
    setInput((prev) => prev ? prev : `> ${snippet}…\n`);
    void runSelectionHaptic();
  }, []);

  const handleExportNote = useCallback((msg: Message) => {
    const text = getCopyableMessageText(msg);
    if (text) {
      DeviceBridgingService.writeClipboard(text);
      Alert.alert(t({ en: 'Saved', zh: '已保存' }), t({ en: 'Message copied — paste into Notes.', zh: '消息已复制，可粘贴到笔记。' }));
    }
  }, [t]);

  const handlePreviewImage = useCallback((uri: string) => {
    setPreviewImageUri(uri);
  }, []);

  // T-30: the newest finished assistant answer that is a Plan-mode plan (same rule as the list text, readablePlanText).
  const latestPlanMessageId = useMemo(() => {
    if (!MOBILE_PLAN_DECISION_ENABLED) return null;
    return latestPlanMessageIdOf(messages);
  }, [messages]);
  const renderMessage = useCallback(({ item }: { item: Message }) => {
    return (
      <View>
        <MessageBubble
          item={item}
          onSpeak={handleSpeakMessage}
          onStopSpeaking={stopSpeaking}
          speakingMessageId={speakingMessageId}
          onPreviewImage={handlePreviewImage}
          onQuoteMessage={handleQuoteMessage}
          onExportNote={handleExportNote}
        />
        {/* The cards under this message (chat/MessageCards.tsx). */}
        <MessageCards
          item={item}
          latestPlanMessageId={latestPlanMessageId}
          sessionIdRef={sessionIdRef}
          signedInUserId={signedInUserId}
          handleSendRef={handleSendRef}
        />
      </View>
    );
  }, [handleExportNote, handlePreviewImage, handleQuoteMessage, handleSpeakMessage, speakingMessageId, stopSpeaking, latestPlanMessageId, signedInUserId]);

  // Sprint 2: Auto-provision — when no agent instance exists, show friendly welcome
  const handleAutoProvision = useCallback(async () => {
    if (provisioning || !signedIn) return;
    setProvisioning(true);
    setProvisionFailed(false);
    try {
      // F-6 (C-15): a request left hanging when the network went spun for 40 s and more; now it gives up in time.
      const instance: any = await withRequestDeadline(() => apiFetch<{ instance: any }>('/openclaw/auto-provision', { method: 'POST' }))
        .then((result) => result?.instance ?? null)
        .catch((error: unknown) => {
          // An earlier request reached the server and lost only its answer: one cloud instance each, so this one is
          // refused, and the instance already there is the one that was asked for.
          if (isNetworkFailure(error)) throw error;
          return findOwnCloudInstance();
        });
      if (instance) {
        const newInstance = mapRawInstance(instance, {
          name: instance.name || 'My Agent',
          instanceUrl: instance.instanceUrl || '',
          deployType: (instance.deployType || 'cloud') as 'cloud' | 'local' | 'server' | 'existing',
        });
        useAuthStore.getState().addInstance(newInstance);
        useAuthStore.getState().setActiveInstance(newInstance.id);
        void refreshResolvedModel(newInstance.id);
        useAuthStore.getState().setOnboardingComplete();
        // If triggered by voice activation, go straight to chat with voice mode
        if (voiceModeRequested) {
          navigation.replace('AgentChat', {
            instanceId: newInstance.id,
            instanceName: newInstance.name,
            voiceMode: true,
            duplexMode: true,
          });
        }
        // Otherwise this page turns into the chat by itself: the store now has an active instance.
      } else {
        setProvisionFailed(true);
      }
    } catch {
      setProvisionFailed(true);
    } finally {
      setProvisioning(false);
    }
  }, [provisioning, signedIn, navigation, voiceModeRequested]);

  // Auto-trigger provisioning when arriving from floating ball voice activation
  // (once: after a failure the page says so and the person taps to try again).
  useEffect(() => {
    if (!activeInstance && !instanceId && voiceModeRequested && !provisioning && !provisionFailed) {
      void handleAutoProvision();
    }
  }, [activeInstance, instanceId, voiceModeRequested, provisioning, provisionFailed, handleAutoProvision]);

  // Production QA 12-06 (issue 5): an account that already has an Agent (made on the web) skips 「立即开始」: the hosted
  // instance is set up by itself, once per screen; without an Agent, or after a failure, the page stays as it was.
  const existingAgentCheckedRef = useRef(false);
  const autoProvisionRef = useRef(handleAutoProvision);
  autoProvisionRef.current = handleAutoProvision;
  useEffect(() => {
    // The voice path above provisions by itself.
    if (activeInstance || instanceId || !signedIn || voiceModeRequested || provisioning || provisionFailed || existingAgentCheckedRef.current) return;
    existingAgentCheckedRef.current = true;
    void hasOwnAgentAccount().then((hasAgent) => {
      if (hasAgent && !useAuthStore.getState().activeInstance) void autoProvisionRef.current();
    });
  }, [activeInstance, instanceId, signedIn, voiceModeRequested, provisioning, provisionFailed]);

  // Sprint 1+2: No-instance welcome screen
  if (!activeInstance && !instanceId) {
    return (
      <SafeAreaView style={styles.welcomeContainer}>
        <View style={styles.welcomeContent}>
          <Text style={styles.welcomeEmoji}>{'🤖'}</Text>
          <Text style={styles.welcomeTitle}>{t({ en: 'Hi, I\'m your AI Agent!', zh: '你好，我是你的 AI 智能体！' })}</Text>
          <Text style={styles.welcomeSubtitle}>
            {signedIn
              ? t({ en: 'Let me set up everything for you. One tap and we can start chatting.', zh: '让我帮你准备好一切，一键即可开始对话。' })
              : t({ en: 'Sign in, and one tap sets everything up so we can start chatting.', zh: '登录后，一键帮你准备好，就能开始对话。' })}
          </Text>
          <TouchableOpacity
            style={styles.welcomeBtn}
            onPress={signedIn ? handleAutoProvision : openSignIn}
            disabled={provisioning}
            accessibilityRole="button"
            testID="agent-chat-welcome-start"
          >
            {provisioning ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.welcomeBtnText}>{signedIn ? t({ en: 'Get Started', zh: '立即开始' }) : t({ en: 'Sign in', zh: '登录' })}</Text>
            )}
          </TouchableOpacity>
          {provisionFailed ? (
            <Text style={styles.welcomeSecondaryText} testID="agent-chat-welcome-failed">
              {t({ en: 'It could not be set up just now. Please try again.', zh: '暂时没准备好，请再试一次。' })}
            </Text>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ChatKeyboardShell testID="agent-chat-screen" style={styles.container}>
      {/* Simplified Chat toolbar */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bgCard }}>
        <View style={styles.chatBar}>
          {/* An empty slot the size of the gear keeps the title centred; the ☰ that was here opened the retired
              drawer (M-10). The gear gets 4 px of touch margin on each side (44 px) and a spoken name (T7 r1). */}
          <View style={styles.chatBarSpacer} />
          <Text style={styles.chatBarTitle} numberOfLines={1}>🤖 {agentTitleName(instanceName, t)}</Text>
          <TouchableOpacity
            testID="agent-chat-settings-button"
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Chat settings', zh: '对话设置' })}
            hitSlop={CHAT_BAR_HIT_SLOP}
            onPress={() => setShowSettingsSheet(true)}
            style={styles.chatBarGearBtn}
          >
            <Text style={styles.chatBarGearIcon}>⚙️</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Multi-session tabs */}
      <ChatSessionTabs
        instanceId={instanceId}
        sessions={chatSessions}
        activeSessionId={activeSessionId}
        onSelect={handleSessionSelect}
        onNew={handleSessionNew}
        onClose={handleSessionClose}
        t={t}
      />

      {/* Quick model switch bar */}
      <TouchableOpacity
        accessibilityLabel="quick-model-switch"
        onPress={() => setShowModelPicker(true)}
        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 5, backgroundColor: colors.bgCard, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}
      >
        <Text style={{ color: isLocalModelSelected ? '#f59e0b' : colors.accent, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
          {isLocalModelSelected ? '📱 ' : '☁️ '}
          {chatBarModelLabel}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginLeft: 4 }}>{'▾'}</Text>
      </TouchableOpacity>

      {loadingHistory && (
        <View style={styles.historyLoader}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={styles.historyLoaderText}>{t({ en: 'Loading history…', zh: '正在加载历史记录…' })}</Text>
        </View>
      )}

      <DesktopDiscoveryBanner
        sessionId={sessionIdRef.current}
        agentId={activeInstance?.metadata?.agentAccountId || instanceId}
        instanceName={instanceName}
        messages={(allMessagesRef.current.length > 0 ? allMessagesRef.current : messages)
          .filter((message) => message.role === 'user' || message.role === 'assistant')
          .slice(-10) as any}
      />

      {isOffline && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f59e0b', paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>
            {t({ en: 'Offline — messages will be sent when reconnected', zh: '离线模式 — 恢复连接后自动发送' })}
          </Text>
        </View>
      )}

      {!!remoteClipboard?.text && (
        <View style={styles.remoteClipboardBanner}>
          <View style={styles.remoteClipboardTextWrap}>
            <Text style={styles.remoteClipboardTitle}>
              {t({ en: 'Desktop clipboard available', zh: '检测到桌面剪贴板' })}
            </Text>
            <Text style={styles.remoteClipboardSubtitle} numberOfLines={2}>
              {remoteClipboard.text}
            </Text>
          </View>
          <View style={styles.remoteClipboardActions}>
            <TouchableOpacity style={styles.remoteClipboardActionBtn} onPress={handleInsertDesktopClipboard}>
              <Text style={styles.remoteClipboardActionText}>{t({ en: 'Insert', zh: '插入' })}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.remoteClipboardActionBtn} onPress={handleCopyDesktopClipboard}>
              <Text style={styles.remoteClipboardActionText}>{t({ en: 'Copy', zh: '复制' })}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <ChatMessageList
        flatListRef={flatListRef}
        messages={messages}
        renderMessage={renderMessage}
        scrollToBottom={scrollToBottom}
        listHeightRef={listHeightRef}
        isNearBottomRef={isNearBottomRef}
        PAGE_SIZE={PAGE_SIZE}
        loadOlderMessages={loadOlderMessages}
        allMessagesRef={allMessagesRef}
      />

      {voiceMode && (
        <ChatVoiceStatus
          voiceInteractionMode={voiceInteractionMode}
          duplexMode={duplexMode}
          voicePhase={voicePhase}
          duplexSessionConnected={duplexSessionConnected}
          liveSpeechPermissionState={liveSpeechPermissionState}
          agentVoiceId={agentVoiceId}
          duplexUsesRealtimeChannel={duplexUsesRealtimeChannel}
          realtimeConnected={realtimeConnected}
          localVoicePlan={localVoicePlan}
          transcriptPreview={transcriptPreview}
          liveListening={liveListening}
          liveVoiceVolume={liveVoiceVolume}
          shouldShowVoiceQuickGuide={shouldShowVoiceQuickGuide}
          setShowSettingsSheet={setShowSettingsSheet}
        />
      )}

      {/* Floating glassmorphism input bar */}
      <BlurView intensity={40} tint="dark" style={sf.floatingInputWrap}>
        {/* Quoted message chip */}
        {quotedMessage && (
          <View style={sf.quoteChip}>
            <Text style={sf.quoteChipText} numberOfLines={1}>
              💬 {quotedMessage.content?.slice(0, 50)?.replace(/\n/g, ' ')}…
            </Text>
            <TouchableOpacity onPress={() => { setQuotedMessage(null); setInput(''); }}>
              <Text style={sf.quoteChipClose}>✕</Text>
            </TouchableOpacity>
          </View>
        )}
        {!!pendingAttachments.length && (
          <PendingAttachmentRow pendingAttachments={pendingAttachments} removePendingAttachment={removePendingAttachment} />
        )}
      {/* Attachment toolbar — slides above input */}
      {showAttachToolbar && (
        <AttachToolbar
          handleAttachCamera={handleAttachCamera}
          handleAttachAlbum={handleAttachAlbum}
          handleAttachFile={handleAttachFile}
          handleDeviceGPS={handleDeviceGPS}
        />
      )}

      {/* Execution mode selector — tri-tier router (local / auto / cloud). T7 r1 (10-16): in 入门 (the default interface
          mode) with the default 自动 tier it stays out of the composer; plain words, no emoji. */}
      {chatExecutionModeVisible(uiComplexity, executionMode) ? (
      <View style={executionModeStyles.row} testID="chat-execution-mode">
        <Text style={executionModeStyles.label}>{t({ en: 'Runs on', zh: '在哪里运行' })}</Text>
        {(['local-only', 'auto', 'cloud-only'] as const).map((mode) => {
          const active = executionMode === mode;
          const label =
            mode === 'local-only'
              ? t({ en: 'This phone', zh: '本机' })
              : mode === 'cloud-only'
              ? t({ en: 'Cloud', zh: '云端' })
              : t({ en: 'Auto', zh: '自动' });
          return (
            <TouchableOpacity
              key={mode}
              onPress={() => setExecutionMode(mode)}
              style={[executionModeStyles.chip, active && executionModeStyles.chipActive]}
              accessibilityLabel={`execution-mode-${mode}`}
            >
              <Text style={[executionModeStyles.chipText, active && executionModeStyles.chipTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      ) : null}

      <View style={styles.inputRow}>
        {voiceMode ? (
          <ChatVoiceTalkButton
            duplexMode={duplexMode}
            duplexSessionConnected={duplexSessionConnected}
            voicePhase={voicePhase}
            liveListening={liveListening}
            duplexUsesRealtimeChannel={duplexUsesRealtimeChannel}
            sendRealtimeInterrupt={sendRealtimeInterrupt}
            setDuplexMode={setDuplexMode}
            realtimeConnected={realtimeConnected}
            isRecording={isRecording}
            handleVoicePressIn={handleVoicePressIn}
            handleVoicePressOut={handleVoicePressOut}
          />
        ) : (
          /* Text mode */
          <TextInput
            testID="chat-text-input"
            accessibilityLabel="chat-text-input"
            style={styles.input}
            placeholder={t({ en: `Message ${agentTitleName(instanceName, t)}...`, zh: `给 ${agentTitleName(instanceName, t)} 发消息…` })}
            placeholderTextColor={colors.textMuted}
            value={input}
            onChangeText={setInput}
            onFocus={() => setShowAttachToolbar(false)}
            multiline
            maxLength={2000}
            returnKeyType="send"
            onSubmitEditing={() => handleSend()}
          />
        )}

        {/* Attach button — always visible (both voice & text mode) */}
        <TouchableOpacity
          style={[styles.attachBtn, (sending || uploadingAttachment) && styles.sendBtnDisabled]}
          onPress={handleAttachmentAction}
          disabled={sending || uploadingAttachment}
        >
          {uploadingAttachment ? (
            <ActivityIndicator size="small" color={colors.textPrimary} />
          ) : (
            <Text style={styles.attachBtnIcon}>{showAttachToolbar ? '✕' : '+'}</Text>
          )}
        </TouchableOpacity>

        {/* Right: Stop (while a text reply is on its way, C-120 A5-49), Send (when has text) or Mic toggle (when empty) */}
        {sending && !uploadingAttachment && !voiceMode ? (
          <TouchableOpacity
            testID="chat-stop-button"
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Stop the reply', zh: '停止回复' })}
            style={styles.sendBtn}
            onPress={() => stopCurrentResponse(true, { en: 'Reply stopped.', zh: '已停止回复。' })}
          >
            <Text style={styles.sendIcon}>⏹</Text>
          </TouchableOpacity>
        ) : (input.trim().length > 0 || pendingAttachments.length > 0) && !voiceMode ? (
          <TouchableOpacity
            testID="chat-send-button"
            accessibilityLabel="chat-send-button"
            style={[styles.sendBtn, (sending || uploadingAttachment) && styles.sendBtnDisabled]}
            onPress={() => handleSend()}
            disabled={sending || uploadingAttachment}
          >
            {sending || uploadingAttachment ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.sendIcon}>⬆</Text>
            )}
          </TouchableOpacity>
        ) : !voiceMode ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity
              testID="chat-realtime-voice-btn"
              accessibilityLabel="chat-realtime-voice-btn"
              style={styles.modeToggleBtn}
              onPress={() => {
                if (!liveVoiceAvailable) {
                  Alert.alert(
                    t({ en: 'Live Voice Unavailable', zh: '连续语音不可用' }),
                    t({ en: 'This build does not have native live speech recognition available yet.', zh: '当前构建暂未提供原生实时语音识别能力。' }),
                  );
                  return;
                }
                setVoiceMode(true);
                setDuplexMode(true);
                setShowAttachToolbar(false);
              }}
            >
              <Text style={styles.modeToggleIcon}>📞</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="chat-voice-mode-toggle"
              accessibilityLabel={`chat-voice-mode-toggle:text`}
              style={styles.modeToggleBtn}
              onPress={() => { setVoiceMode(true); setShowAttachToolbar(false); }}
            >
              <Text style={styles.modeToggleIcon}>🎤</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            testID="chat-voice-mode-toggle"
            accessibilityLabel={`chat-voice-mode-toggle:voice`}
            style={styles.modeToggleBtn}
            onPress={() => { setVoiceMode(false); setShowAttachToolbar(false); }}
          >
            <Text style={styles.modeToggleIcon}>⌨️</Text>
          </TouchableOpacity>
        )}

      </View>
      </BlurView>

      {/* Voice onboarding tooltip */}
      <VoiceOnboardingTooltip
        visible={voiceMode}
        voiceInteractionMode={voiceInteractionMode}
        duplexMode={duplexMode}
        t={t}
      />

      <ChatCameraModal
        showCameraModal={showCameraModal}
        capturingPhoto={capturingPhoto}
        setShowCameraModal={setShowCameraModal}
        cameraPermission={cameraPermission}
        cameraRef={cameraRef}
        handleAttachAlbum={handleAttachAlbum}
        handleCaptureCameraPhoto={handleCaptureCameraPhoto}
      />

      {/* Image preview modal */}
      <ImagePreviewModal previewImageUri={previewImageUri} setPreviewImageUri={setPreviewImageUri} />



      {/* Settings Bottom Sheet — replaces cluttered chatBar controls (chat/ChatSettingsSheet.tsx) */}
      <ChatSettingsSheet
        showSettingsSheet={showSettingsSheet}
        setShowSettingsSheet={setShowSettingsSheet}
        liveVoiceAvailable={liveVoiceAvailable}
        duplexMode={duplexMode}
        setDuplexMode={setDuplexMode}
        preferOnDeviceVoice={preferOnDeviceVoice}
        setPreferOnDeviceVoice={setPreferOnDeviceVoice}
        autoSpeak={autoSpeak}
        setAutoSpeak={setAutoSpeak}
        isSpeaking={isSpeaking}
        stopSpeaking={stopSpeaking}
        speechRate={speechRate}
        setSpeechRate={setSpeechRate}
        agentVoiceId={agentVoiceId}
        setAgentVoiceId={setAgentVoiceId}
        setShowModelPicker={setShowModelPicker}
        chatBarModelLabel={chatBarModelLabel}
        used={used}
        total={total}
        handleClearChat={handleClearChat}
        setShowDiagnostics={setShowDiagnostics}
      />

      {/* Model picker — unified catalog sheet with search + provider-tier grouping (chat/ChatModelPicker.tsx). */}
      <ChatModelPicker
        showModelPicker={showModelPicker}
        setShowModelPicker={setShowModelPicker}
        effectiveModelId={effectiveModelId}
        modelListLine={modelListLine}
        availableModels={availableModels}
        setSelectedModel={setSelectedModel}
        setResolvedModelLabel={setResolvedModelLabel}
        instanceId={instanceId}
        activeInstance={activeInstance}
        updateInstance={updateInstance}
      />

      {/* Voice diagnostics modal */}
      <VoiceDiagnosticsModal showDiagnostics={showDiagnostics} setShowDiagnostics={setShowDiagnostics} />
    </ChatKeyboardShell>
  );
}

// ─── Spatial Flow Styles ────────────────────────────────────────────────────
const sf = themedStyles(() => StyleSheet.create({

  // ── Floating input ──
  floatingInputWrap: {
    borderTopWidth: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
    backgroundColor: colors.bgSecondary + 'CC',
  },
  quoteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary + '15',
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    gap: 6,
  },
  quoteChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    flex: 1,
  },
  quoteChipClose: {
    fontSize: 14,
    color: colors.textMuted,
    paddingLeft: 4,
  },
}));

const executionModeStyles = themedStyles(() => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 2,
    gap: 6,
  },
  label: { color: colors.textMuted, fontSize: 11, marginRight: 2 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipText: { color: colors.textMuted, fontSize: 11 },
  chipTextActive: { color: colors.onAccent, fontWeight: '600' },
}));

const styles = themedStyles(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  chatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.bgCard,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 12,
  },
  chatBarTitle: { color: colors.textPrimary, fontWeight: '700', fontSize: 16, flex: 1, textAlign: 'center' },
  chatBarSpacer: { width: 36, height: 36 },
  chatBarGearBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chatBarGearIcon: { fontSize: 18 },
  chatBarCallBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chatBarCallBtnActive: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  chatBarCallIcon: { fontSize: 16 },
  chatBarCallIconActive: { fontSize: 16 },
  chatBarBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.bgSecondary },
  chatBarBtnText: { color: colors.textMuted, fontSize: 12 },
  // Welcome screen (no instance)
  welcomeContainer: { flex: 1, backgroundColor: colors.bgPrimary },
  welcomeContent: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  welcomeEmoji: { fontSize: 72, marginBottom: 20 },
  welcomeTitle: { color: colors.textPrimary, fontSize: 24, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  welcomeSubtitle: { color: colors.textSecondary, fontSize: 15, textAlign: 'center', lineHeight: 22, marginBottom: 32 },
  welcomeBtn: {
    width: '100%', height: 52, borderRadius: 26,
    backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  welcomeBtnText: { color: colors.onAccent, fontSize: 17, fontWeight: '700' },
  welcomeSecondaryText: { color: colors.textMuted, fontSize: 14 },
  historyLoader: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, justifyContent: 'center' },
  historyLoaderText: { color: colors.textMuted, fontSize: 13 },
  remoteClipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  remoteClipboardTextWrap: { flex: 1, minWidth: 0 },
  remoteClipboardTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  remoteClipboardSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  remoteClipboardActions: { flexDirection: 'row', gap: 8 },
  remoteClipboardActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  remoteClipboardActionText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '85%' },
  msgRowUser: { alignSelf: 'flex-end', flexDirection: 'row-reverse' },
  avatarBot: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  avatarBotText: { fontSize: 16 },
  bubble: {
    flexDirection: 'column',
    borderRadius: 18,
    padding: 12,
    maxWidth: '100%',
  },
  bubbleUser: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleBot: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleError: { borderColor: colors.error, backgroundColor: colors.error + '15' },
  bubbleText: { color: colors.textPrimary, fontSize: 15, lineHeight: 22 },
  bubbleTextUser: { color: colors.onAccent },
  bubbleTextPending: { opacity: 0.72 },
  bubbleActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  copyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.bgSecondary,
  },
  copyBtnText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  inputArea: {
    // Legacy — now uses sf.floatingInputWrap via BlurView
    backgroundColor: 'transparent',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    gap: 10,
  },
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attachBtnIcon: { fontSize: 18, color: colors.textPrimary, fontWeight: '600' },
  utilityBtn: {
    minWidth: 54,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  utilityBtnText: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  input: {
    flex: 1,
    backgroundColor: colors.bgCard + '80',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 15,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: colors.border + '60',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  sendIcon: { color: '#fff', fontSize: 20, fontWeight: '700' },
  deviceBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  deviceIcon: { color: colors.textPrimary, fontSize: 22, fontWeight: '400', marginTop: -2 },
  modeToggleBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: colors.bgCard,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.border,
  },
  modeToggleIcon: { fontSize: 18 },
  voiceCallBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  voiceCallBtnActive: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  voiceCallIcon: { fontSize: 20 },
  voiceCallIconActive: { fontSize: 20 },
  tokenBar: {
    height: 18, backgroundColor: colors.bgSecondary,
    flexDirection: 'row', alignItems: 'center', overflow: 'hidden', position: 'relative',
  },
  tokenBarFill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.35 },
  tokenBarLabel: { fontSize: 10, color: colors.textMuted, paddingHorizontal: 8, zIndex: 1 },
  modelBtn: {
    paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8,
    backgroundColor: colors.bgSecondary, borderWidth: 1, borderColor: colors.border,
    maxWidth: 140,
  },
  modelBtnText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
  modelSheetSubtitle: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginBottom: 12 },
  modelOption: {
    paddingVertical: 12, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  modelOptionActive: { backgroundColor: colors.bgSecondary },
  modelOptionDisabled: { opacity: 0.5 },
  modelOptionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  modelOptionIcon: { fontSize: 22 },
  modelOptionInfo: { flex: 1 },
  modelOptionLabel: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  modelOptionProvider: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  modelOptionCheck: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  modelBadge: { backgroundColor: colors.accent + '20', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  modelBadgeText: { color: colors.accent, fontSize: 10, fontWeight: '700' },
  thoughtContainer: { marginBottom: 6 },
  thoughtCapsule: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.accent + '12', borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  thoughtCapsuleText: { fontSize: 12, fontWeight: '500', color: colors.textSecondary, flex: 1 },
  thoughtHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  thoughtHeaderText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  thoughtList: { marginTop: 6, gap: 4 },
  thoughtItemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  thoughtIcon: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  thoughtItemText: { fontSize: 12, color: colors.textMuted, flex: 1, lineHeight: 16 },
  attachmentList: { marginTop: 8, gap: 8 },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attachmentImage: { width: 52, height: 52, borderRadius: 10 },
  attachmentFileIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentFileIcon: { fontSize: 22 },
  attachmentMeta: { flex: 1, minWidth: 0 },
  attachmentName: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  attachmentSub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
}));
