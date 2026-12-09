import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, TextInput, Share, Platform, ActivityIndicator, AppState, Linking as RNLinking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Constants from 'expo-constants';
import { STAGING_SWITCH_BUILD } from '../../config/stagingMode';
import { StagingSwitchModal } from '../../components/StagingSwitchModal';
import { colors, getAppearance, getThemeMode, isTokenThemed, setThemeMode, type ThemeMode } from '../../theme/colors';
import { changeAppearance } from '../../services/appearanceSyncRuntime';
import { useColors, useThemedStyles, type Palette } from '../../theme/useTheme';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import type { UiComplexity } from '../../stores/settingsStore';
import type { LocalAiStatus } from '../../stores/settingsStore';
import { useI18n, type Language } from '../../stores/i18nStore';
import { resolveMobileWakeWordConfig } from '../../config/wakeWord';
import { clearVoiceDiagnostics, getVoiceDiagnosticsCount, getVoiceDiagnosticsText } from '../../services/voiceDiagnostics';
import {
  getAndroidOverlayPermissionStatus,
  requestAndroidOverlayPermission,
  syncAndroidBackgroundWakeWordConfig,
  startAndroidBackgroundWakeWordService,
  stopAndroidBackgroundWakeWordService,
  isAndroidBackgroundWakeWordAvailable,
} from '../../services/androidBackgroundWakeWord.service';
import {
  appendLocalWakeWordSample,
  captureLocalWakeWordSample,
  getLocalWakeWordModelReadiness,
  getLocalWakeWordSampleCount,
  hasLocalWakeWordModel,
  runLocalWakeWordSelfCheck,
  thresholdFromSensitivity,
  type WakeWordEngine,
} from '../../services/localWakeWord.service';
import { isAnalyticsOptedIn, setOptIn as setAnalyticsOptIn } from '../../services/analytics.service';
import { appUpdateOffer, readAppVersion, type AppUpdateOfferV1 } from '../../services/appVersionCheck';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { PushStatusNotice } from '../../components/PushStatusNotice';

