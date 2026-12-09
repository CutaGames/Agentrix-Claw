// O-33 (m154 debt3a): 对话设置 (voice mode, on-device voice, read aloud, speed, voice, model, usage, new conversation,
// diagnostics) and the voice diagnostics log, moved verbatim from AgentChatScreen.tsx. Props carry the screen's names.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Modal, ScrollView, Platform } from 'react-native';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import { getVoiceDiagnosticsText, clearVoiceDiagnostics } from '../../../services/voiceDiagnostics';

export function ChatSettingsSheet({
  showSettingsSheet,
  setShowSettingsSheet,
  liveVoiceAvailable,
  duplexMode,
  setDuplexMode,
  preferOnDeviceVoice,
  setPreferOnDeviceVoice,
  autoSpeak,
  setAutoSpeak,
  isSpeaking,
  stopSpeaking,
  speechRate,
  setSpeechRate,
  agentVoiceId,
  setAgentVoiceId,
  setShowModelPicker,
  chatBarModelLabel,
  used,
  total,
  handleClearChat,
  setShowDiagnostics,
}: {
  showSettingsSheet: boolean;
  setShowSettingsSheet: (visible: boolean) => void;
  liveVoiceAvailable: boolean;
  duplexMode: boolean;
  setDuplexMode: (on: boolean) => void;
  preferOnDeviceVoice: boolean;
  setPreferOnDeviceVoice: (on: boolean) => void;
  autoSpeak: boolean;
  setAutoSpeak: (on: boolean) => void;
  isSpeaking: boolean;
  stopSpeaking: () => void;
  speechRate: number;
  setSpeechRate: (rate: number) => void;
  agentVoiceId: string | null;
  setAgentVoiceId: (voiceId: string | null) => void;
  setShowModelPicker: (visible: boolean) => void;
  chatBarModelLabel: string;
  used: number;
  total: number;
  handleClearChat: () => void;
  setShowDiagnostics: (visible: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <Modal visible={showSettingsSheet} transparent animationType="slide" onRequestClose={() => setShowSettingsSheet(false)}>
      <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowSettingsSheet(false)} activeOpacity={1}>
        <View testID="chat-settings-sheet" accessibilityLabel="chat-settings-sheet" style={styles.settingsSheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{t({ en: 'Chat Settings', zh: '对话设置' })}</Text>

          {/* Voice mode toggle */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Voice Mode', zh: '语音模式' })}</Text>
            <TouchableOpacity
              onPress={() => {
                if (!liveVoiceAvailable && !duplexMode) {
                  Alert.alert(
                    t({ en: 'Live Voice Unavailable', zh: '连续语音不可用' }),
                    t({ en: 'This build does not have native live speech recognition available yet.', zh: '当前构建暂未提供原生实时语音识别能力。' }),
                  );
                  return;
                }
                setDuplexMode(!duplexMode);
              }}
              style={[styles.sheetToggle, duplexMode && styles.sheetToggleActive]}
              testID="chat-duplex-toggle"
            >
              <Text style={[styles.sheetToggleText, duplexMode && { color: colors.accent }]}>
                {duplexMode ? t({ en: 'Live', zh: '实时' }) : t({ en: 'Basic', zh: '基础' })}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'On-device Voice First', zh: '端侧语音优先' })}</Text>
            <TouchableOpacity
              onPress={() => setPreferOnDeviceVoice(!preferOnDeviceVoice)}
              style={[styles.sheetToggle, preferOnDeviceVoice && styles.sheetToggleActive]}
            >
              <Text style={[styles.sheetToggleText, preferOnDeviceVoice && { color: colors.accent }]}>
                {preferOnDeviceVoice ? t({ en: 'On', zh: '开' }) : t({ en: 'Off', zh: '关' })}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Auto-speak toggle */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Auto Read Aloud', zh: '自动朗读' })}</Text>
            <TouchableOpacity
              onPress={() => { setAutoSpeak(!autoSpeak); if (isSpeaking) stopSpeaking(); }}
              style={[styles.sheetToggle, autoSpeak && styles.sheetToggleActive]}
            >
              <Text style={[styles.sheetToggleText, autoSpeak && { color: colors.accent }]}>
                {autoSpeak ? t({ en: 'On', zh: '开' }) : t({ en: 'Off', zh: '关' })}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Speech rate selector */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Speech Speed', zh: '语速' })}</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[0.8, 1.0, 1.2, 1.5].map((rate) => (
                <TouchableOpacity
                  key={rate}
                  onPress={() => setSpeechRate(rate)}
                  style={[
                    styles.sheetToggle,
                    { minWidth: 40, paddingHorizontal: 8 },
                    speechRate === rate && styles.sheetToggleActive,
                  ]}
                >
                  <Text style={[styles.sheetToggleText, speechRate === rate && { color: colors.accent }]}>
                    {rate === 1.0 ? '1×' : `${rate}×`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Voice persona selector */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Voice', zh: '声音' })}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {[
                { id: 'alloy', label: 'Alloy', emoji: '🗣️' },
                { id: 'echo', label: 'Echo', emoji: '🎙️' },
                { id: 'fable', label: 'Fable', emoji: '📖' },
                { id: 'onyx', label: 'Onyx', emoji: '🪨' },
                { id: 'nova', label: 'Nova', emoji: '✨' },
                { id: 'shimmer', label: 'Shimmer', emoji: '💫' },
              ].map((v) => {
                const isActive = (agentVoiceId || 'alloy') === v.id;
                return (
                  <TouchableOpacity
                    key={v.id}
                    testID={`chat-voice-persona-${v.id}`}
                    accessibilityLabel={`chat-voice-persona-${v.id}:${isActive ? 'active' : 'inactive'}`}
                    onPress={() => setAgentVoiceId(v.id)}
                    style={[
                      styles.sheetToggle,
                      { minWidth: 52, paddingHorizontal: 6 },
                      isActive && styles.sheetToggleActive,
                    ]}
                  >
                    <Text style={[styles.sheetToggleText, isActive && { color: colors.accent }]}>
                      {v.emoji} {v.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Model selector */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Model', zh: '模型' })}</Text>
            <TouchableOpacity
              onPress={() => { setShowSettingsSheet(false); setTimeout(() => setShowModelPicker(true), 300); }}
              style={styles.sheetModelBtn}
            >
              <Text style={styles.sheetModelText} numberOfLines={1}>
                {chatBarModelLabel}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>›</Text>
            </TouchableOpacity>
          </View>

          {/* Token usage */}
          <View style={styles.sheetRow}>
            <Text style={styles.sheetRowLabel}>{t({ en: 'Tokens Used', zh: '已用额度' })}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{used.toLocaleString()} / {total.toLocaleString()}</Text>
          </View>

          {/* New chat */}
          <TouchableOpacity style={styles.sheetActionBtn} onPress={() => { setShowSettingsSheet(false); handleClearChat(); }}>
            <Text style={styles.sheetActionText}>{'✨ '}{t({ en: 'New Conversation', zh: '新建对话' })}</Text>
          </TouchableOpacity>

          {/* O-34: the agent-management button opened AgentConsole, which no navigator registers; it did nothing and is gone. */}

          {/* Voice diagnostics */}
          <TouchableOpacity
            style={[styles.sheetActionBtn, { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border }]}
            onPress={() => { setShowSettingsSheet(false); setTimeout(() => setShowDiagnostics(true), 300); }}
          >
            <Text style={[styles.sheetActionText, { color: colors.textSecondary }]}>{'🔍 '}{t({ en: 'Voice Diagnostics', zh: '语音诊断' })}</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

export function VoiceDiagnosticsModal({
  showDiagnostics,
  setShowDiagnostics,
}: {
  showDiagnostics: boolean;
  setShowDiagnostics: (visible: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <Modal visible={showDiagnostics} transparent animationType="slide">
      <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowDiagnostics(false)} activeOpacity={1}>
        <View style={[styles.modelSheet, { maxHeight: '70%' }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={styles.modelSheetTitle}>{t({ en: 'Voice Diagnostics', zh: '语音诊断日志' })}</Text>
            <TouchableOpacity onPress={() => { clearVoiceDiagnostics(); setShowDiagnostics(false); }}>
              <Text style={{ color: '#f44', fontSize: 13 }}>{t({ en: 'Clear', zh: '清除' })}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flex: 1 }}>
            <Text selectable style={{ color: colors.textSecondary, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>
              {getVoiceDiagnosticsText() || t({ en: 'No voice events recorded yet.', zh: '暂无语音事件记录。' })}
            </Text>
          </ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  // Settings Bottom Sheet
  settingsSheet: {
    backgroundColor: colors.bgCard, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingTop: 12, paddingBottom: 40, paddingHorizontal: 20,
  },
  sheetHandle: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border,
    alignSelf: 'center', marginBottom: 16,
  },
  sheetTitle: { color: colors.textPrimary, fontWeight: '700', fontSize: 17, marginBottom: 20, textAlign: 'center' },
  sheetRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  sheetRowLabel: { color: colors.textPrimary, fontSize: 15 },
  sheetToggle: {
    paddingVertical: 5, paddingHorizontal: 14, borderRadius: 16,
    backgroundColor: colors.bgSecondary, borderWidth: 1, borderColor: colors.border,
  },
  sheetToggleActive: { backgroundColor: colors.accent + '20', borderColor: colors.accent + '40' },
  sheetToggleText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  sheetModelBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 5, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: colors.bgSecondary, borderWidth: 1, borderColor: colors.border, maxWidth: 200,
  },
  sheetModelText: { color: colors.accent, fontSize: 13, fontWeight: '600', flex: 1 },
  sheetActionBtn: {
    marginTop: 14, paddingVertical: 14, borderRadius: 14,
    backgroundColor: colors.primary, alignItems: 'center',
  },
  sheetActionText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000077' },
  modelSheet: {
    backgroundColor: colors.bgCard, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    paddingTop: 16, paddingBottom: 32, maxHeight: '60%',
  },
  modelSheetTitle: { color: colors.textPrimary, fontWeight: '700', fontSize: 16, textAlign: 'center', marginBottom: 4 },
}));
