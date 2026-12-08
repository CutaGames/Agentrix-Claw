/**
 * DesktopBanner — 移动端「解锁专业能力 · 连接电脑」跨端常驻 banner(Requirement 7,Design §6)。
 *
 * spec:   .kiro/specs/soul-companion-onboarding/{requirements,design}.md
 * task:   4.1(Requirements 7.1, 7.2, 7.3, 7.3a, 7.4,Design §6)
 *
 * 行为(Design §6):
 *   - 常驻入口(R7.1):移动端主界面常驻;`variant='persistent'` 折叠为一条卡片,点按展开。
 *   - 展开介绍多端特色(R7.2):手机端=陪伴/查询/管日程;桌面端=Computer Use、vibe coding;
 *     同一灵魂、同一份记忆跨端同步。
 *   - 首连(未配对过):「连接电脑」→ 步骤 +「把下载地址发到电脑」/ 下载页:装桌面端,用这个账号登录。
 *     手机上不出二维码:服务器的 bind-session 不回 `qrData`,也没有任何地方把它标成已确认,
 *     桌面端也没有扫码的地方。方向是反的:桌面端登录页出二维码,手机「扫一扫」扫它
 *     (`ScanScreen`),所以宿主页能打开扫码页时(`onScan`)再给一个「扫一扫」。
 *   - 已配对过(R7.3a):跳过首连引导,直接展示跨端状态/管理入口(presence 设备列表)。
 *
 * 复用(不重写):
 *   - `detectDesktopPairedBefore`(onboarding/externalFacts)——与 Soul_Birth 编排器共用的
 *     单一「曾配对桌面端」检测路径(R7.3a)。
 *   - `queryPresence` / `subscribePresence`(presence.service)——已配对视图的设备在线列表
 *     (R8.5;失败/无 socket.io 静默降级)。
 *
 * 与编排器衔接(Task 4.2 拥有):本组件以 `variant='embedded'` + `onLater` 暴露干净 API,
 * 供 `ConnectDesktopStep` 内嵌首连引导。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Linking,
  ScrollView,
  Share,
} from 'react-native';
import { colors } from '../../theme/colors';
import { useAuthStore } from '../../stores/authStore';
import { useSoulBirthStore } from '../../stores/soulBirthStore';
import { detectDesktopPairedBefore } from '../onboarding/externalFacts';
import {
  queryPresence,
  subscribePresence,
  type PresenceDevice,
  type DevicePresence,
  type PresenceSubscription,
} from '../../services/presence.service';
import { themedStyles } from '../../theme/useTheme';
import { useI18n } from '../../stores/i18nStore';

/** 桌面端下载页(与 LocalDeployScreen / LocalConnectScreen 既有链接一致)。 */
const DOWNLOAD_PAGE_URL = 'https://agentrix.top/download';
/** 手机上装不了桌面端安装包:经系统分享把下载页地址发到电脑(微信文件传输助手、邮件等)。 */
const SEND_TO_COMPUTER = { zh: '把下载地址发到电脑', en: 'Send link to computer' };
const SEND_TO_COMPUTER_MESSAGE = {
  zh: `在电脑上打开这个地址，下载 Agentrix 桌面端：${DOWNLOAD_PAGE_URL}`,
  en: `Open this on your computer to download the Agentrix desktop app: ${DOWNLOAD_PAGE_URL}`,
};

/** 首连步骤:装桌面端,再用这个账号登录(桌面端登录页给的几种方式)。 */
const PAIRING_STEPS: { zh: string; en: string }[] = [
  {
    zh: '在电脑上打开 agentrix.top/download，下载并安装 Agentrix 桌面端',
    en: 'On your computer, open agentrix.top/download, then download and install the Agentrix desktop app',
  },
  {
    zh: '打开桌面端，用这个账号登录：在浏览器里登录、用邮箱验证码都行',
    en: 'Open the desktop app and sign in with this account, in your browser or with an email code',
  },
];

