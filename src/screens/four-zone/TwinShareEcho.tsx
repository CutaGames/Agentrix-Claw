/**
 * TwinShareEcho — E362 B4「给分享的人回音」: under 「分享我的 Plopi」, what the shared card brought in the last 7 days:
 * times opened, people who asked, people who signed up through it. Only the numbers the server returns for the owner's
 * own card (`twinCardEcho.ts`); while it is reading, or when the server has no such numbers (switched off, an older
 * server, any failure), nothing is drawn and the page is what it was. Read only: nothing here counts or writes.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { TWIN_CARD_ECHO_QUERY_KEY, TWIN_CARD_ECHO_WORDS, fetchTwinCardEcho, twinCardEchoLines } from '../../services/twinCardEcho';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';

export function TwinShareEcho({ agentAccountId }: { agentAccountId: string }) {
  const { t, language } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const query = useQuery({
    queryKey: [...TWIN_CARD_ECHO_QUERY_KEY, agentAccountId],
    queryFn: () => fetchTwinCardEcho(agentAccountId),
    retry: 0,
    staleTime: 30_000,
  });
  const echo = query.data?.kind === 'ready' ? query.data.data : null;
  if (!echo) return null;
  const lines = twinCardEchoLines(echo);
  const label = [t(TWIN_CARD_ECHO_WORDS.title), ...lines.map((line) => t(line)), t(TWIN_CARD_ECHO_WORDS.note)].join(language === 'zh' ? '；' : '; ');
  return (
    <View style={styles.block} accessible accessibilityLabel={label} testID="twin-share-echo">
      <Text style={styles.title}>{t(TWIN_CARD_ECHO_WORDS.title)}</Text>
      {lines.map((line) => (
        <Text key={line.id} style={styles.line} testID={`twin-share-echo-${line.id}`}>
          {t(line)}
        </Text>
      ))}
      <Text style={styles.note}>{t(TWIN_CARD_ECHO_WORDS.note)}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    block: { backgroundColor: c.bgCard, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: c.border, gap: 6 },
    title: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    line: { color: c.textPrimary, fontSize: 15, fontWeight: '600' },
    note: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
  });
