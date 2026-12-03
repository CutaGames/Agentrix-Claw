/**
 * Shared by the three 人人都有分身 pages on the phone (补充 / 复核 / 公开; owner 11-21「手机做全」, DECISIONS E310): they read
 * the same cached home as the twin home screen, send one write at a time, and show what a write said next to the
 * button that asked for it. Guests never get here: the 分身 stack is behind the sign-in shell (navigation/accountOnly).
 */
import React, { useCallback, useRef, useState } from 'react';
import { AppState, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BusySpinner } from '../../components/common/BusySpinner';
import { checkboxA11y } from '../../services/a11yReadout';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DigitalTwinEveryoneTwinViewV1 } from '../../../shared/types/digital-twin-everyone';
import { useKeyboardRoom } from '../../hooks/useKeyboardRoom';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { fetchTwinEveryoneHome } from '../../services/twinEveryone';
import { twinEveryoneProblemCopy, twinEveryoneTwin, type TwinEveryoneEditProblem, type TwinEveryoneEditResult } from '../../services/twinEveryoneEdit';
import { TWIN_EVERYONE_QUERY_KEY, TWIN_EVERYONE_ROOM_UNDER_FIELD, twinEveryoneHomeRead } from '../../services/twinEveryonePages';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

export type TwinEveryoneCopy = { zh: string; en: string };
export type TwinEveryoneLang = 'zh' | 'en';
export interface TwinEveryoneNotice {
  section: string;
  tone: 'ok' | 'problem';
  text: TwinEveryoneCopy;
}

