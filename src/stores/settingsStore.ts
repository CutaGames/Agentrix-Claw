// 设置 Store
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage } from './mmkvStorage';
import { API_BASE, APP_ENV } from '../config/env';
import type { LocalWakeWordModel, WakeWordEngine } from '../services/localWakeWord.service';

type Environment = 'sandbox' | 'production';

/** Progressive UI complexity — controls which features are visible */
export type UiComplexity = 'beginner' | 'advanced' | 'professional';

/** Model ID — now a plain string to support dynamic models from backend providers */
export type ModelId = string;

export interface WakeWordSettings {
  enabled: boolean;
  engine: WakeWordEngine;
  fallbackPhrases: string[];
  displayName: string;
  sensitivity: number;
  localModel: LocalWakeWordModel | null;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  icon: string;
  badge?: string; // e.g. 'Default', 'Fast', 'Pro'
  availability: 'available' | 'coming_soon' | 'requires_key';
  costTier: string;
  selectionId?: string;
  /** How the server bills it; kept with the offline copy so the picker's billing tag survives (m154). */
  billingType?: 'platform' | 'subscription' | 'api-key';
  providerName?: string;
}

/**
 * The models on this phone. Cloud models come only from the server (or the copy of its last list kept by
 * `services/serverModelList.ts`); the phone no longer carries a built-in cloud list (m154 fix 2).
 */
export const SUPPORTED_MODELS: ModelOption[] = [
  { id: 'gemma-4-2b',       label: 'Gemma 4 E2B (端侧本地)',         provider: 'On-device',         icon: '📱', badge: 'Local', availability: 'available', costTier: 'free' },
  { id: 'qwen3.5-omni-light', label: 'Qwen 3.5 Omni Light (测试)',   provider: 'On-device',         icon: '🎙️', badge: 'Local Audio', availability: 'coming_soon', costTier: 'free' },
  { id: 'qwen2.5-omni-3b',  label: 'Qwen 2.5 Omni 3B (端侧音频)',   provider: 'On-device',         icon: '🎙️', badge: 'Local Audio', availability: 'available', costTier: 'free' },
];

export type LocalAiStatus = 'not_downloaded' | 'downloading' | 'ready' | 'error';

/**
 * User-level execution policy that governs whether a chat turn runs on the
 * on-device model, in the cloud, or is dispatched automatically by the
 * classifier. Defaults to `auto`.
 */
export type ExecutionMode = 'local-only' | 'auto' | 'cloud-only';

interface SettingsState {
  customApiKeys: Record<string, string>;
  setCustomApiKey: (provider: string, key: string) => void;
  // 环境配置
  environment: Environment;
  apiBaseUrl: string;
  
  // AI Model
  selectedModelId: ModelId;

  /** Tri-tier execution policy. */
  executionMode: ExecutionMode;

  // Local AI Model (端侧 Gemma)
  localAiEnabled: boolean;
  localAiStatus: LocalAiStatus;
  localAiModelId: string;
  localAiProgress: number; // 0-100 download progress
  
  // Progressive UI complexity
  uiComplexity: UiComplexity;

  wakeWordConfig: WakeWordSettings;

  // Voice / TTS settings
  /** Prefer on-device speech recognition / playback when possible */
  preferOnDeviceVoice: boolean;
  /** TTS playback speed multiplier (0.8 - 1.5, default 1.0) */
  speechRate: number;
  /** VAD silence timeout in ms before auto-send (800 - 3000, default 1800) */
  silenceTimeoutMs: number;
  
  // 通知设置
  notificationsEnabled: boolean;
  /** M-24: the 打开通知 card on 需要你 was closed with 不用了. */
  notificationPromptDismissed: boolean;
  airdropNotifications: boolean;
  earningsNotifications: boolean;
  paymentNotifications: boolean;
  
  // 安全设置
  biometricEnabled: boolean;
  
  // Actions
  setEnvironment: (env: Environment) => void;
  setApiBaseUrl: (url: string) => void;
  setSelectedModel: (modelId: ModelId) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setLocalAiEnabled: (enabled: boolean) => void;
  setLocalAiStatus: (status: LocalAiStatus) => void;
  setLocalAiModelId: (modelId: string) => void;
  setLocalAiProgress: (progress: number) => void;
  setUiComplexity: (level: UiComplexity) => void;
  setWakeWordConfig: (patch: Partial<WakeWordSettings>) => void;
  resetWakeWordConfig: () => void;
  setPreferOnDeviceVoice: (enabled: boolean) => void;
  setSpeechRate: (rate: number) => void;
  setSilenceTimeoutMs: (ms: number) => void;
  toggleNotifications: (enabled: boolean) => void;
  dismissNotificationPrompt: () => void;
  toggleBiometric: (enabled: boolean) => void;
}

