/**
 * TwinFriendInviteScreen — 发邀请链接加朋友（lane-friends FR-2；twinFriends.ts）。生成一条链接、用系统分享转出去；对方在网页上
 * 打开、登录并同意以后，两边互相成为「朋友」，约个时间、每周固定、问遍身边人、帮我找人里都能选到。链接 7 天内有效，只能一个人用，
 * 没人用之前可以收回。不交换联系方式。
 */
import React, { useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { TWIN_FRIEND_LINK_RULE_COPY_V1, TWIN_FRIEND_WHAT_COPY_V1, twinFriendShareWordsV1 } from '../../../shared/types/twin-friends';
import {
  TWIN_FRIENDS_FAILURE_COPY,
  TWIN_FRIEND_MY_NAME_MAX,
  TwinFriendsError,
  cleanTwinFriendMyName,
  type TwinFriendInviteLink,
} from '../../services/twinFriends';
import { mobileTwinFriendsClient } from '../../services/twinFriendsSession';

const failureOf = (error: unknown) => (error instanceof TwinFriendsError ? error.failure : 'unavailable');
const MY_NAME_KEY = ['twin-friends', 'my-name'] as const;

export function TwinFriendInviteScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const [link, setLink] = useState<TwinFriendInviteLink | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [typedName, setTypedName] = useState('');
  // Production QA 12-06 (issue 1): friends see the inviter's nickname; someone without one is asked here, once.
  const myName = useQuery({ queryKey: MY_NAME_KEY, queryFn: () => mobileTwinFriendsClient().myName() });
  const needsName = myName.isSuccess && myName.data === '';
  const cleanName = cleanTwinFriendMyName(typedName);
  const forward = (url: string): void => {
    Share.share({ message: t(twinFriendShareWordsV1(url)) }).catch((): void => undefined);
  };
  const make = useMutation({
    mutationFn: async () => {
      if (needsName) {
        await mobileTwinFriendsClient().setMyName(cleanName);
        queryClient.setQueryData(MY_NAME_KEY, cleanName);
      }
      return mobileTwinFriendsClient().createInvite();
    },
    onSuccess: (made) => {
      setLink(made);
      setWithdrawn(false);
      forward(made.url);
    },
  });
  const withdraw = useMutation({
    mutationFn: (inviteId: string) => mobileTwinFriendsClient().cancelInvite(inviteId),
    onSuccess: () => {
      setLink(null);
      setWithdrawn(true);
    },
  });
  const busy = make.isPending || withdraw.isPending;
  const canMake = !busy && (!needsName || cleanName.length > 0);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="twin-friend-invite-screen">
      <Text style={styles.title} accessibilityRole="header">{t({ en: 'Invite a friend by link', zh: '发邀请链接加朋友' })}</Text>
      <Text style={styles.muted}>{t(TWIN_FRIEND_WHAT_COPY_V1)}</Text>
      <Text style={styles.muted}>{t(TWIN_FRIEND_LINK_RULE_COPY_V1)}</Text>
      {link ? (
        <View style={styles.card} testID="twin-friend-invite-made">
          <Text style={styles.body}>{t({ en: 'Your invite link is ready. Send it to one friend.', zh: '邀请链接已经生成，请转给一位朋友。' })}</Text>
          <TouchableOpacity style={styles.button} onPress={() => forward(link.url)} disabled={busy} accessibilityRole="button" testID="twin-friend-invite-share">
            <Text style={styles.buttonText}>{t({ en: 'Forward the link', zh: '转发链接' })}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} onPress={() => withdraw.mutate(link.inviteId)} disabled={busy} accessibilityRole="button" testID="twin-friend-invite-withdraw">
            <Text style={styles.secondaryText}>{t({ en: 'Withdraw this link', zh: '收回这条链接' })}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {needsName ? (
            <View style={styles.card} testID="twin-friend-invite-name">
              <Text style={styles.body}>{t({ en: 'What should your friend call you?', zh: '朋友那边怎么称呼你？' })}</Text>
              <TextInput
                style={styles.input}
                value={typedName}
                onChangeText={setTypedName}
                maxLength={TWIN_FRIEND_MY_NAME_MAX}
                placeholder={t({ en: 'e.g. Alex', zh: '比如：小周' })}
                testID="twin-friend-invite-name-input"
              />
              <Text style={styles.muted}>
                {t({ en: 'Saved as your nickname. Friends see it in their lists and on your plans.', zh: '会存成你的昵称，朋友在名单和你发起的约定里看到的就是它。' })}
              </Text>
            </View>
          ) : myName.data ? (
            <Text style={styles.muted} testID="twin-friend-invite-known-name">
              {t({ en: `Your friend will see you as "${myName.data}".`, zh: `朋友那边会看到你叫「${myName.data}」。` })}
            </Text>
          ) : null}
          <TouchableOpacity
            style={[styles.button, !canMake && styles.buttonOff]}
            onPress={() => make.mutate()}
            disabled={!canMake}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canMake }}
            testID="twin-friend-invite-make"
          >
            <Text style={styles.buttonText}>{t({ en: 'Make an invite link', zh: '生成邀请链接' })}</Text>
          </TouchableOpacity>
        </>
      )}
      {withdrawn ? <Text style={styles.muted} testID="twin-friend-invite-withdrawn">{t({ en: 'Withdrawn. That link no longer works.', zh: '已经收回，那条链接不能用了。' })}</Text> : null}
      {make.isError ? <Text style={styles.muted} testID="twin-friend-invite-error">{t(TWIN_FRIENDS_FAILURE_COPY[failureOf(make.error)])}</Text> : null}
      {withdraw.isError ? <Text style={styles.muted} testID="twin-friend-invite-withdraw-error">{t(TWIN_FRIENDS_FAILURE_COPY[failureOf(withdraw.error)])}</Text> : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 16, gap: 10, paddingBottom: 16 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 20, fontWeight: '800' },
    body: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    card: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.bgCard },
    button: { minHeight: 44, marginTop: 6, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    buttonOff: { opacity: 0.5 },
    input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, color: c.textPrimary, backgroundColor: c.bgPrimary },
    secondary: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: c.textPrimary, fontSize: 15, fontWeight: '600' },
  });
