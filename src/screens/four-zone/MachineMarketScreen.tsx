/**
 * MachineMarketScreen — 我的东西 → 看看跑模型怎么最划算 (machine economy stage 1, `EXPO_PUBLIC_MACHINE_MARKET_ENABLED=1`;
 * machineMarket.ts).
 *
 * One month of usage (an open model, input and output in million tokens, optionally a region) → the server's compare:
 * pay per token, rent, buy a card and, signed in, the owner's own machines (only the owner sees those). "Details" opens one
 * listing; "Open" shows the leaving notice and then our redirect in the system browser. Back returns to "My things".
 */
import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import {
  MACHINE_MARKET_COPY,
  MACHINE_MARKET_DEFAULT_WORKLOAD,
  MACHINE_MARKET_MOBILE_FAILURE_COPY,
  MACHINE_MARKET_REGIONS,
  machineAssumptionTexts,
  machineCompareQueryKey,
  machineDepreciationLine,
  machineMarketRequestOf,
  machineNoteTexts,
  machineOfferWorkloadOf,
  machineRowLines,
} from '../../services/machineMarket';
import { mobileMachineMarketClient, openMachineOfferWithNotice } from '../../services/machineMarketRuntime';
import { MACHINE_OPEN_MODEL_CATALOG_V1, type MachineCompareRequestV1, type MachineCompareRowV1 } from '../../../shared/types/machine-market';