const API_URLS = {
  sandbox: 'https://staging-api.agentrix.top/api',
  production: 'https://api.agentrix.top/api',
  local: 'http://localhost:3001/api',
};

const DEFAULT_ENVIRONMENT: Environment = APP_ENV === 'production' ? 'production' : 'sandbox';

const DEFAULT_WAKE_WORD_CONFIG: WakeWordSettings = {
  // Off until turned on in 设置 → 唤醒词: while it is on, a signed-in Android phone listens through the microphone
  // whenever the app is in the background (C-14 F-3). A phone that already saved a choice keeps it.
  enabled: false,
  engine: 'auto',
  fallbackPhrases: [
    'Hey Agentrix',
    'Hi Agentrix',
    'Agentrix',
    'Hey Agent Tricks',
    'Hi Agent Tricks',
    'Agent Tricks',
    'Hey Agent Rix',
    'Agent Rix',
    '嘿 Agentrix',
    '你好 Agentrix',
  ],
  displayName: 'Hey Agentrix',
  sensitivity: 0.65,
  localModel: null,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      environment: DEFAULT_ENVIRONMENT,
      apiBaseUrl: API_BASE,

      customApiKeys: {} as Record<string, string>,
      setCustomApiKey: (provider: string, key: string) => set((state) => ({
        customApiKeys: { ...state.customApiKeys, [provider]: key },
      })),
      
      // Means "not picked": the chat page then sends the Agent's own model, and the bar names the server's choice.
      selectedModelId: 'claude-haiku-4-5' as ModelId,

      executionMode: 'auto' as ExecutionMode,

      localAiEnabled: false,
      localAiStatus: 'not_downloaded' as LocalAiStatus,
      localAiModelId: 'gemma-4-2b',
      localAiProgress: 0,

      uiComplexity: 'beginner' as UiComplexity,
      wakeWordConfig: DEFAULT_WAKE_WORD_CONFIG,

      preferOnDeviceVoice: true,
      speechRate: 1.0,
      silenceTimeoutMs: 1800,
      
      notificationsEnabled: false,
      notificationPromptDismissed: false,
      airdropNotifications: false,
      earningsNotifications: false,
      paymentNotifications: false,
      
      biometricEnabled: false,
      
      setEnvironment: (env) => set({ 
        environment: env,
        apiBaseUrl: API_URLS[env] || API_BASE,
      }),
      
      setApiBaseUrl: (url) => set({ apiBaseUrl: url }),
      
      setSelectedModel: (modelId) => set({ selectedModelId: modelId }),

      setExecutionMode: (mode) => set({ executionMode: mode }),

      setLocalAiEnabled: (enabled) => set({ localAiEnabled: enabled }),
      setLocalAiStatus: (status) => set({ localAiStatus: status }),
      setLocalAiModelId: (modelId) => set({ localAiModelId: modelId }),
      setLocalAiProgress: (progress) => set({ localAiProgress: progress }),

      setUiComplexity: (level) => set({ uiComplexity: level }),

      setWakeWordConfig: (patch) => set((state) => ({
        wakeWordConfig: {
          ...state.wakeWordConfig,
          ...patch,
        },
      })),

      resetWakeWordConfig: () => set({ wakeWordConfig: DEFAULT_WAKE_WORD_CONFIG }),

      setPreferOnDeviceVoice: (enabled) => set({ preferOnDeviceVoice: enabled }),
      setSpeechRate: (rate) => set({ speechRate: Math.max(0.8, Math.min(1.5, rate)) }),
      setSilenceTimeoutMs: (ms) => set({ silenceTimeoutMs: Math.max(800, Math.min(3000, ms)) }),

      toggleNotifications: (enabled) => set({ 
        notificationsEnabled: enabled,
        airdropNotifications: enabled,
        earningsNotifications: enabled,
        paymentNotifications: enabled,
      }),
      dismissNotificationPrompt: () => set({ notificationPromptDismissed: true }),
      
      toggleBiometric: (enabled) => set({ biometricEnabled: enabled }),
    }),
    {
      name: 'agentrix-settings-storage',
      storage: createJSONStorage(() => mmkvStorage),
      version: 5,
      migrate: (persistedState: any, version) => {
        if (!persistedState || version >= 5) {
          return persistedState;
        }

        let nextState = { ...persistedState };

        if (version < 3) {
          nextState = {
            ...nextState,
            notificationsEnabled: false,
            airdropNotifications: false,
            earningsNotifications: false,
            paymentNotifications: false,
            wakeWordConfig: {
              ...DEFAULT_WAKE_WORD_CONFIG,
              ...(persistedState.wakeWordConfig || {}),
            },
          };
        }

        if (version < 4) {
          nextState = {
            ...nextState,
            preferOnDeviceVoice: true,
          };
        }

        if (version < 5) {
          nextState = {
            ...nextState,
            executionMode: 'auto' as ExecutionMode,
          };
        }

        return nextState;
      },
    }
  )
);
