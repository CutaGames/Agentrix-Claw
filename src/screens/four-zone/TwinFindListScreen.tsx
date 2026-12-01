/**
 * TwinFindListScreen — 分身 → 帮我找人 (twinFind.ts). Only in builds with `EXPO_PUBLIC_TWIN_FIND=1`. The questions you
 * started, the ones a friend asked you, and the ones where a friend would like to introduce you, newest first, each with
 * whose turn it is; a new question starts here. A question about looking for a partner shows neither topic nor text in
 * the rows of the friend asked and the person introduced. Builds with `EXPO_PUBLIC_TWIN_FIND_DATING=1` also show the
 * person's own switch for being asked about dating (TwinFindDatingSwitch), and builds that also have
 * `EXPO_PUBLIC_TWIN_FIND_CARD=1` their condition card under it (TwinFindCardEditor), once the server said dating is open
 * to this person (twinFindDatingEntries).
 */
import React from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import type { TwinFindListItemV0 } from '../../../shared/types/twin-find';
import { TWIN_FIND_CARD_ENABLED, TWIN_FIND_DATING_ENABLED } from '../../services/twinFind';
import { mobileTwinFindClient } from '../../services/twinFindSession';
import { twinAskWhenWords } from '../../services/twinAskView';
import {
  TWIN_FIND_HOW_WORDS,
  twinFindDatingEntries,
  twinFindFailureWords,
  twinFindOpenTarget,
  twinFindRowWords,
  twinFindStatusWords,
} from '../../services/twinFindView';
import { TwinFindCardEditor } from './TwinFindCardEditor';
import { TwinFindDatingSwitch } from './TwinFindDatingSwitch';
import { twinFindListQuery } from './twinWaitingQueries';

type FindNavigation = {
  navigate(name: 'TwinFindStart'): void;
  navigate(name: 'TwinFindDetail', params: { id: string }): void;
  navigate(name: 'TwinFindIntro', params: { bridgeId: string }): void;
};

export function TwinFindListScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<FindNavigation>();
  // One read with 需要你 → 待我处理 and the number on the tab (M-43): a find waiting for me shows in all of them at once.
  const finds = useInfiniteQuery(twinFindListQuery);
  const { pulling, onPull } = useReadAgainOnFocus([['twin-find', 'list']]);
  const items = finds.data ? finds.data.pages.flat() : [];
  const profile = useQuery({ queryKey: ['twin-find', 'profile'], queryFn: () => mobileTwinFindClient().profile(), enabled: TWIN_FIND_DATING_ENABLED });
  const dating = twinFindDatingEntries({ dating: TWIN_FIND_DATING_ENABLED, card: TWIN_FIND_CARD_ENABLED }, profile.data);
  const now = new Date();

  const open = (item: TwinFindListItemV0): void => {
    const target = twinFindOpenTarget(item);
    if (target === null) return;
    if (target.screen === 'intro') navigation.navigate('TwinFindIntro', { bridgeId: target.bridgeId });
    else navigation.navigate('TwinFindDetail', { id: target.id });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} />} testID="twin-find-list-screen">
      <Text style={styles.title} accessibilityRole="header">{t({ en: 'Find someone through friends', zh: '帮我找人' })}</Text>
      <Text style={styles.muted}>{t(TWIN_FIND_HOW_WORDS)}</Text>
      <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('TwinFindStart')} accessibilityRole="button" testID="twin-find-new">
        <Text style={styles.buttonText}>{t({ en: 'Ask who knows someone', zh: '问问谁认识' })}</Text>
      </TouchableOpacity>
      {dating.datingSwitch ? <TwinFindDatingSwitch /> : null}
      {dating.card ? <TwinFindCardEditor canSave={dating.cardSave} /> : null}
      {finds.isPending ? <ActivityIndicator /> : null}
      {finds.isError ? (
        <Text style={styles.muted} testID="twin-find-list-error">
          {t(twinFindFailureWords(finds.error))}
        </Text>
      ) : null}
      {finds.isSuccess && items.length === 0 ? (
        <Text style={styles.muted} testID="twin-find-list-empty">
          {t({ en: 'Nothing here yet.', zh: '还没有记录。' })}
        </Text>
      ) : null}
      {items.map((item) => {
        const words = twinFindRowWords(item);
        const label = t(words.label);
        // The same question can show twice for one person: asked as a friend, and introduced by another friend.
        const key = `${item.role}-${item.bridgeId ?? item.id}`;
        return (
          <TouchableOpacity key={key} style={styles.row} onPress={() => open(item)} accessibilityRole="button" accessibilityLabel={label} testID={`twin-find-item-${key}`}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowQuestion} numberOfLines={2}>
              {typeof words.question === 'string' ? words.question : t(words.question)}
            </Text>
            <Text style={item.needsMe ? styles.rowAlert : styles.rowHint}>{t(twinFindStatusWords(item))}</Text>
            <Text style={styles.rowHint}>{t(twinAskWhenWords(new Date(item.createdAt), now))}</Text>
          </TouchableOpacity>
        );
      })}
      {finds.hasNextPage && items.length > 0 ? (
        <TouchableOpacity style={styles.secondary} onPress={() => void finds.fetchNextPage()} disabled={finds.isFetchingNextPage} accessibilityRole="button" testID="twin-find-more">
          <Text style={styles.secondaryText}>{t({ en: 'Older ones', zh: '更早的' })}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 16, gap: 10, paddingBottom: 16 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 20, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    button: { minHeight: 44, marginTop: 4, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    secondary: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: c.textPrimary, fontSize: 14, fontWeight: '600' },
    row: { padding: 14, borderRadius: 12, backgroundColor: c.bgCard, borderWidth: 1, borderColor: c.border, gap: 4 },
    rowLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '700' },
    rowQuestion: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    rowHint: { color: c.textMuted, fontSize: 13 },
    rowAlert: { color: c.accent, fontSize: 13, fontWeight: '700' },
  });
