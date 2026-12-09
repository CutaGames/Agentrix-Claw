/**
 * Under 设置 → 通知 when notifications are on but this phone could not register for pushes (m154 fix 8): says so
 * plainly, why in one line, and offers 「重试」. Shows nothing while registration worked or has not been tried.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';
import {
  PUSH_FAILURE_WHY,
  PUSH_RETRY_LABEL,
  PUSH_UNAVAILABLE_LINE,
  getPushRegistrationStatus,
  requestPushRetry,
  subscribePushRegistrationStatus,
} from '../services/pushRegistrationStatus';

export function PushStatusNotice() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [status, setStatus] = useState(getPushRegistrationStatus);
  useEffect(() => subscribePushRegistrationStatus(() => setStatus(getPushRegistrationStatus())), []);
  if (status.kind !== 'failed') return null;
  return (
    <View style={styles.box} testID="push-status-unavailable">
      <Text style={styles.line}>{t(PUSH_UNAVAILABLE_LINE)}</Text>
      <Text style={styles.why}>{t(PUSH_FAILURE_WHY[status.reason])}</Text>
      <TouchableOpacity style={styles.retry} onPress={requestPushRetry} accessibilityRole="button" testID="push-status-retry">
        <Text style={styles.retryText}>{t(PUSH_RETRY_LABEL)}</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    box: { marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: c.warning, backgroundColor: c.bgCard, padding: 12, gap: 6 },
    line: { color: c.textPrimary, fontSize: 14, fontWeight: '700', lineHeight: 20 },
    why: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    retry: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.border, justifyContent: 'center' },
    retryText: { color: c.accent, fontSize: 14, fontWeight: '700' },
  });