export function useTwinEveryonePage() {
  const { t, language } = useI18n();
  const lang: TwinEveryoneLang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const queryClient = useQueryClient();
  const signedIn = useAuthStore((state) => !!state.token);
  const read = useQuery({ queryKey: TWIN_EVERYONE_QUERY_KEY, queryFn: () => fetchTwinEveryoneHome(), enabled: signedIn, retry: 0, staleTime: 30_000 });
  const twin = twinEveryoneTwin(read.data?.kind === 'ready' ? read.data.home : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<TwinEveryoneNotice | null>(null);
  const running = useRef(false);

  // What visitors ask arrives without this phone doing anything, and the owner may have changed the twin on the Web:
  // the home is read again each time one of these pages comes into view, and each time the app comes back to the front
  // while it shows (the twin home under it reads the same query, so its numbers follow). A read already on its way is
  // not started twice, and nothing is read while a write is out: the write brings the new home itself.
  const readAgain = useCallback(() => {
    if (!signedIn || running.current) return;
    void queryClient.invalidateQueries({ queryKey: TWIN_EVERYONE_QUERY_KEY }, { cancelRefetch: false });
  }, [queryClient, signedIn]);
  useFocusEffect(
    useCallback(() => {
      readAgain();
      const front = AppState.addEventListener('change', (state) => {
        if (state === 'active') readAgain();
      });
      return () => front.remove();
    }, [readAgain]),
  );

  const say = useCallback((section: string, tone: TwinEveryoneNotice['tone'], text: TwinEveryoneCopy) => setNotice({ section, tone, text }), []);
  const fail = useCallback(
    (section: string, problem: TwinEveryoneEditProblem) => {
      // A conflict or a missing item means this page is behind what the server holds: read the home again.
      const behind = problem.kind === 'absent' || (problem.kind === 'rejected' && (problem.reasonCode === 'version_conflict' || problem.reasonCode === 'idempotency_conflict'));
      if (behind) void queryClient.invalidateQueries({ queryKey: TWIN_EVERYONE_QUERY_KEY });
      setNotice({ section, tone: 'problem', text: twinEveryoneProblemCopy(problem) });
    },
    [queryClient],
  );
  /** One request at a time across the page: a second tap while one is out does nothing (null). */
  const run = useCallback(async <T,>(section: string, work: () => Promise<T>): Promise<T | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(section);
    setNotice(null);
    try {
      return await work();
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);
  /** A write that returns the new home: the shared query takes it, so the twin home screen shows it too. */
  const apply = useCallback(
    async (section: string, write: () => Promise<TwinEveryoneEditResult>, success?: TwinEveryoneCopy, successSection: string = section): Promise<boolean> => {
      let result: TwinEveryoneEditResult | null;
      try {
        result = await run(section, write);
      } catch {
        result = { kind: 'failed', reason: 'unexpected' };
      }
      if (!result) return false;
      if (result.kind !== 'done') {
        fail(section, result);
        return false;
      }
      // A read that left before this write must not land on top of what the write returned.
      await queryClient.cancelQueries({ queryKey: TWIN_EVERYONE_QUERY_KEY });
      queryClient.setQueryData(TWIN_EVERYONE_QUERY_KEY, twinEveryoneHomeRead(result.home));
      if (success) say(successSection, 'ok', success);
      return true;
    },
    [fail, queryClient, run, say],
  );
  const placeholderColor = StyleSheet.flatten(styles.muted).color;
  return { t, lang, styles, signedIn, read, twin, busy, notice, say, fail, run, apply, queryClient, placeholderColor };
}

export type TwinEveryonePage = ReturnType<typeof useTwinEveryonePage>;
export type TwinEveryoneStyles = ReturnType<typeof makeTwinEveryoneStyles>;

/** The page shell: title, pull to refresh, room for the keyboard (hooks/useKeyboardRoom), and what to say when there is no twin to show. */
export function TwinEveryoneFrame({
  page,
  title,
  lead,
  testID,
  scrollRef,
  children,
}: {
  page: TwinEveryonePage;
  title: TwinEveryoneCopy;
  lead?: TwinEveryoneCopy;
  testID: string;
  scrollRef?: React.RefObject<ScrollView | null>;
  children: (twin: DigitalTwinEveryoneTwinViewV1) => React.ReactNode;
}) {
  const { t, styles, signedIn, read, twin } = page;
  const navigation = useNavigation<any>();
  const ownList = useRef<ScrollView | null>(null);
  const list = scrollRef ?? ownList;
  const keyboard = useKeyboardRoom(list, TWIN_EVERYONE_ROOM_UNDER_FIELD);
  const data = read.data;
  let state: { text: TwinEveryoneCopy; action?: 'retry' | 'home' } | null = null;
  if (!twin && !read.isLoading) {
    if (!signedIn || data?.kind === 'unauthorized') {
      state = { text: { zh: '需要登录后才能操作。', en: 'Sign in to do this.' } };
    } else if (!data || data.kind === 'error') {
      state = { text: { zh: '暂时打不开你的分身。', en: 'Your twin could not be opened right now.' }, action: 'retry' };
    } else if (data.kind === 'absent') {
      state = { text: { zh: '分身还没对所有账户开放。', en: 'Twins are not open to every account yet.' } };
    } else if (data.home.status === 'needs_agent_choice') {
      state = { text: { zh: '你有几个 Agent，要先选一个做分身。请回到分身首页，从那里去选。', en: 'You have several Agents; pick the one that becomes your twin first. Go back to the twin home and choose there.' }, action: 'home' };
    } else {
      state = { text: { zh: '你还没有分身。回到分身首页，点一下就能做一个。', en: 'You have no twin yet. Go back to the twin home; one tap makes it.' }, action: 'home' };
    }
  }
  return (
    <View
      ref={keyboard.shell}
      style={[styles.screen, keyboard.room > 0 ? { paddingBottom: keyboard.room } : null]}
      onLayout={keyboard.measure}
      onFocus={keyboard.onFieldFocus}
      collapsable={false}
    >
      <ScrollView
        ref={list}
        style={styles.screen}
        // Room under the last row for the floating mic (GLOBAL_PTT_SCROLL_INSET, T7 r1).
        contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onScroll={keyboard.onScroll}
        scrollEventThrottle={32}
        refreshControl={<RefreshControl refreshing={read.isRefetching} onRefresh={() => void read.refetch()} />}
        testID={testID}
      >
        <Text style={styles.title} accessibilityRole="header">
          {t(title)}
        </Text>
        {lead ? <Text style={styles.muted}>{t(lead)}</Text> : null}
        {read.isLoading ? <BusySpinner testID={`${testID}-loading`} /> : null}
        {state ? (
          <View style={styles.card} testID={`${testID}-state`}>
            <Text style={styles.body}>{t(state.text)}</Text>
            {state.action === 'retry' ? (
              <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void read.refetch()} testID={`${testID}-retry`} />
            ) : null}
            {state.action === 'home' ? (
              <TwinEveryoneButton styles={styles} label={t({ zh: '回到分身首页', en: 'Back to the twin home' })} onPress={() => navigation.navigate('TwinHome')} testID={`${testID}-home`} />
            ) : null}
          </View>
        ) : null}
        {twin ? children(twin) : null}
      </ScrollView>
    </View>
  );
}

/** What the last write in this section said: saved, or why not. */
export function TwinEveryoneNoticeLine({ page, section }: { page: TwinEveryonePage; section: string }) {
  const { notice, styles, t } = page;
  if (!notice || notice.section !== section) return null;
  return (
    <Text style={notice.tone === 'ok' ? styles.ok : styles.problem} accessibilityLiveRegion="polite" testID={`twin-everyone-notice-${section}-${notice.tone}`}>
      {t(notice.text)}
    </Text>
  );
}

export function TwinEveryoneButton({
  styles,
  kind = 'plain',
  label,
  onPress,
  disabled,
  testID,
  accessibilityLabel,
}: {
  styles: TwinEveryoneStyles;
  kind?: 'primary' | 'plain' | 'danger';
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const box = kind === 'primary' ? styles.primary : kind === 'danger' ? styles.dangerButton : styles.button;
  const text = kind === 'primary' ? styles.primaryText : kind === 'danger' ? styles.dangerText : styles.buttonText;
  return (
    <TouchableOpacity
      style={[box, disabled ? styles.off : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <Text style={text}>{label}</Text>
    </TouchableOpacity>
  );
}

export function TwinEveryoneCheck({
  styles,
  checked,
  onChange,
  label,
  disabled,
  testID,
}: {
  styles: TwinEveryoneStyles;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  testID?: string;
}) {
  const { language } = useI18n();
  return (
    <TouchableOpacity
      style={styles.checkRow}
      onPress={() => onChange(!checked)}
      disabled={disabled}
      // iOS in Chinese says 「复选框，未勾选」 instead of the English 「checkbox, unchecked」 (services/a11yReadout.ts).
      {...checkboxA11y(checked, language === 'zh', Platform.OS, !!disabled)}
      testID={testID}
    >
      <View style={[styles.checkBox, checked ? styles.checkBoxOn : null]}>{checked ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <Text style={styles.checkLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export const makeTwinEveryoneStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 12 },
    title: { color: c.textPrimary, fontSize: 24, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    problem: { color: c.danger, fontSize: 13, lineHeight: 19 },
    ok: { color: c.success, fontSize: 13, lineHeight: 19 },
    warning: { color: c.warning, fontSize: 13, lineHeight: 19 },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    cardTitle: { color: c.textPrimary, fontSize: 16, fontWeight: '700', lineHeight: 22 },
    body: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    label: { color: c.textSecondary, fontSize: 12, lineHeight: 17 },
    grow: { flex: 1 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    pill: { alignSelf: 'flex-start', color: c.textSecondary, fontSize: 12, fontWeight: '700', borderWidth: 1, borderColor: c.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
    pillOn: { color: c.success, borderColor: c.success },
    level: { color: c.accent, fontSize: 13, fontWeight: '700' },
    track: { height: 8, borderRadius: 999, backgroundColor: c.border, overflow: 'hidden' },
    fill: { height: 8, borderRadius: 999, backgroundColor: c.accent },
    input: { minHeight: 96, borderColor: c.border, borderWidth: 1, borderRadius: 12, padding: 12, color: c.textPrimary, fontSize: 14, lineHeight: 20, backgroundColor: c.bgPrimary },
    inputLine: { minHeight: 44, borderColor: c.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, color: c.textPrimary, fontSize: 14, backgroundColor: c.bgPrimary },
    inputGrow: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
    primary: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    dangerButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.danger, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
    dangerText: { color: c.danger, fontSize: 14, fontWeight: '700' },
    off: { opacity: 0.5 },
    item: { borderColor: c.border, borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
    link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    linkText: { color: c.accent, fontSize: 14, fontWeight: '700' },
    linkBox: { color: c.textPrimary, fontSize: 13, lineHeight: 19, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, backgroundColor: c.bgPrimary },
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 8 },
    checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: c.textSecondary, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    checkBoxOn: { backgroundColor: c.accent, borderColor: c.accent },
    checkMark: { color: c.onAccent, fontSize: 14, fontWeight: '900', lineHeight: 16 },
    checkLabel: { flex: 1, color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.border, borderRadius: 999, paddingLeft: 12 },
    chipText: { color: c.textPrimary, fontSize: 13, flexShrink: 1 },
    chipRemove: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    chipRemoveText: { color: c.textSecondary, fontSize: 18, fontWeight: '700' },
    preview: { backgroundColor: c.bgPrimary, borderColor: c.accent, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    previewName: { color: c.textPrimary, fontSize: 20, fontWeight: '800' },
  });
