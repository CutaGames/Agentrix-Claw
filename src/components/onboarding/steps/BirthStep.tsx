/**
 * BirthStep — the first run's first step: welcome, then the Agent's name, then the Agent is made in the cloud.
 *
 * spec:   .kiro/specs/soul-companion-onboarding/{requirements,design}.md (task 3.3, R2.1 / R2.4–R2.8)
 *
 * O-07 (12-06 inventory, E335; phone 1.5.3): the phone says what the web and the desktop say (E330), 「你的 Agent」. It
 * used to be 「诞生你的 AI」 with a pet look to pick (灵狐 by default, 换一个 / 拍一张 / 去市场选) and 「赋予它灵魂」
 * with an awakening animation. Now:
 *   - welcome: what the Agent is (the same one on the phone, the web and the computer) → 开始;
 *   - name: the name field; empty means the default, the account's nickname and 「的助手」 (defaultAgentName.ts);
 *     创建我的 Agent → `provisionCloudAgent({ name, llmProvider })` (R2.4);
 *   - creating: a plain "being made" screen while `getInstanceById` is polled every 3 s, 90 s at most (R2.6); an
 *     early failure says so at once (R2.6a); the name is kept for a retry;
 *   - done (the instance answers and is usable) → setBirth({ instanceId, petName: name }) → onComplete() (R2.7).
 * With M0 the first run then goes to 连接你的电脑 (m0FirstRun.ts); 「跳过」 ends the first run on every screen of this
 * step except the creating one.
 *
 * Reuses `provisionCloudAgent` / `getInstanceById` (openclaw.service) and `mapRawInstance` + authStore, the same
 * landing as CloudDeployScreen.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StepScaffold } from '../StepScaffold';
import type { SoulBirthStepProps } from '../types';
import { AGENT_NAME_MAX_LEN, defaultAgentName } from '../defaultAgentName';
import { colors } from '../../../theme/colors';
import {
  provisionCloudAgent,
  getInstanceById,
  findOwnCloudInstance,
  type OpenClawInstanceInfo,
} from '../../../services/openclaw.service';
import {
  isNetworkFailure,
  OFFLINE_TEXT,
  REQUEST_DEADLINE_MS,
  withRequestDeadline,
} from '../../../services/connectivity';
import { mapRawInstance } from '../../../services/auth';
import { refreshResolvedModel } from '../../../services/instanceResolvedModel';
import { useAuthStore } from '../../../stores/authStore';
import { useSoulBirthStore } from '../../../stores/soulBirthStore';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';

// ── Tuning constants (Design §3.1) ───────────────────────────────────────────
const POLL_INTERVAL_MS = 3_000; // 轮询 getInstanceById 间隔
const HARD_TIMEOUT_MS = 90_000; // 硬超时(R2.6)

const PROVISION_FAILED_TEXT = { zh: '没能在云端创建，请稍后再试。', en: 'It could not be made in the cloud. Please try again later.' };

type Phase = 'welcome' | 'setup' | 'creating' | 'failed';

/** 实例是否已可用:active 或已分配 instanceUrl(与 CloudDeployScreen 同款判定)。 */
function isAwake(info: OpenClawInstanceInfo | null | undefined): boolean {
  if (!info) return false;
  return info.status === 'active' || !!info.instanceUrl;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function BirthStep({ onComplete, onSkip }: SoulBirthStepProps) {
  const setBirth = useSoulBirthStore((s) => s.setBirth);
  const addInstance = useAuthStore((s) => s.addInstance);
  const setActiveInstance = useAuthStore((s) => s.setActiveInstance);
  const nickname = useAuthStore((s) => s.user?.nickname);
  const { t } = useI18n();

  // A name already typed (a retry after the app was closed) skips the welcome.
  const [petName, setPetName] = useState(() => useSoulBirthStore.getState().petName ?? '');
  const [phase, setPhase] = useState<Phase>(() => (useSoulBirthStore.getState().petName ? 'setup' : 'welcome'));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const defaultName = t(defaultAgentName(nickname));
  const effectiveName = petName.trim() || defaultName;

  // 卸载时取消任何在途轮询(避免 setState-after-unmount / 串味)。
  const cancelledRef = useRef(false);
  useEffect(() => {
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  // ── 成功落地(R2.7 / R2.8) ───────────────────────────────────────────────
  const finishSuccess = useCallback(
    (info: OpenClawInstanceInfo, name: string) => {
      // 复用 CloudDeployScreen 落地:登记实例并设为活跃,使后续段可用。
      try {
        const instance = mapRawInstance(info, {
          name,
          instanceUrl: info.instanceUrl || `cloud-${info.id}.openclaw.app`,
          deployType: 'cloud',
        });
        addInstance(instance);
        setActiveInstance(instance.id);
        void refreshResolvedModel(instance.id);
      } catch {
        /* 登记失败不阻塞主线:实例已在后端创建,getMyInstances 仍可回填(主线必达)。 */
      }
      // 持久化 birth 段产出(名称作为展示名,R2.8;实例 id,R2.7)。
      setBirth({ instanceId: info.id, petName: name });
      onComplete();
    },
    [addInstance, setActiveInstance, setBirth, onComplete],
  );

  // ── provision + 轮询(Design §3.1) ───────────────────────────────────────
  const runProvision = useCallback(async () => {
    const name = effectiveName;
    cancelledRef.current = false;
    setErrorMsg(null);
    setPhase('creating');
    // 立即持久化名称:即便中途被杀进程,重进也保留用户输入(R2.6/R2.6a)。
    setBirth({ petName: name });

    const deadline = Date.now() + HARD_TIMEOUT_MS;
    // 每个请求都限时(F-6):断网时请求会一直挂着,硬超时只在两次轮询之间才查得到。
    const left = () => Math.max(1, Math.min(REQUEST_DEADLINE_MS, deadline - Date.now()));
    try {
      const result = await withRequestDeadline(() => provisionCloudAgent({ name, llmProvider: 'default' }), left()).catch(
        async (e: unknown) => {
          // 上次的请求到了服务器、只丢了回话:每人只留一个云端实例,这次会被挡回,名下那个就是它。
          if (isNetworkFailure(e)) throw e;
          const existing = await findOwnCloudInstance(left());
          if (!existing) throw e;
          return existing;
        },
      );
      if (cancelledRef.current) return;

      let info: OpenClawInstanceInfo = result;
      // 轮询直到可用或硬超时(R2.6b)。
      while (!isAwake(info) && Date.now() < deadline) {
        await sleep(POLL_INTERVAL_MS);
        if (cancelledRef.current) return;
        try {
          info = await withRequestDeadline(() => getInstanceById(result.id), left());
          if (cancelledRef.current) return;
          if (info.status === 'error') {
            // 提前失败:立即提示,不必等满 90s(R2.6a)。
            setErrorMsg(t({ en: 'Something went wrong while it was being made.', zh: '创建的时候出了点问题。' }));
            setPhase('failed');
            return;
          }
        } catch {
          /* 轮询瞬时失败:继续轮询,直至可用或硬超时(R2.6b)。 */
        }
      }

      if (cancelledRef.current) return;
      if (isAwake(info)) {
        finishSuccess(info, name);
      } else {
        // 90s 硬超时仍无结果(R2.6)。
        setErrorMsg(t({ en: 'This took too long. The cloud is not ready yet.', zh: '等得太久了，云端还没准备好。' }));
        setPhase('failed');
      }
    } catch (e: any) {
      if (cancelledRef.current) return;
      // provision 调用本身提前失败(R2.6a);没等到服务器回话时说是网络(F-6)。
      setErrorMsg(isNetworkFailure(e) ? t(OFFLINE_TEXT) : e?.message || t(PROVISION_FAILED_TEXT));
      setPhase('failed');
    }
  }, [effectiveName, setBirth, finishSuccess, t]);

  // ── 渲染:创建中(全屏,无进度条 R2.5,无跳过 R2.6b) ─────────────────────────
  if (phase === 'creating') {
    return (
      <SafeAreaView style={styles.creatingFill} edges={['top', 'bottom']}>
        <View style={styles.creatingBody}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.creatingTitle}>{t({ en: 'Making your Agent', zh: '正在创建你的 Agent' })}</Text>
          <Text style={styles.creatingCopy}>
            {t({ en: 'It is being set up in the cloud. This usually takes less than a minute.', zh: '正在云端准备，一般不到一分钟。' })}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // ── 渲染:失败重试(保留名称,R2.6/R2.6a) ───────────────────────────────────
  if (phase === 'failed') {
    const tryAgain = t({ en: 'Try again', zh: '再试一次' });
    return (
      <StepScaffold
        title={t({ en: 'Not ready yet', zh: '还没建好' })}
        subtitle={errorMsg || t({ en: 'Something went wrong in the cloud.', zh: '云端出了点问题。' })}
        onSkip={onSkip}
      >
        <View style={styles.failCard}>
          <Text style={styles.failName}>{effectiveName}</Text>
          <Text style={styles.failHint}>
            {t({ en: 'The name is kept, so you can try again right away.', zh: '名字已保留，可以直接重试。' })}
          </Text>
        </View>
        <Pressable style={styles.primaryBtn} onPress={runProvision} accessibilityRole="button" accessibilityLabel={tryAgain}>
          <Text style={styles.primaryBtnText}>{tryAgain}</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryBtn}
          onPress={() => setPhase('setup')}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Go back and change the name', zh: '返回修改名字' })}
        >
          <Text style={styles.secondaryBtnText}>{t({ en: 'Change the name', zh: '改个名字' })}</Text>
        </Pressable>
      </StepScaffold>
    );
  }

  // ── 渲染:起名(setup) ─────────────────────────────────────────────────────
  if (phase === 'setup') {
    const createAgent = t({ en: 'Create my Agent', zh: '创建我的 Agent' });
    return (
      <StepScaffold
        title={t({ en: 'Name your Agent', zh: '给你的 Agent 起个名字' })}
        subtitle={t({ en: 'Leave it empty to use the name shown in the box.', zh: '不填就用框里的名字。' })}
        onSkip={onSkip}
      >
        <Text style={styles.label}>{t({ en: "Your Agent's name", zh: 'Agent 的名字' })}</Text>
        <TextInput
          testID="birth-name-input"
          style={styles.input}
          placeholder={defaultName}
          placeholderTextColor={colors.textMuted}
          value={petName}
          onChangeText={setPetName}
          maxLength={AGENT_NAME_MAX_LEN}
          returnKeyType="done"
          accessibilityLabel={t({ en: "Your Agent's name", zh: 'Agent 的名字' })}
        />
        <Pressable
          style={styles.primaryBtn}
          onPress={runProvision}
          accessibilityRole="button"
          accessibilityLabel={createAgent}
          accessibilityHint={t({ en: 'Makes your Agent in the cloud with this name', zh: '用这个名字在云端创建你的 Agent' })}
        >
          <Text style={styles.primaryBtnText}>{createAgent}</Text>
        </Pressable>
      </StepScaffold>
    );
  }

  // ── 渲染:欢迎(welcome) ───────────────────────────────────────────────────
  const start = t({ en: 'Start', zh: '开始' });
  return (
    <StepScaffold
      title={t({ en: 'Welcome to Agentrix', zh: '欢迎使用 Agentrix' })}
      subtitle={t({
        en: 'Your Agent is the same on your phone, the web and your computer, with one account. First, give it a name.',
        zh: '你的 Agent 在手机、网页和电脑上都是同一个，用同一个账号登录。先给它起个名字。',
      })}
      onSkip={onSkip}
    >
      <Pressable style={styles.primaryBtn} onPress={() => setPhase('setup')} accessibilityRole="button" accessibilityLabel={start}>
        <Text style={styles.primaryBtnText}>{start}</Text>
      </Pressable>
    </StepScaffold>
  );
}

export default BirthStep;

const styles = themedStyles(() => StyleSheet.create({
  // setup
  label: {
    alignSelf: 'flex-start',
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  input: {
    width: '100%',
    backgroundColor: colors.input,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    color: colors.textPrimary,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 24,
  },
  primaryBtn: {
    width: '100%',
    // T7 r1: 44 is the touch-target floor.
    minHeight: 44,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 44,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  secondaryBtnText: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  // creating
  creatingFill: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  creatingBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  creatingTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 24,
    marginBottom: 12,
  },
  creatingCopy: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  // failed
  failCard: {
    alignItems: 'center',
    marginBottom: 24,
  },
  failName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
  },
  failHint: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 6,
  },
}));
