/**
 * MachineOfferScreen — 机器市场 → 一条挂牌 (machine economy stage 1, `EXPO_PUBLIC_MACHINE_MARKET_ENABLED=1`; machineMarket.ts).
 *
 * One public listing: its source and when we fetched it, the machine, the price and how it is verified. With the usage
 * the market page passed, its own row is worked out here with the shared pure function (the same numbers as the server).
 * "Open" shows the leaving notice, naming the source, then our redirect in the system browser. Back returns to the market.
 */
import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import {
  MACHINE_ASSURANCE_COPY,
  MACHINE_LANE_COPY,
  MACHINE_MARKET_COPY,
  MACHINE_MARKET_MOBILE_FAILURE_COPY,
  machineLaneOfMode,
  machineLocalMinute,
  machineOfferPriceText,
  machineOfferRowFor,
  machineOfferSpecText,
  machineRowLines,
} from '../../services/machineMarket';
import { MACHINE_MARKET_QUERY_KEY, mobileMachineMarketClient, openMachineOfferWithNotice } from '../../services/machineMarketRuntime';
import { decodeMachineWorkloadV1 } from '../../../shared/types/machine-market';

type Copy = { zh: string; en: string };

export function MachineOfferScreen({ route }: { route?: { params?: { offerRef?: string; workload?: unknown } } }) {
  const { t, language } = useI18n();
  const zh = language !== 'en';
  const styles = useThemedStyles(makeStyles);
  const client = React.useMemo(() => mobileMachineMarketClient(), []);
  const offerRef = typeof route?.params?.offerRef === 'string' ? route.params.offerRef : '';
  const workload = React.useMemo(() => {
    const decoded = decodeMachineWorkloadV1(route?.params?.workload);
    return decoded.ok === true ? decoded.value : null;
  }, [route?.params?.workload]);
  const offer = useQuery({
    queryKey: [...MACHINE_MARKET_QUERY_KEY, 'offer', offerRef],
    queryFn: () => client.getOffer(offerRef),
    retry: 0,
    staleTime: 60_000,
  });
  const result = offer.data;
  const view = result?.ok === true ? result.value : null;
  const row = view && workload ? machineOfferRowFor(view, workload) : null;
  const lines = row ? machineRowLines(row, zh) : null;
  const line = (label: Copy, value: string | null, testID?: string) =>
    value ? (
      <Text style={styles.line} testID={testID}>
        <Text style={styles.label}>{`${t(label)}  `}</Text>
        {value}
      </Text>
    ) : null;
  const fetched = view ? machineLocalMinute(view.fetchedAt) : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="machine-offer-screen">
      {offer.isLoading ? <ActivityIndicator /> : null}
      {result?.ok === false ? (
        <View style={styles.notice} testID={`machine-offer-failure-${result.failure}`}>
          <Text style={styles.noticeText}>{t(MACHINE_MARKET_MOBILE_FAILURE_COPY[result.failure])}</Text>
        </View>
      ) : null}
      {view ? (
        <>
          <Text style={styles.lane}>{t(MACHINE_LANE_COPY[machineLaneOfMode(view.mode)])}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {view.title}
          </Text>
          <View style={styles.block}>
            {line(MACHINE_MARKET_COPY.source, view.sourceName)}
            {line(MACHINE_MARKET_COPY.fetchedAt, fetched)}
            {line(MACHINE_MARKET_COPY.spec, machineOfferSpecText(view, zh))}
            {line(MACHINE_MARKET_COPY.price, machineOfferPriceText(view, zh), 'machine-offer-price')}
            {line(MACHINE_MARKET_COPY.region2, view.spec.regionLabel)}
            {line(MACHINE_MARKET_COPY.assurance, t(MACHINE_ASSURANCE_COPY[view.assurance]))}
          </View>
          {lines ? (
            <>
              <Text style={styles.section}>{t(MACHINE_MARKET_COPY.yourUsage)}</Text>
              <View style={styles.block} testID="machine-offer-row">
                <Text style={styles.line}>{lines.monthly}</Text>
                {lines.perMTok ? <Text style={styles.muted}>{lines.perMTok}</Text> : null}
                {lines.fit ? <Text style={row?.fits === 'no' ? styles.warn : styles.muted}>{lines.fit}</Text> : null}
                <Text style={styles.muted}>{lines.facts}</Text>
              </View>
            </>
          ) : null}
          <TouchableOpacity
            style={styles.primary}
            onPress={() => openMachineOfferWithNotice(t, view.sourceName, view.offerRef, 'mobile')}
            accessibilityRole="link"
            testID="machine-offer-open"
          >
            <Text style={styles.primaryText}>{t(MACHINE_MARKET_COPY.open)}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 10, paddingBottom: 40 + GLOBAL_PTT_SCROLL_INSET },
    lane: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    title: { color: c.textPrimary, fontSize: 22, fontWeight: '800', marginBottom: 6 },
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 8 },
    notice: { backgroundColor: c.bgCard, borderColor: c.warning, borderWidth: 1, borderRadius: 14, padding: 14 },
    noticeText: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    block: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
    line: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    label: { color: c.textSecondary, fontSize: 13, fontWeight: '700' },
    muted: { color: c.textMuted, fontSize: 12, lineHeight: 18 },
    warn: { color: c.warning, fontSize: 13, fontWeight: '700' },
    primary: { minHeight: 48, borderRadius: 14, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 6 },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
  });
