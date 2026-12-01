/**
 * ConnectDesktopStep — Soul_Birth ④ 「引导连接桌面端」(复用 DesktopBanner 首连引导)。
 *
 * spec:   .kiro/specs/soul-companion-onboarding/{requirements,design}.md
 * task:   4.2(Requirements 7.5, 7.6, 7.7, 8.1,Design §6 / §7.3),依赖 Task 4.1 的 DesktopBanner。
 *
 * 行为(Design §6 与编排器衔接):
 *   - R7.5:进入 `connect_desktop` 即展示 DesktopBanner 首连引导——内嵌
 *     `<DesktopBanner variant="embedded" />`(自动展开,直接呈现介绍 + 首连引导;
 *     若此前已配对过则直接展示跨端状态)。
 *   - R7.6:banner 的「稍后连接」(onLater)→ `onComplete()`(`complete('connect_desktop')`)
 *     并继续推进到 `settle_aeon`。banner 在主界面继续常驻——它已由 Task 4.1 挂在
 *     ProfileScreen 上,此处无需改动;onLater 仅映射为完成本步。
 *   - 这一步不在手机上配对:banner 只给步骤(装桌面端,用这个账号登录),不传 `onScan`——
 *     引导盖在导航上面,从这里打开的扫码页会被挡住。
 *
 * 跳过语义区分(镜像 FirstWordsStep):
 *   - 顶部 StepScaffold「跳过」= `onSkip` → 结束整条 Soul_Birth 主线(R1.5)。
 *   - banner 内「稍后连接」= `onLater` → 仅完成本步并推进到 settle_aeon(R7.6)。
 *
 * 复用(不重写):`DesktopBanner`(Task 4.1,步骤 + presence 视图)、`StepScaffold`(统一外壳 + 全局跳过)。
 */
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { StepScaffold } from '../StepScaffold';
import type { SoulBirthStepProps } from '../types';
import { DesktopBanner } from '../../desktop/DesktopBanner';
import { useI18n } from '../../../stores/i18nStore';

export function ConnectDesktopStep({ onComplete, onSkip }: SoulBirthStepProps) {
  const { t } = useI18n();
  // 防重入:「稍后连接」「完成」重复点只生效一次,避免重复推进。
  const completedRef = useRef(false);

  const advance = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  // R7.6:「稍后连接」→ 仅完成本步(banner 主界面继续常驻,无需在此改动)。
  const handleLater = useCallback(() => {
    advance();
  }, [advance]);

  return (
    <StepScaffold
      title={t({ en: 'Connect your computer', zh: '连接你的电脑' })}
      subtitle={t({
        en: "On your computer it's the same one: it can work your computer and write code, and it remembers everything you have talked about.",
        zh: '电脑上也是同一个它：能帮你操作电脑、写代码，你们聊过的事它都记得。',
      })}
      onSkip={onSkip}
    >
      {/* R7.5:内嵌 DesktopBanner 首连引导(embedded:自动展开,直接呈现介绍 + 首连引导;
          已配对过则直接展示跨端状态)。 */}
      <View style={styles.card}>
        <DesktopBanner variant="embedded" onLater={handleLater} />
      </View>
    </StepScaffold>
  );
}

// The scaffold centres what it holds, which makes a child as wide as its widest line. Sized that way the
// card's two feature rows wrapped after its height was settled, and the line under them ran into the button.
const styles = StyleSheet.create({
  card: { alignSelf: 'stretch' },
});

export default ConnectDesktopStep;