/** 宿主页能打开扫码页时多给的一步。 */
const SCAN_STEP = {
  zh: '也可以直接扫：点下面「扫一扫」，扫桌面端登录页上的二维码，桌面端就用这个账号登录了',
  en: 'Or scan instead: tap Scan below and scan the QR code on the desktop sign-in page; the desktop app signs in with this account',
};
const SCAN = { zh: '扫一扫', en: 'Scan' };

/** 多端特色介绍(R7.2)。 */
const MOBILE_FEATURES = { zh: '陪伴 · 随时问答 · 管日程/邮件', en: 'Company · Answers anytime · Calendar and email' };
// T7 r1 (10-16): plain words instead of "Computer Use · vibe coding" on a Chinese screen.
const DESKTOP_FEATURES = { zh: '帮你操作电脑 · 写代码 · 处理文件', en: 'Works your computer · Writes code · Handles files' };

const CONNECT_LATER = { zh: '稍后连接', en: 'Connect later' };

// ── Types ─────────────────────────────────────────────────────────────────────
export interface DesktopBannerProps {
  /**
   * 展示形态:
   *  - `persistent`(默认):主界面常驻折叠条,点按展开(R7.1)。
   *  - `embedded`:供 onboarding `ConnectDesktopStep`(Task 4.2)内嵌——默认展开,
   *    直接呈现介绍 + 首连引导,不渲染折叠态。
   */
  variant?: 'persistent' | 'embedded';
  /**
   * 打开手机的扫码页,去扫桌面端登录页上的二维码。不传就不出「扫一扫」:首次引导盖在
   * 导航上面,从那里打开的扫码页会被挡住。
   */
  onScan?: () => void;
  /**
   * 可选「稍后连接」入口。`embedded` 模式渲染为按钮(Task 4.2 接 `onComplete`,R7.6);
   * `persistent` 模式忽略。
   */
  onLater?: () => void;
  /**
   * 覆盖用于查询 presence / 跨端状态的实例 id;省略则取
   * `authStore.activeInstance.id ?? soulBirthStore.instanceId`。
   */
  instanceId?: string | null;
}

/** banner 内部视图状态机。 */
type Mode = 'collapsed' | 'intro' | 'steps' | 'paired';

// ── Helpers ─────────────────────────────────────────────────────────────────────
const DEVICE_LABEL: Record<PresenceDevice, { zh: string; en: string }> = {
  mobile: { zh: '📱 手机', en: '📱 Phone' },
  desktop: { zh: '🖥 电脑', en: '🖥 Computer' },
};

/** lastSeen(epoch ms)→ 人类可读相对时间。 */
function formatLastSeen(lastSeen: number, t: (desc: { zh: string; en: string }) => string): string {
  const diff = Date.now() - lastSeen;
  const sec = Math.floor(diff / 1000);
  if (!Number.isFinite(diff) || diff < 0 || sec < 60) return t({ en: 'just now', zh: '刚刚' });
  const min = Math.floor(sec / 60);
  if (min < 60) return t({ en: `${min} min ago`, zh: `${min} 分钟前` });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t({ en: `${hr} h ago`, zh: `${hr} 小时前` });
  const days = Math.floor(hr / 24);
  return t({ en: `${days} d ago`, zh: `${days} 天前` });
}

const openUrl = (url: string) => {
  void Linking.openURL(url).catch(() => {
    /* 打开外链失败静默吞掉:不阻塞 banner。 */
  });
};

const shareToComputer = (message: string) => {
  void Share.share({ message }).catch(() => {
    /* 分享面板打不开也静默:不阻塞 banner。 */
  });
};