export function ClawSettingsScreen() {
  const navigation = useNavigation();
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const uiComplexity = useSettingsStore((s) => s.uiComplexity);
  const setUiComplexity = useSettingsStore((s) => s.setUiComplexity);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const toggleNotifications = useSettingsStore((s) => s.toggleNotifications);
  const wakeWordConfig = useSettingsStore((s) => s.wakeWordConfig);
  const setWakeWordConfig = useSettingsStore((s) => s.setWakeWordConfig);
  const resetWakeWordConfig = useSettingsStore((s) => s.resetWakeWordConfig);
  const { language, setLanguage, t } = useI18n();
  const [telemetryOptIn, setTelemetryOptIn] = useState(isAnalyticsOptedIn());
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getThemeMode());
  // Preview builds only (EXPO_PUBLIC_STAGING_SWITCH=1, I-046): a long press on 应用版本 opens "连接 staging".
  const [stagingSwitchOpen, setStagingSwitchOpen] = useState(false);
  // C-121 F1 item 7: the 高级 fold (local AI model, wearables) starts closed.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const appVersion: string = ((Constants.expoConfig?.version ?? (Constants as any).manifest?.version) || '') as string;
  // REQ-mobile-089: a newer APK on the download page (GET /app/version); unreadable = just the version.
  const [updateOffer, setUpdateOffer] = useState<AppUpdateOfferV1 | null>(null);
  useEffect(() => {
    let alive = true;
    void readAppVersion().then((info) => {
      if (alive) setUpdateOffer(appUpdateOffer(info, appVersion, Platform.OS));
    });
    return () => {
      alive = false;
    };
  }, [appVersion]);
  // Live theme: this screen recolors instantly on toggle (no reload).
  const c = useColors();
  const styles = useThemedStyles(makeStyles);
  const localAiEnabled = useSettingsStore((s) => s.localAiEnabled);
  const localAiStatus = useSettingsStore((s) => s.localAiStatus);
  const localAiProgress = useSettingsStore((s) => s.localAiProgress);
  const localAiModelId = useSettingsStore((s) => s.localAiModelId);
  const setLocalAiEnabled = useSettingsStore((s) => s.setLocalAiEnabled);
  const setLocalAiStatus = useSettingsStore((s) => s.setLocalAiStatus);
  const setLocalAiProgress = useSettingsStore((s) => s.setLocalAiProgress);
  const effectiveWakeWordConfig = resolveMobileWakeWordConfig(wakeWordConfig);
  const diagnosticsCount = getVoiceDiagnosticsCount();
  const [localWakeWordBusy, setLocalWakeWordBusy] = useState(false);
  const [localWakeWordStatus, setLocalWakeWordStatus] = useState('');
  const [overlayPermissionGranted, setOverlayPermissionGranted] = useState<boolean | null>(null);

  const localWakeWordSampleCount = useMemo(
    () => getLocalWakeWordSampleCount(wakeWordConfig.localModel),
    [wakeWordConfig.localModel],
  );
  const localWakeWordReadiness = useMemo(
    () => getLocalWakeWordModelReadiness(wakeWordConfig.localModel),
    [wakeWordConfig.localModel],
  );
  const hasLocalModel = hasLocalWakeWordModel(wakeWordConfig.localModel);
  const effectiveWakeEngine = useMemo<WakeWordEngine>(() => {
    if ((wakeWordConfig.engine === 'local-template' || wakeWordConfig.engine === 'auto') && hasLocalModel) {
      return 'local-template';
    }
    return 'system-speech';
  }, [hasLocalModel, wakeWordConfig.engine]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isAndroidBackgroundWakeWordAvailable()) {
      return;
    }
    const fetchStatus = () => {
      void getAndroidOverlayPermissionStatus()
        .then(setOverlayPermissionGranted)
        .catch(() => setOverlayPermissionGranted(false));
    };
    fetchStatus();
    // Re-probe when the user returns from the system "display over other apps"
    // permission page — without this, state stays stale and the foreground
    // service is never (re)started after the user finally grants access.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        fetchStatus();
      }
    });
    return () => {
      sub.remove();
    };
  }, [wakeWordConfig.enabled, wakeWordConfig.localModel]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !isAndroidBackgroundWakeWordAvailable()) {
      return;
    }
    void syncAndroidBackgroundWakeWordConfig({
      enabled: wakeWordConfig.enabled,
      displayName: wakeWordConfig.displayName,
      threshold: thresholdFromSensitivity(wakeWordConfig.sensitivity),
      activeInstanceId: null,
      activeInstanceName: null,
      model: hasLocalModel ? wakeWordConfig.localModel : null,
    }).catch(() => {});

    // Actually start/stop the foreground service so the system-level
    // floating ball appears in the overlay and keeps the wake-word
    // listener alive after the user leaves the app. Prior builds only
    // called syncConfig, which silently left the service stopped.
    if (wakeWordConfig.enabled && overlayPermissionGranted) {
      void startAndroidBackgroundWakeWordService().catch(() => {});
    } else if (!wakeWordConfig.enabled) {
      void stopAndroidBackgroundWakeWordService().catch(() => {});
    }
  }, [
    hasLocalModel,
    wakeWordConfig.displayName,
    wakeWordConfig.enabled,
    wakeWordConfig.localModel,
    wakeWordConfig.sensitivity,
    overlayPermissionGranted,
  ]);

  const wakeWordEngineOptions: { id: WakeWordEngine; label: string; desc: string }[] = [
    {
      id: 'auto',
      label: t({ en: 'Auto', zh: '自动' }),
      desc: t({ en: 'Prefer the device-local model, then system fallback', zh: '优先端侧本地模型，失败后回退到系统识别' }),
    },
    {
      id: 'local-template',
      label: t({ en: 'Local', zh: '本地模型' }),
      desc: t({ en: 'Template model trained on this device only', zh: '当前设备本地训练的模板模型' }),
    },
    {
      id: 'system-speech',
      label: t({ en: 'System', zh: '系统识别' }),
      desc: t({ en: 'Use built-in speech fallback', zh: '使用系统语音识别兜底' }),
    },
  ];

  const currentWakeEngineDescription = useMemo(() => {
    return wakeWordEngineOptions.find((option) => option.id === wakeWordConfig.engine)?.desc ?? wakeWordEngineOptions[0].desc;
  }, [wakeWordConfig.engine, wakeWordEngineOptions]);

  const handleToggleWakeWord = () => {
    const nextEnabled = !wakeWordConfig.enabled;
    setWakeWordConfig({ enabled: nextEnabled });

    // Auto-prompt for overlay permission when enabling — required for the
    // system-level floating ball to appear outside the app.
    if (
      nextEnabled
      && Platform.OS === 'android'
      && isAndroidBackgroundWakeWordAvailable()
      && !overlayPermissionGranted
    ) {
      Alert.alert(
        t({ en: 'Allow floating ball over other apps', zh: '允许悬浮球显示在其他应用之上' }),
        t({
          en: 'Agentrix needs overlay permission so the floating ball stays visible on the home screen and above other apps. Tap OK to open the system setting.',
          zh: '需要「显示在其他应用之上」权限，这样悬浮球才能在桌面和其他应用上显示。点确定打开系统设置授权。',
        }),
        [
          { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
          {
            text: t({ en: 'OK', zh: '确定' }),
            onPress: () => {
              void requestAndroidOverlayPermission().catch(() => {});
            },
          },
        ],
      );
    }

    if (
      nextEnabled
      && Platform.OS === 'android'
      && isAndroidBackgroundWakeWordAvailable()
      && !hasLocalModel
    ) {
      Alert.alert(
        t({ en: 'Local sample required for Android background wake word', zh: 'Android 后台唤醒需要先录制本地样本' }),
        t({
          en: `The floating ball can stay on screen after exit, but background wake-word listening only starts after you record at least ${localWakeWordReadiness.minReadySamples} clean local samples.`,
          zh: `退出 App 后悬浮球可以保留，但后台热词监听只有在你至少录制 ${localWakeWordReadiness.minReadySamples} 条清晰本地样本后才会开始。未录样时仍可点击悬浮球进入语音页。`,
        }),
      );
    }
  };

  const handleRecordLocalSample = async () => {
    setLocalWakeWordBusy(true);
    setLocalWakeWordStatus(t({ en: 'Listening for one wake-word sample...', zh: '正在录制一条本地唤醒词样本，请对着手机说出唤醒词...' }));
    try {
      const sample = await captureLocalWakeWordSample();
      const nextModel = appendLocalWakeWordSample(
        wakeWordConfig.localModel,
        sample,
        wakeWordConfig.displayName,
      );
      setWakeWordConfig({
        localModel: nextModel,
        engine: 'local-template',
      });
      const nextReadiness = getLocalWakeWordModelReadiness(nextModel);
      setLocalWakeWordStatus(
        nextReadiness.ready
          ? t({
              en: `Saved sample ${nextReadiness.sampleCount}. Local wake word is ready. Run self-check once to confirm it matches your voice consistently.`,
              zh: `已保存第 ${nextReadiness.sampleCount} 条样本，本地唤醒词已就绪。建议再做一次自检，确认它能稳定匹配你的声音。`,
            })
          : t({
              en: `Saved sample ${nextReadiness.sampleCount}. Record ${nextReadiness.remainingSamples} more clean samples before local wake word takes over. Until then, Auto still uses system speech fallback.`,
              zh: `已保存第 ${nextReadiness.sampleCount} 条样本。还需要补录 ${nextReadiness.remainingSamples} 条清晰样本，本地唤醒词才会真正接管。此之前，自动模式仍会使用系统语音兜底。`,
            }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLocalWakeWordStatus(
        t({
          en: `Sample capture failed: ${message}`,
          zh: `样本录制失败：${message}`,
        }),
      );
      Alert.alert(t({ en: 'Local wake-word sample failed', zh: '本地唤醒词录制失败' }), message);
    } finally {
      setLocalWakeWordBusy(false);
    }
  };

  const handleRunLocalSelfCheck = async () => {
    if (!wakeWordConfig.localModel || !hasLocalModel) {
      Alert.alert(
        t({ en: 'Model required', zh: '需要先训练模型' }),
        t({
          en: `Record at least ${localWakeWordReadiness.minReadySamples} local wake-word samples first.`,
          zh: `请先录制至少 ${localWakeWordReadiness.minReadySamples} 条本地唤醒词样本。`,
        }),
      );
      return;
    }

    setLocalWakeWordBusy(true);
    setLocalWakeWordStatus(t({ en: 'Self-check is listening...', zh: '本地模型自检中，请再说一次唤醒词...' }));
    try {
      const result = await runLocalWakeWordSelfCheck(
        wakeWordConfig.localModel,
        thresholdFromSensitivity(wakeWordConfig.sensitivity),
      );
      setLocalWakeWordStatus(
        t({
          en: `Self-check score ${result.similarity.toFixed(3)} / threshold ${result.threshold.toFixed(3)}`,
          zh: `自检分数 ${result.similarity.toFixed(3)} / 阈值 ${result.threshold.toFixed(3)}`,
        }),
      );
      Alert.alert(
        t({ en: 'Local wake-word self-check', zh: '本地唤醒词自检' }),
        result.matched
          ? t({ en: `Matched successfully. Score ${result.similarity.toFixed(3)}.`, zh: `匹配成功，分数 ${result.similarity.toFixed(3)}。` })
          : t({ en: `Not matched. Score ${result.similarity.toFixed(3)}. Try recording more samples or lowering sensitivity.`, zh: `未匹配成功，分数 ${result.similarity.toFixed(3)}。建议补录更多样本，或适当降低灵敏度门槛。` }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLocalWakeWordStatus(t({ en: `Self-check failed: ${message}`, zh: `自检失败：${message}` }));
      Alert.alert(t({ en: 'Local self-check failed', zh: '本地自检失败' }), message);
    } finally {
      setLocalWakeWordBusy(false);
    }
  };

  const handleClearLocalModel = () => {
    Alert.alert(
      t({ en: 'Clear local model', zh: '清空本地模型' }),
      t({ en: 'This removes all recorded wake-word samples on this device.', zh: '这会删除当前设备上的所有本地唤醒词样本。' }),
      [
        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
        {
          text: t({ en: 'Clear', zh: '清空' }),
          style: 'destructive',
          onPress: () => {
            setWakeWordConfig({ localModel: null, engine: wakeWordConfig.engine === 'local-template' ? 'auto' : wakeWordConfig.engine });
            setLocalWakeWordStatus(t({ en: 'Local wake-word samples were cleared.', zh: '本地唤醒词样本已清空。' }));
          },
        },
      ],
    );
  };

  const uiModes: { id: UiComplexity; icon: string; label: string; desc: string }[] = [
    { id: 'beginner', icon: '🌱', label: t({ en: 'Beginner', zh: '入门' }), desc: t({ en: 'Chat, basic skills, simple setup', zh: '聊天、基础技能、简化设置' }) },
    { id: 'advanced', icon: '🔧', label: t({ en: 'Advanced', zh: '进阶' }), desc: t({ en: '+ Workflows, Memory Hub, API Keys, Teams', zh: '+ 工作流、记忆中心、API 密钥、团队功能' }) },
    { id: 'professional', icon: '⚡', label: t({ en: 'Professional', zh: '专业' }), desc: t({ en: '+ Permissions Matrix, Custom LLM, MCP Tools', zh: '+ 权限矩阵、自定义 LLM、MCP 工具' }) },
  ];

  // Beginner, the default, keeps the wake-word switch and phrase; the engine, samples, raw sensitivity and the
  // developer rows show in Advanced and Professional (C-15: the page was too technical for most people).
  const showTechnical = uiComplexity !== 'beginner';

  // C-121 F1 item 7 (inventory 3.2 item 5): the local AI model and wearables are in neither the film nor L9. They stay,
  // folded under 高级 at the bottom (closed until tapped) instead of being the first group on the page.
  const advancedGroup = {
    title: t({ en: 'Advanced: local AI model and wearables', zh: '高级：本机模型和可穿戴设备' }),
    advanced: true,
    items: [
        {
          id: 'local-ai',
          icon: '🧠',
          label: t({ en: 'Local AI Model', zh: '本机模型' }),
          value: localAiStatus === 'ready'
            ? t({ en: 'Ready', zh: '已就绪' })
            : localAiStatus === 'downloading'
            ? `${localAiProgress}%`
            : localAiStatus === 'error'
            ? t({ en: 'Runtime blocked', zh: '运行时阻断' })
            : t({ en: 'Not downloaded', zh: '未下载' }),
        },
        {
          id: 'wearable-devices',
          icon: '🕶️',
          label: t({ en: 'Wearable Devices', zh: '可穿戴设备' }),
          value: '',
        },
      ],
  };
  const settingGroups: Array<{ title: string; technical?: boolean; advanced?: boolean; items: Array<{ id: string; icon: string; label: string; value: string }> }> = [
    {
      title: t({ en: 'Agent', zh: '智能体' }),
      items: [
        { id: 'notify', icon: '🔔', label: t({ en: 'Notifications', zh: '通知' }), value: notificationsEnabled ? t({ en: 'On', zh: '开启' }) : t({ en: 'Off', zh: '关闭' }) },
        { id: 'theme', icon: '🎨', label: t({ en: 'Theme', zh: '主题' }), value: themeMode === 'light' ? t({ en: 'Light', zh: '浅色' }) : t({ en: 'Dark', zh: '深色' }) },
      ],
    },
    {
      title: t({ en: 'Developer', zh: '开发者' }),
      technical: true,
      items: [
        { id: 'api', icon: '🤖', label: t({ en: 'AI Providers & Subscriptions', zh: 'AI 账号与密钥' }), value: '' },
        { id: 'logs', icon: '📋', label: t({ en: 'Debug Logs', zh: '调试日志' }), value: diagnosticsCount > 0 ? `${diagnosticsCount}` : '' },
      ],
    },
    {
      title: t({ en: 'About', zh: '关于' }),
      items: [
        {
          id: 'version',
          icon: 'ℹ️',
          label: t({ en: 'App Version', zh: '应用版本' }),
          value: updateOffer
            ? `v${appVersion} · ${t({ en: `v${updateOffer.latestVersion} available, tap to download`, zh: `v${updateOffer.latestVersion} 可更新，点一下下载` })}`
            : appVersion ? `v${appVersion}` : '',
        },
        { id: 'telemetry', icon: '📊', label: t({ en: 'Anonymous Telemetry', zh: '匿名遥测' }), value: telemetryOptIn ? t({ en: 'On', zh: '已开启' }) : t({ en: 'Off', zh: '已关闭' }) },
        { id: 'terms', icon: '📜', label: t({ en: 'Terms of Service', zh: '服务条款' }), value: '' },
        { id: 'privacy', icon: '🔒', label: t({ en: 'Privacy Policy', zh: '隐私政策' }), value: '' },
        { id: 'export-data', icon: '📤', label: t({ en: 'Export My Data', zh: '导出我的数据' }), value: '' },
        { id: 'delete-account', icon: '🗑️', label: t({ en: 'Delete Account', zh: '删除账号' }), value: '' },
      ],
    },
    advancedGroup,
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: 40 + GLOBAL_PTT_SCROLL_INSET }]}>

      {/* UI Complexity Selector */}
      <View style={styles.group}>
        <Text style={styles.groupTitle}>{t({ en: 'Interface Mode', zh: '界面模式' })}</Text>
        <View style={styles.modeCard}>
          <Text style={styles.modeDesc}>{t({ en: 'Choose how much of the app is visible', zh: '选择你想看到的功能复杂度' })}</Text>
          <View style={styles.modeRow}>
            {uiModes.map((mode) => (
              <TouchableOpacity
                key={mode.id}
                style={[styles.modeBtn, uiComplexity === mode.id && styles.modeBtnActive]}
                onPress={() => setUiComplexity(mode.id)}
              >
                <Text style={styles.modeIcon}>{mode.icon}</Text>
                <Text style={[styles.modeLabel, uiComplexity === mode.id && styles.modeLabelActive]}>
                  {mode.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {uiModes.find((m) => m.id === uiComplexity) && (
            <Text style={styles.modeCurrentDesc}>
              {uiModes.find((m) => m.id === uiComplexity)!.icon} {' '}
              {uiModes.find((m) => m.id === uiComplexity)!.desc}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.groupTitle}>{t({ en: 'Language', zh: '语言' })}</Text>
        <View style={styles.modeCard}>
          <Text style={styles.modeDesc}>{t({ en: 'Switch the entire app language here', zh: '在这里切换整个 App 的显示语言' })}</Text>
          <View style={styles.modeRow}>
            {([
              { code: 'en' as Language, label: 'English' },
              { code: 'zh' as Language, label: '中文' },
            ]).map((item) => (
              <TouchableOpacity
                key={item.code}
                style={[styles.modeBtn, language === item.code && styles.modeBtnActive]}
                onPress={() => setLanguage(item.code)}
              >
                {/* T7 r1: a language is not a country, so no flags. */}
                <Text style={[styles.modeLabel, language === item.code && styles.modeLabelActive]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.modeCurrentDesc}>
            {language === 'zh'
              ? t({ en: 'Current language: Chinese', zh: '当前语言：中文' })
              : t({ en: 'Current language: English', zh: '当前语言：English' })}
          </Text>
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.groupTitle}>{t({ en: 'Wake Word', zh: '唤醒词' })}</Text>
        <View style={styles.modeCard}>
          <Text style={styles.modeDesc}>
            {t({ en: 'When it is on, say the wake word to call your Agent without touching the phone. It listens with the recogniser on this phone first, and the system one when that is not ready.', zh: '开启后，说出唤醒词就能叫它，不用碰手机。先用这台手机上的识别，没准备好时用系统语音识别。' })}
          </Text>

          <TouchableOpacity
            style={[styles.toggleRow, wakeWordConfig.enabled && styles.toggleRowActive]}
            onPress={handleToggleWakeWord}
          >
            <Text style={styles.toggleLabel}>{t({ en: 'Enable wake word', zh: '开启唤醒词' })}</Text>
            <Text style={[styles.toggleValue, wakeWordConfig.enabled && styles.toggleValueActive]}>
              {wakeWordConfig.enabled ? t({ en: 'On', zh: '已开启' }) : t({ en: 'Off', zh: '已关闭' })}
            </Text>
          </TouchableOpacity>

          {showTechnical ? (
            <>
              <Text style={styles.subsectionTitle}>{t({ en: 'Wake-word engine', zh: '唤醒词引擎' })}</Text>
              <View style={styles.modeRow}>
                {wakeWordEngineOptions.map((option) => (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.modeBtn, styles.engineBtn, wakeWordConfig.engine === option.id && styles.modeBtnActive]}
                    onPress={() => setWakeWordConfig({ engine: option.id })}
                  >
                    <Text style={[styles.modeLabel, wakeWordConfig.engine === option.id && styles.modeLabelActive]}>{option.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.modeCurrentDesc}>{currentWakeEngineDescription}</Text>

              <Text style={styles.subsectionTitle}>{t({ en: 'Local wake-word model', zh: '本地唤醒词模型' })}</Text>
              <Text style={styles.modeCurrentDesc}>
                {t({
                  en: `Saved samples: ${localWakeWordSampleCount}. Local mode becomes available at ${localWakeWordReadiness.minReadySamples} samples.`,
                  zh: `已保存样本：${localWakeWordSampleCount} 条。本地模式要到 ${localWakeWordReadiness.minReadySamples} 条样本后才会启用。`,
                })}
              </Text>
              <Text style={styles.modeCurrentDesc}>
                {hasLocalModel
                  ? t({ en: 'A trained local model is available on this device.', zh: '当前设备已存在可用的本地模型。' })
                  : t({
                      en: `Local training is still incomplete. Record ${localWakeWordReadiness.remainingSamples || localWakeWordReadiness.minReadySamples} more clean samples, or keep using system speech fallback.`,
                      zh: `本地训练还没完成。请继续补录 ${localWakeWordReadiness.remainingSamples || localWakeWordReadiness.minReadySamples} 条清晰样本，或者继续使用系统语音兜底。`,
                    })}
              </Text>
              <Text style={styles.modeCurrentDesc}>
                {effectiveWakeEngine === 'local-template'
                  ? t({ en: 'Current active engine: local wake-word model.', zh: '当前实际生效引擎：本地唤醒词模型。' })
                  : t({ en: 'Current active engine: system speech fallback. This path does not need local training.', zh: '当前实际生效引擎：系统语音兜底。这条路径不需要本地训练。' })}
              </Text>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, localWakeWordBusy && styles.actionBtnDisabled]}
                  onPress={() => void handleRecordLocalSample()}
                  disabled={localWakeWordBusy}
                >
                  <Text style={styles.actionBtnText}>
                    {localWakeWordBusy
                      ? t({ en: 'Listening...', zh: '录制中...' })
                      : t({ en: 'Record sample', zh: '录制样本' })}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, (!hasLocalModel || localWakeWordBusy) && styles.actionBtnDisabled]}
                  onPress={() => void handleRunLocalSelfCheck()}
                  disabled={!hasLocalModel || localWakeWordBusy}
                >
                  <Text style={styles.actionBtnText}>{t({ en: 'Self-check', zh: '自检' })}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={[styles.secondaryBtn, !hasLocalModel && styles.actionBtnDisabled]}
                onPress={handleClearLocalModel}
                disabled={!hasLocalModel}
              >
                <Text style={styles.secondaryBtnText}>{t({ en: 'Clear local model', zh: '清空本地模型' })}</Text>
              </TouchableOpacity>
              {!!localWakeWordStatus && (
                <Text style={styles.localStatusText}>{localWakeWordStatus}</Text>
              )}

              {Platform.OS === 'android' && (
                <>
                  <Text style={styles.subsectionTitle}>{t({ en: 'Android background wake word', zh: 'Android 后台唤醒' })}</Text>
                  <Text style={styles.modeCurrentDesc}>
                    {t({
                      en: `When the app goes to background, Android can keep a floating ball through a foreground service. Background wake-word listening starts only after at least ${localWakeWordReadiness.minReadySamples} local samples have been recorded.`,
                      zh: `当 App 退到后台后，Android 会通过前台服务保留系统悬浮球。后台热词监听只有在至少录制 ${localWakeWordReadiness.minReadySamples} 条本地样本后才会开始。`,
                    })}
                  </Text>
                  <Text style={styles.modeCurrentDesc}>
                    {hasLocalModel
                      ? t({ en: 'Background wake word is eligible on this device once overlay permission is granted.', zh: '当前设备在授权悬浮窗后，已经具备后台热词唤醒条件。' })
                      : t({ en: 'Until local training is ready, Android background mode only keeps the floating ball visible. Tap it to enter voice.', zh: '在本地训练完成之前，Android 后台模式只会保留悬浮球显示，点击后进入语音页，但不会自动热词唤醒。' })}
                  </Text>
                  <Text style={styles.modeCurrentDesc}>
                    {overlayPermissionGranted
                      ? t({ en: 'Overlay permission: granted', zh: '悬浮窗权限：已授权' })
                      : t({ en: 'Overlay permission: required for the floating ball after exit', zh: '悬浮窗权限：退出后继续显示悬浮球必须授权' })}
                  </Text>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      void requestAndroidOverlayPermission()
                        .then(() => getAndroidOverlayPermissionStatus())
                        .then(setOverlayPermissionGranted)
                        .catch((error) => {
                          const message = error instanceof Error ? error.message : String(error);
                          Alert.alert(t({ en: 'Permission request failed', zh: '权限申请失败' }), message);
                        });
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>
                      {overlayPermissionGranted
                        ? t({ en: 'Re-open overlay permission page', zh: '重新打开悬浮窗权限页' })
                        : t({ en: 'Grant overlay permission', zh: '授权悬浮窗权限' })}
                    </Text>
                  </TouchableOpacity>
                </>
              )}

              <TextInput
                value={wakeWordConfig.displayName}
                onChangeText={(text) => setWakeWordConfig({ displayName: text })}
                placeholder={t({ en: 'Primary wake phrase, e.g. Hey Agentrix', zh: '主唤醒短语，例如 Hey Agentrix' })}
                placeholderTextColor={c.textMuted}
                style={styles.textInput}
              />

              <TextInput
                value={wakeWordConfig.fallbackPhrases.join(', ')}
                onChangeText={(text) => setWakeWordConfig({ fallbackPhrases: text.split(',').map((item) => item.trim()).filter(Boolean) })}
                placeholder={t({ en: 'System wake phrases, comma separated', zh: '系统唤醒短语，逗号分隔' })}
                placeholderTextColor={c.textMuted}
                autoCapitalize="none"
                style={styles.textInput}
              />

              <TextInput
                value={String(wakeWordConfig.sensitivity)}
                onChangeText={(text) => {
                  const parsed = Number(text);
                  if (!Number.isNaN(parsed)) {
                    setWakeWordConfig({ sensitivity: parsed });
                  }
                  if (!text.trim()) {
                    setWakeWordConfig({ sensitivity: 0.65 });
                  }
                }}
                placeholder="0.65"
                placeholderTextColor={c.textMuted}
                keyboardType="decimal-pad"
                style={styles.textInput}
              />

              <Text style={styles.modeCurrentDesc}>
                {t({ en: 'Current runtime:', zh: '当前运行配置：' })}{' '}
                {effectiveWakeWordConfig.enabled
                  ? `${effectiveWakeWordConfig.displayName} · ${effectiveWakeEngine === 'local-template'
                    ? t({ en: `Local model (${localWakeWordSampleCount} samples)`, zh: `本地模型（${localWakeWordSampleCount} 条样本）` })
                    : t({ en: `System speech fallback (${effectiveWakeWordConfig.fallbackPhrases.join(', ')})`, zh: `系统语音兜底（${effectiveWakeWordConfig.fallbackPhrases.join(', ')}）` })}`
                  : t({ en: 'disabled', zh: '已关闭' })}
              </Text>
              <Text style={styles.modeCurrentDesc}>
                {hasLocalModel
                  ? t({ en: 'The app can use your on-device local wake-word model in the foreground.', zh: '当前前台可以直接使用端侧本地唤醒词模型。' })
                  : t({ en: `Foreground mode can still fall back to system wake-phrase listening, but local wake word and Android background wake word stay disabled until you record ${localWakeWordReadiness.minReadySamples} usable samples.`, zh: `前台仍可退回到系统唤醒短语监听，但本地唤醒词和 Android 后台热词唤醒会保持关闭，直到你录到 ${localWakeWordReadiness.minReadySamples} 条可用样本。` })}
              </Text>

              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => {
                  resetWakeWordConfig();
                  Alert.alert(t({ en: 'Reset complete', zh: '已重置' }), t({ en: 'Wake-word settings now fall back to packaged defaults.', zh: '唤醒词设置已回退到打包默认值。' }));
                }}
              >
                <Text style={styles.secondaryBtnText}>{t({ en: 'Reset to packaged defaults', zh: '重置为打包默认值' })}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.modeCurrentDesc}>
              {t({
                en: `The wake word is "${effectiveWakeWordConfig.displayName}". More wake-word options show up when Interface Mode is Advanced or Professional.`,
                zh: `唤醒词是「${effectiveWakeWordConfig.displayName}」。更多唤醒词选项在「界面模式」选进阶或专业后显示。`,
              })}
            </Text>
          )}
        </View>
      </View>

      {settingGroups.filter((group) => showTechnical || !group.technical).map((group) => (
        <View key={group.title} style={styles.group}>
          {group.advanced ? (
            <TouchableOpacity
              onPress={() => setAdvancedOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: advancedOpen }}
              testID="settings-advanced-toggle"
            >
              <Text style={styles.groupTitle}>{`${group.title} ${advancedOpen ? '⌄' : '›'}`}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.groupTitle}>{group.title}</Text>
          )}
          <View style={group.advanced && !advancedOpen ? undefined : styles.groupItems}>
            {(group.advanced && !advancedOpen ? [] : group.items).map((item, i) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.item, i < group.items.length - 1 && styles.itemBorder]}
                testID={`settings-item-${item.id}`}
                onLongPress={item.id === 'version' && STAGING_SWITCH_BUILD ? () => setStagingSwitchOpen(true) : undefined}
                delayLongPress={800}
                onPress={() => {
                  if (item.id === 'version') {
                    // Only an address appUpdateOffer accepted (https, agentrix.top).
                    if (updateOffer) void RNLinking.openURL(updateOffer.url);
                    return;
                  }
                  if (item.id === 'local-ai') {
                    navigation.navigate('LocalAiModel' as never);
                    return;
                  }
                  if (item.id === 'wearable-devices') {
                    navigation.navigate('WearableHub' as never);
                    return;
                  }
                  if (item.id === 'notify') {
                    toggleNotifications(!notificationsEnabled);
                    return;
                  }
                  if (item.id === 'theme') {
                    const next: ThemeMode = themeMode === 'light' ? 'dark' : 'light';
                    // Four-zone builds: the same path as 我的 → 外观, so the choice is recorded and synced
                    // (setThemeMode alone stored it unrecorded, and the next sync put the server's value back).
                    if (isTokenThemed()) changeAppearance({ ...getAppearance(), mode: next });
                    else setThemeMode(next);
                    setThemeModeState(next);
                    Alert.alert(
                      t({ en: 'Theme switched', zh: '主题已切换' }),
                      t({
                        en: `Switched to ${next === 'light' ? 'Light' : 'Dark'}. Applied live on themed screens; a few legacy screens repaint fully after a reload.`,
                        zh: `已切换为${next === 'light' ? '浅色' : '深色'}主题。已适配的页面实时生效;个别旧页面重启后完整刷新。`,
                      }),
                      [
                        { text: t({ en: 'OK', zh: '好' }), style: 'cancel' },
                        {
                          text: t({ en: 'Reload now', zh: '立即重启' }),
                          onPress: () => {
                            (async () => {
                              try {
                                const Updates = require('expo-updates');
                                if (Updates?.reloadAsync) { await Updates.reloadAsync(); return; }
                              } catch { /* not available */ }
                              try {
                                const { DevSettings } = require('react-native');
                                if (DevSettings?.reload) { DevSettings.reload(); return; }
                              } catch { /* not available */ }
                              Alert.alert(t({ en: 'Please restart the app', zh: '请手动重启 App' }), t({ en: 'Close and reopen Agentrix to apply the theme.', zh: '关闭并重新打开 Agentrix 即可应用新主题。' }));
                            })();
                          },
                        },
                      ],
                    );
                    return;
                  }
                  if (item.id === 'api') {
                    navigation.navigate('ApiKeys' as never);
                    return;
                  }
                  if (item.id === 'logs') {
                    const diagnosticsText = getVoiceDiagnosticsText();
                    Alert.alert(
                      t({ en: 'Debug Logs', zh: '调试日志' }),
                      diagnosticsCount > 0
                        ? t({ en: `${diagnosticsCount} diagnostic entries are stored locally. You can share them or clear them here.`, zh: `当前本地已保存 ${diagnosticsCount} 条诊断日志。你可以直接分享或清空。` })
                        : t({ en: 'No diagnostic entries captured yet.', zh: '当前还没有采集到诊断日志。' }),
                      [
                        {
                          text: t({ en: 'Share', zh: '分享' }),
                          onPress: () => {
                            void Share.share({ message: diagnosticsText });
                          },
                        },
                        {
                          text: t({ en: 'Clear', zh: '清空' }),
                          style: 'destructive',
                          onPress: () => {
                            clearVoiceDiagnostics();
                            Alert.alert(t({ en: 'Cleared', zh: '已清空' }), t({ en: 'Diagnostic logs were cleared.', zh: '诊断日志已清空。' }));
                          },
                        },
                        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
                      ],
                    );
                  }
                  if (item.id === 'terms') {
                    void RNLinking.openURL('https://agentrix.top/terms');
                    return;
                  }
                  if (item.id === 'telemetry') {
                    const next = !telemetryOptIn;
                    setAnalyticsOptIn(next);
                    setTelemetryOptIn(next);
                    Alert.alert(
                      t({ en: 'Telemetry', zh: '匿名遥测' }),
                      next
                        ? t({
                            en: 'Anonymous usage events will be sent every 5 minutes (no chat content, no PII). You can turn this off any time.',
                            zh: '匿名使用事件每 5 分钟批量上报，不包含对话内容和个人身份信息。可以随时关闭。',
                          })
                        : t({
                            en: 'Telemetry disabled. Crash reports are still captured to help us fix bugs.',
                            zh: '遥测已关闭。崩溃报告仍会上报以帮助修复 bug。',
                          }),
                    );
                    return;
                  }
                  if (item.id === 'privacy') {
                    void RNLinking.openURL('https://agentrix.top/privacy');
                    return;
                  }
                  if (item.id === 'export-data') {
                    Alert.alert(
                      t({ en: 'Export My Data', zh: '导出我的数据' }),
                      t({
                        en: 'We will email a JSON archive of your account, conversations and points history within 30 days, per GDPR Article 20. Send the request to privacy@agentrix.top from your registered email.',
                        zh: '我们会在 30 天内通过邮件发送一份 JSON 数据归档（账户、对话、积分记录），符合 GDPR 第 20 条。请从你注册的邮箱发邮件到 privacy@agentrix.top。',
                      }),
                      [
                        {
                          text: t({ en: 'Open Mail', zh: '打开邮件' }),
                          onPress: () => {
                            void RNLinking.openURL(
                              'mailto:privacy@agentrix.top?subject=Data Export Request',
                            );
                          },
                        },
                        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
                      ],
                    );
                    return;
                  }
                  if (item.id === 'delete-account') {
                    Alert.alert(
                      t({ en: 'Delete Account', zh: '删除账号' }),
                      t({
                        en: 'Account deletion is permanent. After confirmation we will email you a verification link; once clicked, your account, conversations and points balance will be removed within 7 days. Anything you have listed for sale will be taken down. This action cannot be undone.',
                        zh: '删除账号是不可逆操作。确认后我们会发送验证邮件，点击链接后我们将在 7 天内删除你的账号、对话历史和积分余额，你上架中的商品会被下架。删除后无法恢复。',
                      }),
                      [
                        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
                        {
                          text: t({ en: 'Continue', zh: '继续' }),
                          style: 'destructive',
                          onPress: () => {
                            void RNLinking.openURL(
                              'mailto:privacy@agentrix.top?subject=Account Deletion Request&body=Please delete my account.',
                            );
                          },
                        },
                      ],
                    );
                    return;
                  }
                }}
              >
                <Text style={styles.itemIcon}>{item.icon}</Text>
                <Text style={styles.itemLabel}>{item.label}</Text>
                {item.value ? <Text style={styles.itemValue}>{item.value}</Text> : null}
                <Text style={styles.itemArrow}>›</Text>
              </TouchableOpacity>
            ))}
          </View>
          {group.items.some((item) => item.id === 'notify') && notificationsEnabled ? <PushStatusNotice /> : null}
        </View>
      ))}

      <TouchableOpacity
        style={styles.dangerBtn}
        onPress={() => Alert.alert(t({ en: 'Sign Out', zh: '退出登录' }), t({ en: 'Are you sure?', zh: '确定要退出登录吗？' }), [
          { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
          { text: t({ en: 'Sign Out', zh: '退出登录' }), style: 'destructive', onPress: clearAuth },
        ])}
      >
        <Text style={styles.dangerBtnText}>{t({ en: 'Sign Out', zh: '退出登录' })}</Text>
      </TouchableOpacity>
      {STAGING_SWITCH_BUILD ? <StagingSwitchModal visible={stagingSwitchOpen} onClose={() => setStagingSwitchOpen(false)} /> : null}
    </ScrollView>
  );
}

