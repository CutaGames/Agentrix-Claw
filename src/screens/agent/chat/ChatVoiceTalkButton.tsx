// O-33 (m154 debt3a): the voice button in the chat input row (live call status, connecting, hold to talk), moved
// verbatim from AgentChatScreen.tsx (shown in voice mode; the screen keeps that condition and the text input).
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import { runImpactHaptic } from './chatShared';

export function ChatVoiceTalkButton({
  duplexMode,
  duplexSessionConnected,
  voicePhase,
  liveListening,
  duplexUsesRealtimeChannel,
  sendRealtimeInterrupt,
  setDuplexMode,
  realtimeConnected,
  isRecording,
  handleVoicePressIn,
  handleVoicePressOut,
}: {
  duplexMode: boolean;
  duplexSessionConnected: boolean;
  voicePhase: 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking';
  liveListening: boolean;
  duplexUsesRealtimeChannel: boolean;
  sendRealtimeInterrupt: () => void;
  setDuplexMode: (on: boolean) => void;
  realtimeConnected: boolean;
  isRecording: boolean;
  handleVoicePressIn: () => void;
  handleVoicePressOut: () => void;
}) {
  const { t } = useI18n();
  return (
    duplexMode && duplexSessionConnected ? (
      /* Active duplex voice session — status display */
      <TouchableOpacity
        testID="chat-voice-action-button"
        accessibilityLabel={`chat-voice-action-button:call:${voicePhase}:${liveListening ? 'live' : 'idle'}`}
        style={[styles.holdTalkBtn, styles.holdTalkBtnCall]}
        onPress={() => {
          if (duplexUsesRealtimeChannel && liveListening) sendRealtimeInterrupt();
          setDuplexMode(false);
        }}
        activeOpacity={0.85}
      >
        <Text style={styles.holdTalkText}>
          {liveListening
            ? t({ en: '🎙  Listening…', zh: '🎙  聆听中…' })
            : voicePhase === 'thinking'
            ? t({ en: '💭  Thinking…', zh: '💭  思考中…' })
            : voicePhase === 'speaking'
            ? t({ en: '🔊  Speaking…', zh: '🔊  回复中…' })
            : (duplexUsesRealtimeChannel
              ? t({ en: '📞  In Call — Tap to End', zh: '📞  通话中 — 点击挂断' })
              : t({ en: '🎙  Live Voice — Tap to End', zh: '🎙  连续语音中 — 点击结束' }))}
        </Text>
      </TouchableOpacity>
    ) : duplexMode && duplexUsesRealtimeChannel && !realtimeConnected ? (
      /* Connecting to realtime voice — show connecting state */
      <View
        style={[styles.holdTalkBtn, styles.holdTalkBtnCall]}
      >
        <Text style={styles.holdTalkText}>
          {t({ en: '📞  Connecting…', zh: '📞  正在连接…' })}
        </Text>
      </View>
    ) : (
      /* Push-to-talk (hold to record) */
      <TouchableOpacity
        testID="chat-voice-action-button"
        accessibilityLabel={`chat-voice-action-button:ptt:${voicePhase}:${isRecording ? 'recording' : 'idle'}`}
        style={[styles.holdTalkBtn, isRecording && styles.holdTalkBtnActive]}
        onPressIn={() => {
          // Barge-in confirmation: fire Heavy haptic immediately so user knows the interrupt registered.
          void runImpactHaptic(Haptics.ImpactFeedbackStyle.Heavy);
          handleVoicePressIn();
        }}
        onPressOut={handleVoicePressOut}
        activeOpacity={0.85}
      >
        <Text style={styles.holdTalkText}>
          {isRecording ? t({ en: '🔴  Release to Send', zh: '🔴  松开发送' }) : t({ en: '🎙  Hold to Talk', zh: '🎙  按住说话' })}
        </Text>
      </TouchableOpacity>
    )
  );
}

const styles = themedStyles(() => StyleSheet.create({
  holdTalkBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  holdTalkBtnActive: {
    backgroundColor: '#ef4444',
    borderColor: '#ef4444',
  },
  holdTalkBtnCall: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  holdTalkText: { color: '#fff', fontSize: 15, fontWeight: '600' },
}));