export function DesktopBanner({
  variant = 'persistent',
  onScan,
  onLater,
  instanceId: instanceIdProp,
}: DesktopBannerProps) {
  const { t, language } = useI18n();
  // 有效实例 id:props 覆盖 → 活跃实例 → birth 段产出实例。
  const activeInstanceId = useAuthStore((s) => s.activeInstance?.id ?? null);
  const soulBirthInstanceId = useSoulBirthStore((s) => s.instanceId);
  const effectiveInstanceId = useMemo(
    () => instanceIdProp ?? activeInstanceId ?? soulBirthInstanceId ?? null,
    [instanceIdProp, activeInstanceId, soulBirthInstanceId],
  );

  // 初始视图:persistent 折叠;embedded 直接展开介绍(检测完成后可能切到 paired)。
  const [mode, setMode] = useState<Mode>(variant === 'embedded' ? 'intro' : 'collapsed');
  const [pairedBefore, setPairedBefore] = useState<boolean>(false);
  const [presences, setPresences] = useState<DevicePresence[]>([]);

  const presenceSubRef = useRef<PresenceSubscription | null>(null);

  // 卸载时清理 presence 订阅,避免悬挂资源。
  useEffect(() => {
    return () => {
      presenceSubRef.current?.disconnect();
      presenceSubRef.current = null;
    };
  }, []);

  // ── 挂载时检测「曾配对桌面端」(R7.3a)。失败默认未配对,不阻塞(主线必达)。──────────
  useEffect(() => {
    let cancelled = false;
    detectDesktopPairedBefore()
      .then((paired) => {
        if (cancelled) return;
        setPairedBefore(paired);
        // embedded:已配对 → 直接展示跨端状态(跳过首连引导,R7.3a)。
        if (variant === 'embedded' && paired) setMode('paired');
      })
      .catch(() => {
        /* 检测失败 → 维持未配对态,首连引导照常可用。 */
      });
    return () => {
      cancelled = true;
    };
  }, [variant]);

  // ── 已配对视图:查询 + 订阅 presence 设备列表(R8.5)。──────────────────────────────
  useEffect(() => {
    if (mode !== 'paired' || !effectiveInstanceId) return;
    let cancelled = false;

    queryPresence(effectiveInstanceId)
      .then((snap) => {
        if (!cancelled) setPresences(snap.presences);
      })
      .catch(() => {
        /* 查询失败:设备列表留空,UI 给出降级文案,不阻塞。 */
      });

    const sub = subscribePresence({
      instanceId: effectiveInstanceId,
      onUpdate: (update) => {
        if (!cancelled) setPresences(update.presences);
      },
    });
    presenceSubRef.current = sub;

    return () => {
      cancelled = true;
      sub.disconnect();
      presenceSubRef.current = null;
    };
  }, [mode, effectiveInstanceId]);

  const showSteps = useCallback(() => {
    setMode('steps');
  }, []);

  // 展开折叠条(persistent):已配对 → 直接跨端状态;否则 → 介绍 + 首连入口。
  const expand = useCallback(() => {
    setMode(pairedBefore ? 'paired' : 'intro');
  }, [pairedBefore]);

  const collapse = useCallback(() => {
    setMode('collapsed');
  }, []);

  // ── 渲染 ──────────────────────────────────────────────────────────────────────

  // 折叠态(persistent,R7.1):一条常驻入口卡片。
  if (mode === 'collapsed') {
    return (
      <Pressable
        style={styles.collapsedCard}
        onPress={expand}
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Unlock pro features: connect your computer', zh: '解锁专业能力，连接电脑' })}
      >
        <Text style={styles.collapsedIcon}>🖥</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.collapsedTitle}>
            {t({ en: 'Unlock pro features · Connect your computer', zh: '解锁专业能力 · 连接电脑' })}
          </Text>
          <Text style={styles.collapsedSubtitle}>
            {pairedBefore
              ? t({ en: 'See and manage which devices are online', zh: '查看跨端在线状态与管理' })
              : t({ en: 'Your same Agent on your computer, with every memory in sync', zh: '电脑上也是你的同一个 Agent，记忆全程同步' })}
          </Text>
        </View>
        <Text style={styles.collapsedArrow}>›</Text>
      </Pressable>
    );
  }

  // 展开容器(intro / steps / paired 共用外壳)。
  return (
    <View style={styles.expandedCard}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t({ en: '🖥 Connect your computer', zh: '🖥 连接你的电脑' })}</Text>
        {variant === 'persistent' ? (
          <Pressable
            onPress={collapse}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Hide', zh: '收起' })}
          >
            <Text style={styles.collapseText}>{t({ en: 'Hide', zh: '收起' })}</Text>
          </Pressable>
        ) : null}
      </View>

      {/* 多端特色介绍(R7.2)——所有展开视图都展示,强化「同一个 Agent 跨端」叙事(O-07)。 */}
      <View style={styles.featureBlock}>
        <View style={styles.featureRow}>
          <Text style={[styles.featureDevice, language === 'en' && styles.featureDeviceEn]}>
            {t(DEVICE_LABEL.mobile)}
          </Text>
          <Text style={styles.featureDesc}>{t(MOBILE_FEATURES)}</Text>
        </View>
        <View style={styles.featureRow}>
          <Text style={[styles.featureDevice, language === 'en' && styles.featureDeviceEn]}>
            {t(DEVICE_LABEL.desktop)}
          </Text>
          <Text style={styles.featureDesc}>{t(DESKTOP_FEATURES)}</Text>
        </View>
        <Text style={styles.featureSync}>
          {t({ en: 'Same Agent, same memories, synced live across devices.', zh: '同一个 Agent、同一份记忆，跨端实时同步。' })}
        </Text>
      </View>

      {mode === 'intro' ? <IntroActions onConnect={showSteps} onLater={onLater} /> : null}

      {mode === 'steps' ? <StepsView onScan={onScan} onLater={onLater} /> : null}

      {mode === 'paired' ? (
        <PairedView
          hasInstance={!!effectiveInstanceId}
          presences={presences}
          onLater={onLater}
        />
      ) : null}
    </View>
  );
}

