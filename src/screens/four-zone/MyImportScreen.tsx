/**
 * MyImportScreen — 我的 → 带入与备份 (A6, IOS-5; catalog `my/import`, web `/agents/:id/portability` through `/go/my/import`).
 * The way in for "bring your memory over": what it is, what will and will not happen, pasted text or a picked file
 * brought in right here (MyImportPasteCard, F-13 and O-16 #6: preview, tick, write, through services/memoryBringIn.ts),
 * and a button to the web page for files the phone cannot read, other sources and undo. The memory center (one tap away) lists what was added by hand; what was brought in is
 * listed, with its receipt and undo, on the web's 带入与备份 page (C-120).
 * This screen itself makes no request; the paste card does.
 */
import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { getZoneWebUrl } from '../../services/webHandoff';
import { MY_IMPORT_FILE_ON_WEB, MY_IMPORT_FILE_WEB_BUTTON, MY_IMPORT_STEPS, myImportPromises } from '../../services/myImportWords';
import { MyImportPasteCard } from './MyImportPasteCard';
import { MEMORY_BROUGHT_IN_ENABLED } from '../../services/broughtInMemories';

export function MyImportScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const webUrl = getZoneWebUrl('my', 'import');
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="my-import-screen">
      <Text style={styles.title} accessibilityRole="header">{t({ en: 'Bring your memory over', zh: '把记忆带过来' })}</Text>
      <Text style={styles.muted}>
        {t({
          en: 'Bring what other AI apps already know about you to your Agent, so you do not start from nothing.',
          zh: '把你在别的 AI 里已经说过的偏好和记忆带到你的 Agent 身上，不用从头再说一遍。',
        })}
      </Text>
      <View style={styles.card} testID="my-import-steps">
        {MY_IMPORT_STEPS.map((step, index) => (
          <Text key={step.zh} style={styles.step}>
            {`${index + 1}. ${t(step)}`}
          </Text>
        ))}
      </View>
      <View style={styles.card} testID="my-import-promises">
        {myImportPromises(MEMORY_BROUGHT_IN_ENABLED).map((line) => (
          <Text key={line.zh} style={styles.detail}>
            {t(line)}
          </Text>
        ))}
      </View>
      {/* F-13 (FR-39): paste text and bring it in here; files and other sources stay on the web. */}
      <MyImportPasteCard webUrl={webUrl} />
      {/* O-16 #6: files are picked in the card above; the web page reads more kinds and stays one tap away. */}
      <Text style={styles.detail} testID="my-import-file-note">
        {t(MY_IMPORT_FILE_ON_WEB)}
      </Text>
      {webUrl ? (
        <TouchableOpacity style={styles.primary} onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} accessibilityRole="link" testID="my-import-web">
          <Text style={styles.primaryText}>{t(MY_IMPORT_FILE_WEB_BUTTON)}</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.muted}>{t({ en: 'You may need to sign in again on the web.', zh: '网页那边可能要重新登录。' })}</Text>
      {/* C-120: the memory center lists what you added by hand (preferences, knowledge files), not what was brought in here. */}
      <TouchableOpacity
        style={styles.button}
        onPress={() => navigation.navigate('MemoryManagement', MEMORY_BROUGHT_IN_ENABLED ? { tab: 'brought' } : undefined)}
        accessibilityRole="button"
        testID="my-import-memory"
      >
        <Text style={styles.buttonText}>{t({ en: 'Memory center', zh: '记忆中心' })}</Text>
      </TouchableOpacity>
      <Text style={styles.muted} testID="my-import-memory-note">
        {MEMORY_BROUGHT_IN_ENABLED
          ? t({
              en: 'What you bring in is listed under Brought in in the memory center: where it came from, removing one, and whether the platform’s models may use it. The receipt is on the web.',
              zh: '带进来的内容列在记忆中心的「带进来的」里：从哪儿带的、删一条、平台的模型能不能用。回执在网页「带入与备份」里看。',
            })
          : t({
              en: 'The memory center lists what you added by hand. What you bring in here is listed, with its receipt and undo, under Bring in & backup on the web.',
              zh: '记忆中心里是你手动加的偏好和知识库。在这里带进来的内容，到网页「带入与备份」里看、看回执、撤回。',
            })}
      </Text>
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 12, paddingBottom: 20 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 24, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    step: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    detail: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    primary: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
  });
