/**
 * TwinCalendarRow — the 「连日历」 row under the planning switch in 约时间设置 (A6, IOS-4). The twin answers friends from the
 * calendar first, so the way to connect it sits where that is promised. It opens the calendar page in 事项 → 日程.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

export function TwinCalendarRow() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => navigation.navigate('Main', { screen: 'Matters', params: { screen: 'MattersSchedule', params: { tab: 'schedule' } } })}
      accessibilityRole="button"
      testID="twin-huddle-calendar-row"
    >
      <Text style={styles.title}>{t({ en: 'Connect your calendar', zh: '连日历' })}</Text>
      <Text style={styles.muted}>{t({ en: 'See whether it is connected, or connect it.', zh: '看有没有连上，或者去连。' })}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { minHeight: 44, padding: 14, borderRadius: 12, backgroundColor: c.bgCard, borderWidth: 1, borderColor: c.border, gap: 2 },
    title: { color: c.textPrimary, fontSize: 15, fontWeight: '600' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
  });