export default DesktopBanner;

// ── Sub-views ────────────────────────────────────────────────────────────────

/** intro:介绍后的「连接电脑」CTA(R7.3 入口)。 */
function IntroActions({
  onConnect,
  onLater,
}: {
  onConnect: () => void;
  onLater?: () => void;
}) {
  const { t } = useI18n();
  const connect = t({ en: 'Connect computer', zh: '连接电脑' });
  return (
    <View>
      <Pressable
        style={styles.primaryBtn}
        onPress={onConnect}
        accessibilityRole="button"
        accessibilityLabel={connect}
      >
        <Text style={styles.primaryBtnText}>{connect}</Text>
      </Pressable>
      {onLater ? (
        <Pressable
          style={styles.laterBtn}
          onPress={onLater}
          accessibilityRole="button"
          accessibilityLabel={t(CONNECT_LATER)}
        >
          <Text style={styles.laterText}>{t(CONNECT_LATER)} →</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** steps:步骤 + 下载链接;宿主能打开扫码页时再给「扫一扫」。 */
function StepsView({
  onScan,
  onLater,
}: {
  onScan?: () => void;
  onLater?: () => void;
}) {
  const { t } = useI18n();
  const steps = onScan ? [...PAIRING_STEPS, SCAN_STEP] : PAIRING_STEPS;
  return (
    <ScrollView style={styles.connectScroll} contentContainerStyle={styles.connectContent}>
      {/* 1) 步骤。 */}
      <View style={styles.stepsBlock}>
        {steps.map((step, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{t(step)}</Text>
          </View>
        ))}
      </View>

      {/* 2) 下载(R7.4):发到电脑,或在手机上看下载页。 */}
      <View style={styles.downloadRow}>
        <Pressable
          style={styles.downloadBtn}
          onPress={() => shareToComputer(t(SEND_TO_COMPUTER_MESSAGE))}
          accessibilityRole="button"
          accessibilityLabel={t(SEND_TO_COMPUTER)}
        >
          <Text style={styles.downloadText}>{t(SEND_TO_COMPUTER)}</Text>
        </Pressable>
        <Pressable
          style={styles.downloadBtn}
          onPress={() => openUrl(DOWNLOAD_PAGE_URL)}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Open the download page', zh: '打开下载页' })}
        >
          <Text style={styles.downloadText}>{t({ en: '↗ Downloads', zh: '↗ 下载页' })}</Text>
        </Pressable>
      </View>

      {onScan ? (
        <Pressable
          style={styles.primaryBtn}
          onPress={onScan}
          accessibilityRole="button"
          accessibilityLabel={t(SCAN)}
        >
          <Text style={styles.primaryBtnText}>{t(SCAN)}</Text>
        </Pressable>
      ) : null}

      {onLater ? (
        <Pressable
          style={styles.laterBtn}
          onPress={onLater}
          accessibilityRole="button"
          accessibilityLabel={t(CONNECT_LATER)}
        >
          <Text style={styles.laterText}>{t(CONNECT_LATER)} →</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

/** paired:跨端状态/管理入口——presence 设备在线列表(R7.3a / R8.5)。 */
function PairedView({
  hasInstance,
  presences,
  onLater,
}: {
  hasInstance: boolean;
  presences: DevicePresence[];
  onLater?: () => void;
}) {
  const { t } = useI18n();
  return (
    <View>
      <Text style={styles.pairedHeading}>{t({ en: 'Device status', zh: '跨端状态' })}</Text>
      {!hasInstance ? (
        <Text style={styles.mutedText}>
          {t({
            en: 'No instance found yet. Device status will sync automatically later.',
            zh: '暂未找到可用实例，稍后将自动同步跨端在线状态。',
          })}
        </Text>
      ) : presences.length === 0 ? (
        <Text style={styles.mutedText}>{t({ en: 'Syncing device status…', zh: '正在同步设备在线状态…' })}</Text>
      ) : (
        presences.map((p) => (
          <View key={p.device} style={styles.presenceRow}>
            <Text style={styles.presenceDevice}>{DEVICE_LABEL[p.device] ? t(DEVICE_LABEL[p.device]) : p.device}</Text>
            <View style={styles.presenceStatusWrap}>
              <View
                style={[
                  styles.presenceDot,
                  { backgroundColor: p.online ? colors.success : colors.textMuted },
                ]}
              />
              <Text style={[styles.presenceStatus, p.online && { color: colors.success }]}>
                {p.online
                  ? t({ en: 'Online', zh: '在线' })
                  : `${t({ en: 'Offline', zh: '离线' })} · ${formatLastSeen(p.lastSeen, t)}`}
              </Text>
            </View>
          </View>
        ))
      )}

      {onLater ? (
        <Pressable
          style={styles.primaryBtn}
          onPress={onLater}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Done', zh: '完成' })}
        >
          <Text style={styles.primaryBtnText}>{t({ en: 'Done', zh: '完成' })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  // collapsed
  collapsedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.accent + '55',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
  },
  collapsedIcon: { fontSize: 24 },
  collapsedTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  collapsedSubtitle: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  collapsedArrow: { color: colors.textMuted, fontSize: 22 },

  // expanded shell
  expandedCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.accent + '55',
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: '800' },
  collapseText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },

  // features (R7.2)
  featureBlock: {
    backgroundColor: colors.bgPrimary,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureDevice: { color: colors.textPrimary, fontSize: 13, fontWeight: '700', width: 64 },
  featureDeviceEn: { width: 92 },
  featureDesc: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  featureSync: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: 2 },

  // intro / shared buttons
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: colors.onAccent, fontSize: 16, fontWeight: '700' },
  laterBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center' },
  laterText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },

  // steps
  // A scroll view takes all the height it is offered unless told not to grow: the card ends under its last button.
  connectScroll: { maxHeight: 520, flexGrow: 0 },
  connectContent: { gap: 16 },
  stepsBlock: { gap: 10 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accent + '22',
    borderWidth: 1,
    borderColor: colors.accent + '88',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: { color: colors.accent, fontSize: 12, fontWeight: '800' },
  stepText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, flex: 1 },
  downloadRow: { flexDirection: 'row', gap: 8 },
  downloadBtn: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
  },
  downloadText: { color: colors.textPrimary, fontSize: 12, fontWeight: '600', textAlign: 'center' },

  // paired
  pairedHeading: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  mutedText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  presenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgPrimary,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  presenceDevice: { color: colors.textPrimary, fontSize: 14, fontWeight: '600' },
  presenceStatusWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  presenceDot: { width: 8, height: 8, borderRadius: 4 },
  presenceStatus: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
}));
