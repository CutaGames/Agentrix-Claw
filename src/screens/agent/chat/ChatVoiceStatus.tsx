// O-33 (m154 debt3a): the voice status bar and the voice quick guide above the chat input, moved verbatim from
// AgentChatScreen.tsx (shown while voice mode is on; the screen keeps that condition). Props carry the screen's names.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import type { planLocalVoiceCapabilitySplit } from '../../../services/localVoiceCapabilityPlanner.service';

export function ChatVoiceStatus({
  voiceInteractionMode,
  duplexMode,
  voicePhase,
  duplexSessionConnected,
  liveSpeechPermissionState,
  agentVoiceId,
  duplexUsesRealtimeChannel,
  realtimeConnected,
  localVoicePlan,
  transcriptPreview,
  liveListening,
  liveVoiceVolume,
  shouldShowVoiceQuickGuide,
  setShowSettingsSheet,
}: {
  voiceInteractionMode: 'hold' | 'tap';
  duplexMode: boolean;
  voicePhase: 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking';
  duplexSessionConnected: boolean;
  liveSpeechPermissionState: string;
  agentVoiceId: string | null;
  duplexUsesRealtimeChannel: boolean;
  realtimeConnected: boolean;
  localVoicePlan: ReturnType<typeof planLocalVoiceCapabilitySplit>;
  transcriptPreview: string;
  liveListening: boolean;
  liveVoiceVolume: number;
  shouldShowVoiceQuickGuide: boolean;
  setShowSettingsSheet: (visible: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <View testID="voice-status-bar" accessibilityLabel="voice-status-bar" style={styles.voiceStatusBar}>
        <View
          testID="voice-session-state"
          accessibilityLabel={`voice-session-state:${voiceInteractionMode}:${duplexMode ? 'duplex' : 'basic'}:${voicePhase}:${duplexSessionConnected ? 'connected' : 'disconnected'}`}
          style={styles.e2eHiddenMarker}
        />
        <View
          testID="voice-permission-state"
          accessibilityLabel={`voice-permission-state:${liveSpeechPermissionState}`}
          style={styles.e2eHiddenMarker}
        />
        <View
          testID="chat-selected-voice"
          accessibilityLabel={`chat-selected-voice:${agentVoiceId || 'alloy'}`}
          style={styles.e2eHiddenMarker}
        />
        <Text style={styles.voiceStatusDots}>...</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.voiceStatusText}>
              {voicePhase === 'idle' && (duplexMode
                ? (duplexUsesRealtimeChannel
                  ? (realtimeConnected
                    ? t({ en: 'Realtime duplex is ready. Just speak naturally; no need to hold the button.', zh: '实时双工已就绪，直接说话即可，无需再按住按钮。' })
                    : t({ en: 'Voice session is ready. Listening will start automatically.', zh: '语音会话已就绪，正在连接实时通道并自动开始聆听。' }))
                  : (localVoicePlan.localAudioInputReady
                    ? t({ en: 'Live local voice is ready. Supported short turns can stay on-device; unsupported turns are blocked instead of silently switching to the cloud.', zh: '连续本地语音已就绪。受支持的简短轮次会留在端侧；不支持的轮次会被直接拦截，不会再偷偷切到云端。' })
                    : t({ en: 'Live voice is ready for the local text path. Unsupported multimodal turns will be blocked instead of silently switching to the cloud.', zh: '连续语音已就绪，可用于本地文本链路。不支持的多模态轮次会被直接拦截，不会再偷偷切到云端。' })))
                : t({ en: 'Voice panel is open. Tap and hold or switch to live mode to start talking.', zh: '语音面板已打开。按住说话，或切到实时模式开始对话。' }))}
              {voicePhase === 'recording' && (voiceInteractionMode === 'tap'
                ? duplexMode
                  ? (duplexUsesRealtimeChannel
                    ? t({ en: 'Realtime listening… pause briefly to send', zh: '实时聆听中… 稍停即发送' })
                    : t({ en: 'Live listening… pause briefly to send', zh: '连续聆听中… 稍停即发送' }))
                  : t({ en: 'Listening… tap again to send', zh: '正在聆听… 再点一次发送' })
                : t({ en: 'Listening… release to send', zh: '正在聆听… 松开发送' }))}
            {voicePhase === 'transcribing' && t({ en: 'Transcribing your voice…', zh: '正在转写你的语音…' })}
            {voicePhase === 'thinking' && t({ en: 'Agent is preparing a reply…', zh: '智能体正在准备回复…' })}
              {voicePhase === 'speaking' && (voiceInteractionMode === 'tap'
                ? t({ en: 'Agent is speaking… just speak to interrupt immediately', zh: '智能体正在说话… 你直接开口即可立刻打断' })
                : t({ en: 'Agent is speaking… press and hold to interrupt', zh: '智能体正在播报… 按住即可打断' }))}
          </Text>
          {!!transcriptPreview && (voicePhase === 'transcribing' || voicePhase === 'thinking') && (
            <Text style={styles.voiceTranscriptPreview} numberOfLines={2}>
              {transcriptPreview}
            </Text>
          )}
          {liveSpeechPermissionState === 'denied' && (
            <Text style={styles.voiceTranscriptPreview}>
              {t({ en: 'Microphone permission is blocked. Re-enable it to resume live voice.', zh: '麦克风权限被拒绝，恢复权限后才能继续实时语音。' })}
            </Text>
          )}
          {duplexMode && liveListening && (
            <Text style={styles.voiceTranscriptPreview} numberOfLines={1}>
              {t({ en: `Input level ${Math.max(0, liveVoiceVolume).toFixed(1)}`, zh: `输入音量 ${Math.max(0, liveVoiceVolume).toFixed(1)}` })}
            </Text>
          )}
        </View>
      </View>

      {shouldShowVoiceQuickGuide && (
        <View style={styles.voiceQuickGuideCard}>
          <Text style={styles.voiceQuickGuideTitle}>
            {t({ en: 'Voice Quick Start', zh: '语音快速开始' })}
          </Text>
          <Text style={styles.voiceQuickGuideText}>
            {t({ en: '1. From the home screen, say your wake phrase or tap the floating ball once.', zh: '1. 在首页直接说唤醒词，或点一次悬浮球进入语音。' })}
          </Text>
          <Text style={styles.voiceQuickGuideText}>
            {t({ en: '2. In live mode, speak naturally. If the mic is blocked, re-enable microphone and speech permissions.', zh: '2. 进入实时模式后直接自然说话。如果麦克风被拦截，请恢复麦克风和语音识别权限。' })}
          </Text>
          <Text style={styles.voiceQuickGuideText}>
            {t({ en: '3. Use the gear in the top-right corner to change wake phrase, voice persona, and playback behavior.', zh: '3. 右上角齿轮可以修改唤醒词、智能体音色和播报行为。' })}
          </Text>
          <View style={styles.voiceQuickGuideActions}>
            {liveSpeechPermissionState === 'denied' && (
              <TouchableOpacity style={styles.voiceQuickGuideActionBtn} onPress={() => Linking.openSettings().catch(() => {})}>
                <Text style={styles.voiceQuickGuideActionText}>{t({ en: 'Open System Settings', zh: '打开系统设置' })}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.voiceQuickGuideActionBtn} onPress={() => setShowSettingsSheet(true)}>
              <Text style={styles.voiceQuickGuideActionText}>{t({ en: 'Open Voice Settings', zh: '打开语音设置' })}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  e2eHiddenMarker: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  voiceStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  voiceStatusDots: { color: colors.accent, fontSize: 18, fontWeight: '700', lineHeight: 18 },
  voiceStatusText: { color: colors.textMuted, fontSize: 13, flex: 1 },
  voiceTranscriptPreview: { color: colors.textPrimary, fontSize: 12, marginTop: 4, lineHeight: 18 },
  voiceQuickGuideCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  voiceQuickGuideTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  voiceQuickGuideText: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: 4,
  },
  voiceQuickGuideActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  voiceQuickGuideActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  voiceQuickGuideActionText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
}));