export function MachineMarketScreen() {
  const { t, language } = useI18n();
  const zh = language !== 'en';
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const userId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
  const client = React.useMemo(() => mobileMachineMarketClient(), []);
  const [modelId, setModelId] = React.useState<string>(MACHINE_MARKET_DEFAULT_WORKLOAD.modelId);
  const [input, setInput] = React.useState<string>(String(MACHINE_MARKET_DEFAULT_WORKLOAD.monthlyInputMTok));
  const [output, setOutput] = React.useState<string>(String(MACHINE_MARKET_DEFAULT_WORKLOAD.monthlyOutputMTok));
  const [country, setCountry] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState<MachineCompareRequestV1 | null>(null);
  const [formInvalid, setFormInvalid] = React.useState(false);
  const [showAssumptions, setShowAssumptions] = React.useState(false);
  const compare = useQuery({
    // The signed-in person is in the key: their own machines are never shown to the next account on this phone.
    queryKey: machineCompareQueryKey(userId, submitted),
    queryFn: () => client.compare(submitted as MachineCompareRequestV1),
    enabled: submitted !== null,
    retry: 0,
    staleTime: 60_000,
  });

  const submit = () => {
    const request = machineMarketRequestOf({ modelId, input, output, country });
    setFormInvalid(request === null);
    if (request) setSubmitted(request);
  };

  const chip = (selected: boolean, label: string, onPress: () => void, key: string) => (
    <TouchableOpacity
      key={key}
      style={[styles.chip, selected ? styles.chipOn : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={`machine-market-chip-${key}`}
    >
      <Text style={selected ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );

  const result = compare.data;
  const rows: MachineCompareRowV1[] = result?.ok === true ? result.value.rows : [];

  const row = (item: MachineCompareRowV1, index: number) => {
    const lines = machineRowLines(item, zh);
    const depreciation = machineDepreciationLine(item, zh);
    const key = item.offerRef ?? `${item.lane}-${index}`;
    return (
      <View key={key} style={styles.item} testID={`machine-market-row-${key}`}>
        <Text style={styles.itemLane}>{lines.lane}</Text>
        <Text style={styles.itemLabel}>{item.title}</Text>
        <Text style={styles.itemMoney}>{lines.monthly}</Text>
        {lines.perMTok ? <Text style={styles.itemHint}>{lines.perMTok}</Text> : null}
        {depreciation ? <Text style={styles.itemHint}>{depreciation}</Text> : null}
        {lines.fit ? <Text style={item.fits === 'no' ? styles.warn : styles.itemHint}>{lines.fit}</Text> : null}
        <Text style={styles.itemHint}>{lines.facts}</Text>
        {showAssumptions
          ? machineAssumptionTexts(item, zh).map((text) => (
              <Text key={text} style={styles.muted}>{`· ${text}`}</Text>
            ))
          : null}
        {item.offerRef ? (
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.linkButton}
              onPress={() => navigation.navigate('MachineOffer', { offerRef: item.offerRef, workload: machineOfferWorkloadOf(submitted) })}
              accessibilityRole="button"
              testID={`machine-market-details-${item.offerRef}`}
            >
              <Text style={styles.linkText}>{t(MACHINE_MARKET_COPY.details)}</Text>
            </TouchableOpacity>
            {item.openPath ? (
              <TouchableOpacity
                style={styles.linkButton}
                onPress={() => openMachineOfferWithNotice(t, null, item.offerRef, 'mobile')}
                accessibilityRole="link"
                testID={`machine-market-open-${item.offerRef}`}
              >
                <Text style={styles.linkText}>{t(MACHINE_MARKET_COPY.open)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="machine-market-screen">
      <Text style={styles.title} accessibilityRole="header">
        {t(MACHINE_MARKET_COPY.marketTitle)}
      </Text>
      <Text style={styles.muted}>{t(MACHINE_MARKET_COPY.intro)}</Text>

      <Text style={styles.section}>{t(MACHINE_MARKET_COPY.model)}</Text>
      <View style={styles.chips}>
        {MACHINE_OPEN_MODEL_CATALOG_V1.map((model) => chip(modelId === model.id, model.displayName, () => setModelId(model.id), model.id))}
      </View>
      <Text style={styles.section}>{t(MACHINE_MARKET_COPY.input)}</Text>
      <TextInput
        style={styles.input}
        value={input}
        onChangeText={setInput}
        keyboardType="decimal-pad"
        accessibilityLabel={t(MACHINE_MARKET_COPY.input)}
        testID="machine-market-input"
      />
      <Text style={styles.section}>{t(MACHINE_MARKET_COPY.output)}</Text>
      <TextInput
        style={styles.input}
        value={output}
        onChangeText={setOutput}
        keyboardType="decimal-pad"
        accessibilityLabel={t(MACHINE_MARKET_COPY.output)}
        testID="machine-market-output"
      />
      <Text style={styles.section}>{t(MACHINE_MARKET_COPY.region)}</Text>
      <View style={styles.chips}>
        {MACHINE_MARKET_REGIONS.map((region) => chip(country === region.code, t(region.label), () => setCountry(region.code), region.code ?? 'any'))}
      </View>
      {formInvalid ? <Text style={styles.warn}>{t(MACHINE_MARKET_COPY.formInvalid)}</Text> : null}
      <TouchableOpacity style={styles.primary} onPress={submit} accessibilityRole="button" testID="machine-market-compare">
        <Text style={styles.primaryText}>{t(MACHINE_MARKET_COPY.compare)}</Text>
      </TouchableOpacity>
      {!userId ? <Text style={styles.muted}>{t(MACHINE_MARKET_COPY.mineHint)}</Text> : null}

      {compare.isFetching ? <ActivityIndicator /> : null}
      {result?.ok === false ? (
        <View style={styles.notice} testID={`machine-market-failure-${result.failure}`}>
          <Text style={styles.noticeText}>{t(MACHINE_MARKET_MOBILE_FAILURE_COPY[result.failure])}</Text>
        </View>
      ) : null}
      {compare.isError ? <Text style={styles.muted}>{t(MACHINE_MARKET_MOBILE_FAILURE_COPY.failed)}</Text> : null}
      {result?.ok === true && rows.length === 0 ? (
        <Text style={styles.muted} testID="machine-market-empty">
          {t(MACHINE_MARKET_COPY.empty)}
        </Text>
      ) : null}
      {rows.length > 0 ? <View style={styles.block}>{rows.map(row)}</View> : null}
      {result?.ok === true ? (
        <>
          <TouchableOpacity
            style={styles.row}
            onPress={() => setShowAssumptions((shown) => !shown)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showAssumptions }}
            testID="machine-market-assumptions"
          >
            <Text style={styles.rowLabel}>{t(MACHINE_MARKET_COPY.assumptions)}</Text>
            <Text style={styles.chevron}>{showAssumptions ? '⌃' : '⌄'}</Text>
          </TouchableOpacity>
          {showAssumptions ? <Text style={styles.muted}>{t(MACHINE_MARKET_COPY.howItWorks)}</Text> : null}
          {machineNoteTexts(result.value.notes, zh).map((text) => (
            <Text key={text} style={styles.muted}>
              {text}
            </Text>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 10, paddingBottom: 40 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 24, fontWeight: '800', marginBottom: 6 },
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 8 },
    muted: { color: c.textMuted, fontSize: 12, lineHeight: 18 },
    warn: { color: c.warning, fontSize: 13, fontWeight: '700' },
    notice: { backgroundColor: c.bgCard, borderColor: c.warning, borderWidth: 1, borderRadius: 14, padding: 14 },
    noticeText: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.input, color: c.textPrimary, paddingHorizontal: 12, fontSize: 15 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: c.border, justifyContent: 'center' },
    chipOn: { borderColor: c.accent, backgroundColor: c.cardAlt },
    chipText: { color: c.textSecondary, fontSize: 13 },
    chipTextOn: { color: c.textPrimary, fontSize: 13, fontWeight: '800' },
    primary: { minHeight: 48, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 6 },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
    block: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 14 },
    item: { gap: 3 },
    itemLane: { color: c.textSecondary, fontSize: 12, fontWeight: '700' },
    itemLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '700' },
    itemMoney: { color: c.textPrimary, fontSize: 14 },
    itemHint: { color: c.textMuted, fontSize: 12, lineHeight: 17 },
    actions: { flexDirection: 'row', gap: 18 },
    linkButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '800' },
    row: {
      minHeight: 52,
      backgroundColor: c.bgCard,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rowLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '600', flexShrink: 1 },
    chevron: { color: c.textMuted, fontSize: 18 },
  });
