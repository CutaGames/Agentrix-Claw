/**
 * MachineCompareCard — the compare table in chat after `machine_market_compare` (machine economy stage 1, design 5.1;
 * meta `machine_compare`, read with `readMachineCompareMeta`). Drawn only with `EXPO_PUBLIC_MACHINE_MARKET_ENABLED=1`.
 *
 * Only the card's own fields are shown (no source description text, no outside link). "Open" is only on rows with an
 * offer and our own redirect; it shows the leaving notice first, then our redirect (`?ch=chat`) in the system browser.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../../theme/colors';
import { useI18n } from '../../stores/i18nStore';
import {
  MACHINE_COMPARE_CARD_COPY,
  MACHINE_MARKET_COPY,
  machineCardRowOpens,
  machineDepreciationLine,
  machineModelName,
  machineNoteTexts,
  machineRowLines,
} from '../../services/machineMarket';
import { openMachineOfferWithNotice } from '../../services/machineMarketRuntime';
import type { MachineCompareCardV1 } from '../../../shared/types/machine-market';

export function MachineCompareCard({ card, testID }: { card: MachineCompareCardV1; testID?: string }) {
  const { t, language } = useI18n();
  const zh = language !== 'en';
  return (
    <View style={styles.card} testID={testID}>
      <Text style={styles.title}>{t(MACHINE_COMPARE_CARD_COPY.title)}</Text>
      <Text style={styles.hint}>{`${t(MACHINE_COMPARE_CARD_COPY.model)}  ${machineModelName(card.modelId)}`}</Text>
      {card.rows.map((row, index) => {
        const lines = machineRowLines(row, zh);
        const depreciation = machineDepreciationLine(row, zh);
        const key = row.offerRef ?? `${row.lane}-${index}`;
        return (
          <View key={key} style={styles.row} testID={testID ? `${testID}-row-${index}` : undefined}>
            <Text style={styles.lane}>{lines.lane}</Text>
            <Text style={styles.rowTitle}>{row.title}</Text>
            <Text style={styles.money}>{lines.monthly}</Text>
            {lines.perMTok ? <Text style={styles.hint}>{lines.perMTok}</Text> : null}
            {depreciation ? <Text style={styles.hint}>{depreciation}</Text> : null}
            {lines.fit ? <Text style={styles.hint}>{lines.fit}</Text> : null}
            <Text style={styles.hint}>{lines.facts}</Text>
            {machineCardRowOpens(row) ? (
              <TouchableOpacity
                style={styles.open}
                onPress={() => openMachineOfferWithNotice(t, null, row.offerRef, 'chat')}
                accessibilityRole="link"
                testID={testID ? `${testID}-open-${index}` : undefined}
              >
                <Text style={styles.openText}>{t(MACHINE_MARKET_COPY.open)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
      {machineNoteTexts(card.notes, zh).map((text) => (
        <Text key={text} style={styles.note}>
          {text}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgCard, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: '800' },
  row: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 2 },
  lane: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  rowTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  money: { color: colors.textPrimary, fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  note: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  open: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' },
  openText: { color: colors.accent, fontSize: 13, fontWeight: '800' },
});

export default MachineCompareCard;
