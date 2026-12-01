/**
 * 「发邀请链接加朋友」：约个时间、每周固定、问遍身边人、帮我找人四个选人的地方都放这一个（lane-friends FR-2）。
 * 跟「约个时间」同一个开关（`EXPO_PUBLIC_TWIN_HUDDLE`）：服务器那边邀请链接也跟它走。
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { TWIN_HUDDLE_ENABLED } from '../../services/twinHuddle';

export const TWIN_INVITE_FRIEND_WORDS = { en: 'Invite a friend by link', zh: '发邀请链接加朋友' } as const;

export function TwinInviteFriendButton(props: { testID: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<{ navigate: (name: 'TwinFriendInvite') => void }>();
  if (!TWIN_HUDDLE_ENABLED) return null;
  return (
    <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('TwinFriendInvite')} accessibilityRole="button" testID={props.testID}>
      <Text style={styles.text}>{t(TWIN_INVITE_FRIEND_WORDS)}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    button: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: c.accent, justifyContent: 'center' },
    text: { color: c.accent, fontSize: 14, fontWeight: '700' },
  });
