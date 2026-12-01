/**
 * The top of 发起商量 and 发起每周固定 while 「让分身替我商量」 is off (M-19). The server refuses to start until it is on, and
 * it is off for everyone new, so the form says so before anything is filled in and 「打开」 turns it on right here. Nothing
 * shows while the settings are being read or could not be read; the refusal under the form still covers that.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { mobileTwinHuddleClient } from '../../services/twinHuddleSession';
import { twinHuddleFailureWords } from '../../services/twinHuddleView';
import { twinHuddleProfileQuery } from './twinHuddleProfileQuery';

export function TwinHuddleOptInNotice() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const profile = useQuery(twinHuddleProfileQuery);
  const turnOn = useMutation({
    mutationFn: () => mobileTwinHuddleClient().updateProfile({ optIn: true }),
    onSuccess: (saved) => queryClient.setQueryData(twinHuddleProfileQuery.queryKey, saved),
  });

  if (!profile.data) return null;
  if (profile.data.optIn) {
    return turnOn.isSuccess ? (
      <Text style={styles.done} testID="twin-huddle-opt-in-done">
        {t({ en: 'Turned on. You can start now.', zh: '已打开，可以发起了。' })}
      </Text>
    ) : null;
  }
  return (
    <View style={styles.card} testID="twin-huddle-opt-in-needed">
      <Text style={styles.title}>{t({ en: 'Turn on "Let my twin plan for me" before you start', zh: '要先打开「让分身替我商量」才能发起' })}</Text>
      <Text style={styles.muted}>
        {t({
          en: 'Once it is on, when friends ask you, your twin also answers from your calendar first and asks you about the rest. You can turn it off in Planning settings any time.',
          zh: '打开以后，朋友约你时，分身也会先按你的日历回答，答不了的再问你。在「约时间设置」里随时能关。',
        })}
      </Text>
      {turnOn.isError ? <Text style={styles.problem}>{t(twinHuddleFailureWords(turnOn.error))}</Text> : null}
      <TouchableOpacity
        style={[styles.button, turnOn.isPending && styles.dim]}
        onPress={() => turnOn.mutate()}
        disabled={turnOn.isPending}
        accessibilityRole="button"
        testID="twin-huddle-opt-in-now"
      >
        {turnOn.isPending ? <ActivityIndicator /> : <Text style={styles.buttonText}>{t({ en: 'Turn on', zh: '打开' })}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.warning, backgroundColor: c.bgCard },
    title: { color: c.textPrimary, fontSize: 15, lineHeight: 21, fontWeight: '700' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    problem: { color: c.error, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    done: { color: c.textSecondary, fontSize: 13, lineHeight: 19, fontWeight: '600' },
    button: { minHeight: 44, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    dim: { opacity: 0.45 },
  });
