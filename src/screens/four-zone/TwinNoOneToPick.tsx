/**
 * What the start forms of 约个时间, 每周固定, 问遍身边人 and 帮我找人 say when there is no one to pick (M-24): who can be
 * picked and where to give them a tier (twinPickablePeople.ts). When this build has that place, 「去分档」 opens Agent 护照 on
 * the requests once someone's Agent has asked; before that there is no one to give a tier to, and it says so instead
 * (C-34). Both lists read again when the form comes back into view, so a tier given there shows on return.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { AGENT_COLLABORATION_ENABLED } from '../../services/agentCollaboration';
import { AGENT_REQUESTS_QUERY_KEY, readAgentRequests } from '../../components/AgentRequestsCard';
import {
  TWIN_ADD_BY_NAME_WORDS,
  TWIN_GIVE_TIER_WORDS,
  TWIN_NO_REQUESTS_YET_WORDS,
  twinNoOneToPickWords,
  type TwinPickVerb,
} from '../../services/twinPickablePeople';
import { useReadAgainOnFocus } from './useReadAgainOnFocus';

export function TwinNoOneToPick(props: { verb: TwinPickVerb; friendsKey: QueryKey; byName?: boolean; testID: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<{ navigate: (name: 'TwinPassport', params: { focus: 'requests' }) => void }>();
  useReadAgainOnFocus([props.friendsKey, AGENT_REQUESTS_QUERY_KEY]);
  const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0, enabled: AGENT_COLLABORATION_ENABLED });
  const asked = requests.data !== undefined && requests.data.requests.length > 0;
  const words = twinNoOneToPickWords(props.verb, AGENT_COLLABORATION_ENABLED);
  return (
    <View style={styles.card} testID={props.testID}>
      <Text style={styles.lead}>{t(words.lead)}</Text>
      <Text style={styles.muted}>{t(words.who)}</Text>
      {props.byName ? <Text style={styles.muted}>{t(TWIN_ADD_BY_NAME_WORDS)}</Text> : null}
      {requests.data !== undefined && !asked ? (
        <Text style={styles.muted} testID={`${props.testID}-no-requests`}>
          {t(TWIN_NO_REQUESTS_YET_WORDS)}
        </Text>
      ) : null}
      {asked ? (
        <TouchableOpacity
          style={styles.button}
          onPress={() => navigation.navigate('TwinPassport', { focus: 'requests' })}
          accessibilityRole="button"
          testID={`${props.testID}-give-tier`}
        >
          <Text style={styles.buttonText}>{t(TWIN_GIVE_TIER_WORDS)}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { gap: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.bgCard },
    lead: { color: c.textPrimary, fontSize: 14, lineHeight: 20, fontWeight: '700' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    button: { alignSelf: 'flex-start', minHeight: 44, marginTop: 4, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: c.accent, justifyContent: 'center' },
    buttonText: { color: c.accent, fontSize: 14, fontWeight: '700' },
  });