function makeStyles(c: Palette) { return StyleSheet.create({
  container: { flex: 1, backgroundColor: c.bgPrimary },
  content: { padding: 16, paddingBottom: 40, gap: 20 },
  group: { gap: 8 },
  groupTitle: { fontSize: 12, fontWeight: '700', color: c.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, paddingLeft: 4 },
  groupItems: { backgroundColor: c.bgCard, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: c.border },
  item: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: c.border },
  itemIcon: { fontSize: 18, width: 26 },
  itemLabel: { flex: 1, fontSize: 15, color: c.textPrimary },
  itemValue: { fontSize: 13, color: c.textMuted },
  itemArrow: { fontSize: 20, color: c.textMuted },
  dangerBtn: { alignItems: 'center', padding: 14, backgroundColor: c.bgCard, borderRadius: 14, borderWidth: 1, borderColor: c.error + '55' },
  dangerBtnText: { color: c.error, fontWeight: '700', fontSize: 15 },
  // ── UI Mode ──
  modeCard: {
    backgroundColor: c.bgCard, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: c.border, gap: 10,
  },
  modeDesc: { fontSize: 13, color: c.textMuted },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10,
    backgroundColor: c.bgSecondary, borderWidth: 1, borderColor: c.border, gap: 4,
  },
  modeBtnActive: { borderColor: c.accent, backgroundColor: c.accent + '15' },
  modeIcon: { fontSize: 22 },
  modeLabel: { fontSize: 11, fontWeight: '600', color: c.textMuted },
  modeLabelActive: { color: c.accent },
  modeCurrentDesc: { fontSize: 12, color: c.textSecondary, paddingTop: 2 },
  subsectionTitle: { fontSize: 12, fontWeight: '700', color: c.textSecondary, marginTop: 2 },
  engineBtn: { flexBasis: 0 },
  actionRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.accent,
    backgroundColor: c.accent + '18',
  },
  actionBtnDisabled: { opacity: 0.45 },
  actionBtnText: { color: c.textPrimary, fontSize: 13, fontWeight: '700' },
  localStatusText: { fontSize: 12, color: c.textSecondary, lineHeight: 18 },
  textInput: {
    backgroundColor: c.bgSecondary,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
    color: c.textPrimary,
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: c.bgSecondary,
  },
  toggleRowActive: {
    borderColor: c.accent,
    backgroundColor: c.accent + '12',
  },
  toggleLabel: { color: c.textPrimary, fontSize: 13, fontWeight: '600' },
  toggleValue: { color: c.textMuted, fontSize: 12 },
  toggleValueActive: { color: c.accent },
  secondaryBtn: {
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bgSecondary,
  },
  secondaryBtnText: { color: c.textPrimary, fontSize: 13, fontWeight: '600' },
}); }
