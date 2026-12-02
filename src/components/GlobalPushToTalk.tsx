/**
 * GlobalPushToTalk — the mic button on the four-zone tabs (EXPO_PUBLIC_MOBILE_GLOBAL_PTT=1, pushToTalk.ts). Hold to talk,
 * release to send the words to your Agent; a tap opens the chat. The logic lives in createPttController; this renders
 * it and wires the recorder, the transcription call, the pending prefill and the navigation. Before the microphone is
 * allowed, a hold shows why it is needed and the system prompt comes only from "Allow microphone" there (M-27).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import { API_BASE } from '../config/env';
import { useAuthStore } from '../stores/authStore';
import { useI18n } from '../stores/i18nStore';
import { useColors } from '../theme/useTheme';
import { readUriAsBase64 } from '../utils/readBase64';
import { setPendingPrefill } from '../services/conversationStore';
import {
  PTT_MAX_HOLD_MS,
  createPttController,
  globalPttOnTabHome,
  transcribePttRecording,
  type PttMicPermission,
  type PttNotice,
  type PttPhase,
} from '../services/pushToTalk';
import { createExpoAvPttRecorder } from '../services/pushToTalkRecorder';

const SIZE = 60;
type Notice = PttNotice | 'mic_ready';
const NOTICE: Record<Notice, { zh: string; en: string }> = {
  mic_denied: { zh: '要先在系统设置里允许使用麦克风。', en: 'Allow the microphone in system settings first.' },
  nothing_heard: { zh: '没听清，再按住说一次。', en: "Didn't catch that. Hold and try again." },
  transcribe_failed: { zh: '转文字没成功，请稍后再试。', en: 'Could not turn that into text. Try again shortly.' },
  signed_out: { zh: '请先登录。', en: 'Please sign in first.' },
  mic_ready: { zh: '好了，按住说话。', en: 'All set. Hold to talk.' },
};
const WHY_MIC = {
  zh: '按住说话要用麦克风：只在你按住时录音，松开后把录音上传转成文字，发给你的 Agent。',
  en: 'Hold to talk needs the microphone: it records only while you hold, then uploads the recording to turn it into text for your Agent.',
};
const MIC_OFF = {
  zh: '这个 App 的麦克风被关掉了。要用按住说话，请在系统设置里允许。',
  en: 'The microphone is off for this app. To hold and talk, allow it in Settings.',
};

export function GlobalPushToTalk({ bottomOffset }: { bottomOffset: number }) {
  const c = useColors();
  const { t, language } = useI18n();
  const navigation = useNavigation<any>();
  // QA-3 ①: only on a tab's first page; the pages opened from it keep their bottom-right buttons free.
  const onTabHome = useNavigationState(globalPttOnTabHome);
  const [phase, setPhase] = useState<PttPhase>('idle');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [explain, setExplain] = useState<Exclude<PttMicPermission, 'granted'> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorder = useMemo(() => createExpoAvPttRecorder(), []);

  const showNotice = (next: Notice) => {
    setNotice(next);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  };

  const controller = useMemo(() => {
    const openChat = () => navigation.navigate('Main', { screen: 'Companion' });
    return createPttController({
      recorder,
      transcribe: (uri) =>
        transcribePttRecording(uri, {
          apiBase: API_BASE,
          token: useAuthStore.getState().token,
          lang: language === 'zh' ? 'zh' : 'en',
          readBase64: readUriAsBase64,
        }),
      deliver: (text) => {
        setPendingPrefill({ text, autoSend: true, speakReply: true });
        openChat();
      },
      openChat,
      notify: showNotice,
      explainMic: (permission) => {
        setNotice(null);
        setExplain(permission);
      },
      onPhase: (next) => {
        setPhase(next);
        if (next === 'recording') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      },
    });
    // showNotice only touches state setters and a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, language, recorder]);

  useEffect(
    () => () => {
      if (maxTimer.current) clearTimeout(maxTimer.current);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const onPressIn = () => {
    setNotice(null);
    setExplain(null);
    void controller.pressIn();
    if (maxTimer.current) clearTimeout(maxTimer.current);
    maxTimer.current = setTimeout(() => void controller.pressOut(), PTT_MAX_HOLD_MS);
  };
  const onPressOut = () => {
    if (maxTimer.current) clearTimeout(maxTimer.current);
    void controller.pressOut();
  };

  const allowMic = async () => {
    setExplain(null);
    const answer = await (recorder.requestPermission?.() ?? Promise.resolve<PttMicPermission>('can_ask')).catch(
      (): PttMicPermission => 'can_ask',
    );
    if (answer === 'granted') showNotice('mic_ready');
    else if (answer === 'blocked') setExplain('blocked');
  };
  const openSettings = () => {
    setExplain(null);
    void Linking.openSettings().catch(() => undefined);
  };

  const recording = phase === 'recording' || phase === 'starting';
  const bubbleText = notice
    ? t(NOTICE[notice])
    : phase === 'unpermitted'
      ? t(WHY_MIC)
      : recording
        ? t({ zh: '在听…松开发给你的 Agent', en: 'Listening… release to send to your Agent' })
        : null;
  // Stays mounted, so a hold that is still going on keeps its recorder and timers.
  if (!onTabHome && phase === 'idle' && !explain) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottomOffset }]}>
      {explain ? (
        <View style={[styles.bubble, styles.explain, { backgroundColor: c.bgCard, borderColor: c.border }]} testID="global-ptt-explain">
          <Text style={[styles.bubbleText, { color: c.textPrimary }]}>{t(explain === 'blocked' ? MIC_OFF : WHY_MIC)}</Text>
          <View style={styles.explainActions}>
            <Pressable onPress={() => setExplain(null)} accessibilityRole="button" style={styles.explainButton} testID="global-ptt-explain-later">
              <Text style={[styles.explainText, { color: c.textSecondary }]}>{t({ zh: '先不用', en: 'Not now' })}</Text>
            </Pressable>
            {explain === 'blocked' ? (
              <Pressable onPress={openSettings} accessibilityRole="button" style={styles.explainButton} testID="global-ptt-open-settings">
                <Text style={[styles.explainText, styles.explainGo, { color: c.accent }]}>{t({ zh: '去设置', en: 'Open Settings' })}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => void allowMic()} accessibilityRole="button" style={styles.explainButton} testID="global-ptt-allow-mic">
                <Text style={[styles.explainText, styles.explainGo, { color: c.accent }]}>
                  {t({ zh: '允许使用麦克风', en: 'Allow microphone' })}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : bubbleText ? (
        <View style={[styles.bubble, { backgroundColor: c.bgCard, borderColor: c.border }]}>
          <Text style={[styles.bubbleText, { color: c.textPrimary }]}>{bubbleText}</Text>
        </View>
      ) : null}
      <Pressable
        testID="global-ptt"
        accessibilityRole="button"
        accessibilityLabel={t({ zh: '按住说话', en: 'Hold to talk' })}
        accessibilityHint={t({ zh: '按住说一句，松开发给你的 Agent；点一下打开对话', en: 'Hold, speak and release to send to your Agent; tap to open the chat' })}
        disabled={phase === 'transcribing'}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[styles.button, { backgroundColor: recording ? '#e05252' : c.accent, transform: [{ scale: recording ? 1.12 : 1 }] }]}
      >
        {phase === 'transcribing' ? (
          <ActivityIndicator color={c.onAccent} />
        ) : (
          <Ionicons name="mic" size={26} color={c.onAccent} accessibilityElementsHidden importantForAccessibility="no" />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 16, alignItems: 'flex-end' },
  bubble: { marginBottom: 8, maxWidth: 240, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  bubbleText: { fontSize: 13, lineHeight: 18 },
  explain: { maxWidth: 280 },
  explainActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 },
  explainButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 8 },
  explainText: { fontSize: 13 },
  explainGo: { fontWeight: '600' },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
});
