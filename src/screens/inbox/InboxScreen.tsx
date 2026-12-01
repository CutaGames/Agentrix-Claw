/**
 * InboxScreen — Global 🔔 bell (Sprint A8): a close button and the title over `NotificationCenterScreen`,
 * which lists the account's notifications from the server (M-09). The three count squares that sat under the
 * title did nothing when tapped and 接力 was a fixed 0, so they are gone (M-09).
 */
import React, { useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../../theme/colors';
import { useI18n } from '../../stores/i18nStore';
import { NotificationCenterScreen } from '../notifications/NotificationCenterScreen';
import { themedStyles } from '../../theme/useTheme';

export function InboxScreen() {
  const navigation = useNavigation<any>();
  const { t } = useI18n();

  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Main');
  }, [navigation]);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={close}
          style={styles.closeBtn}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t({ en: 'Close', zh: '关闭' })}
        >
          <Text style={styles.closeBtnText}>✕</Text>
        </TouchableOpacity>
        <Text style={styles.title}>🔔 {t({ en: 'Notifications', zh: '通知' })}</Text>
        <View style={{ width: 32 }} />
      </View>

      <View style={{ flex: 1 }}>
        <NotificationCenterScreen />
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgCard,
  },
  closeBtnText: { fontSize: 16, color: colors.textPrimary, fontWeight: '600' },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
}));
