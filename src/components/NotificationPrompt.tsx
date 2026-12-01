/**
 * M-24 (mobile-audit): notifications are off on a fresh install, so the phone never asks for permission and never
 * registers for pushes. One card on 需要你 asks: 打开 turns the app switch on (App.tsx then asks the system and
 * registers this phone, as when it is turned on in settings); 不用了 hides the card for good. When it shows:
 * `services/notificationPrompt.ts`.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useI18n } from '../stores/i18nStore';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { notificationPromptShown } from '../services/notificationPrompt';
import { useThemedStyles, type Palette } from '../theme/useTheme';

export function NotificationPrompt() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const notificationsEnabled = useSettingsStore((state) => state.notificationsEnabled);
  const dismissed = useSettingsStore((state) => state.notificationPromptDismissed);
  const toggleNotifications = useSettingsStore((state) => state.toggleNotifications);
  const dismissNotificationPrompt = useSettingsStore((state) => state.dismissNotificationPrompt);

  if (!notificationPromptShown({ signedIn, notificationsEnabled, dismissed })) return null;
  return (
    <View style={styles.card} testID="notification-prompt">
      <Text style={styles.title}>{t({ en: 'Turn on notifications?', zh: '打开通知？' })}</Text>
      <Text style={styles.body}>
        {t({
          en: 'Hear about it when someone wants to plan a time, asks you something, or your Agent is waiting for your yes.',
          zh: '有人约你、问你，或者 Agent 等你点头时，第一时间知道。',
        })}
      </Text>
      <View style={styles.buttons}>
        <TouchableOpacity style={styles.primary} onPress={() => toggleNotifications(true)} accessibilityRole="button" testID="notification-prompt-on">
          <Text style={styles.primaryText}>{t({ en: 'Turn on', zh: '打开' })}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={dismissNotificationPrompt} accessibilityRole="button" testID="notification-prompt-dismiss">
          <Text style={styles.secondaryText}>{t({ en: 'Not now', zh: '不用了' })}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.hint}>{t({ en: 'You can change it later in Me → Settings → Notifications.', zh: '以后可以在「我的 → 设置与隐私 → 通知」里改。' })}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 16, gap: 10, marginBottom: 12 },
    title: { color: c.textPrimary, fontSize: 16, fontWeight: '700' },
    body: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    buttons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    primary: { minHeight: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    secondary: { minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: c.textSecondary, fontSize: 15 },
    hint: { color: c.textSecondary, fontSize: 12, lineHeight: 17 },
  });
