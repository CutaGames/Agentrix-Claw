/**
 * Under 「朋友问我时，分身先替我答」 and 「让分身替我商量」 (M-29, M-31): why the twin will not answer although the switch is
 * on, and the one place that fixes it.
 * - TwinRepresentationHint: friends' questions and plans pass the twin's 代表范围 first, and a one-tap twin's only covers
 *   visitors on its web page. It names each missing box as the web form does. O-16: when the phone can add every missing
 *   box itself (no money, no answer modes), it opens the phone's 公开状态, whose 代表范围 widens; otherwise 公开状态 on the
 *   web. The mandate is read again when the app comes back to the front (and shares TwinMandateSection's query key), so
 *   the hint goes once the owner has widened it.
 * - TwinHintBox: the box itself, also used when no tier has a topic open.
 */
import React, { useEffect } from 'react';
import { AppState, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { useI18n } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { readTwinMandate } from '../../services/twinMandate';
import { isSafeTwinAgentId } from '../../services/twinStatus';
import { twinPrechatTopicNote, twinRepresentationGap, twinRepresentationGapWords, type TwinRepresentationUse } from '../../services/twinRepresentationGap';
import { getTwinStatusWebUrl, getTwinWebUrl } from '../../services/webHandoff';

type Words = { en: string; zh: string };

export function TwinHintBox({ title, body, action, onPress, testID }: { title?: Words; body: Words; action: Words; onPress: () => void; testID: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.box} testID={testID}>
      {title ? <Text style={styles.title}>{t(title)}</Text> : null}
      <Text style={styles.body}>{t(body)}</Text>
      <TouchableOpacity style={styles.button} onPress={onPress} accessibilityRole="button" testID={`${testID}-go`}>
        <Text style={styles.buttonText}>{t(action)}</Text>
      </TouchableOpacity>
    </View>
  );
}

export function TwinRepresentationHint({ use, on }: { use: TwinRepresentationUse; on: boolean }) {
  const queryClient = useQueryClient();
  const navigation = useNavigation<any>();
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const canRead = on && signedIn && isSafeTwinAgentId(agentAccountId);
  // TwinMandateSection reads under the same key, so a narrowing made there shows here too.
  const read = useQuery({ queryKey: ['four-zone', 'twin-mandate', agentAccountId], queryFn: () => readTwinMandate(agentAccountId), retry: 0, enabled: canRead });
  useEffect(() => {
    if (!canRead) return undefined;
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: ['four-zone', 'twin-mandate', agentAccountId] });
    });
    return () => front.remove();
  }, [agentAccountId, canRead, queryClient]);

  if (!canRead || read.data?.kind !== 'ready') return null;
  const gap = twinRepresentationGap(read.data.mandate, use);
  // 分身先聊 with a topic list: nothing is missing, but each round's topic is the referral's kind of need.
  const words = gap.kind !== 'ok' ? twinRepresentationGapWords(use, gap) : use === 'prechat' ? twinPrechatTopicNote(read.data.mandate) : null;
  if (!words) return null;
  return (
    <TwinHintBox
      title={words.title}
      body={words.detail}
      action={words.action}
      onPress={() =>
        words.onPhone
          ? navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinStatus', params: { tab: 'status' }, initial: false } })
          : void Linking.openURL(getTwinStatusWebUrl(agentAccountId) ?? getTwinWebUrl(agentAccountId)).catch(() => undefined)
      }
      testID={`twin-representation-hint-${use}`}
    />
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    box: { padding: 14, borderRadius: 12, backgroundColor: c.bgCard, borderWidth: 1, borderColor: c.warning, gap: 8 },
    title: { color: c.warning, fontSize: 15, fontWeight: '700' },
    body: { color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.accent, fontSize: 14, fontWeight: '700' },
  });
