/**
 * 别人留给你的联系方式 (M-15, C-27): the contacts Visitors left when the twin could not answer them, newest first, with
 * 「接受」「不接受」 on the ones not handled yet. The same list and answers as the Web twin home (W-22). Opened from the
 * twin home's 本周 line, 需要你 → 待我处理, a 新留言 row on 通知 and the 分身 → 访客 push (M-14).
 */
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { twinEveryoneProWebUrl } from '../../services/twinEveryonePages';
import { decideTwinLead, twinLeadDecisionCopy, twinLeadMetaLine, twinLeadsQueryKey, type MobileTwinLead, type TwinLeadAnswer } from '../../services/twinLeads';
import { getTwinWebUrl } from '../../services/webHandoff';
import { TwinEveryoneButton, makeTwinEveryoneStyles } from './TwinEveryoneParts';
import { useTwinLeads } from './useTwinLeads';

/** The Web block the list lives in: on the twin home, or in the professional settings, which also export, mark and delete. */
const WEB_LEADS_ANCHOR = '#twin-block-services';

type Copy = { zh: string; en: string };

export function TwinLeadsScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const queryClient = useQueryClient();
  const { agentId, twin, read, leads, loading } = useTwinLeads();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ leadId: string; tone: 'ok' | 'problem'; text: Copy } | null>(null);

  // Contacts arrive without this phone doing anything: read again each time the page comes into view and each time the
  // app comes back to the front while it shows.
  const readAgain = useCallback(() => {
    if (agentId) void queryClient.invalidateQueries({ queryKey: twinLeadsQueryKey(agentId) }, { cancelRefetch: false });
  }, [agentId, queryClient]);
  useFocusEffect(
    useCallback(() => {
      readAgain();
      const front = AppState.addEventListener('change', (state) => {
        if (state === 'active') readAgain();
      });
      return () => front.remove();
    }, [readAgain]),
  );

  const answer = async (lead: MobileTwinLead, choice: TwinLeadAnswer) => {
    if (busy) return;
    setBusy(lead.id);
    setNotice(null);
    try {
      const outcome = await decideTwinLead(agentId, lead.id, choice);
      setNotice({ leadId: lead.id, ...twinLeadDecisionCopy(outcome, choice) });
      await queryClient.invalidateQueries({ queryKey: twinLeadsQueryKey(agentId) });
    } finally {
      setBusy(null);
    }
  };

  const ready = read.data?.kind === 'ready';
  const noTwin = !loading && agentId === '';
  const failed = !loading && agentId !== '' && !ready && (read.isError || read.data !== undefined);
  const webUrl = `${twin ? twinEveryoneProWebUrl(twin) : getTwinWebUrl(agentId || null)}${WEB_LEADS_ANCHOR}`;

  return (
    <ScrollView
      style={styles.screen}
      // Room under the last row for the floating mic (GLOBAL_PTT_SCROLL_INSET, T7 r1).
      contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]}
      refreshControl={<RefreshControl refreshing={read.isRefetching} onRefresh={() => void read.refetch()} />}
      testID="twin-leads"
    >
      <Text style={styles.title} accessibilityRole="header">
        {t({ zh: '别人留给你的联系方式', en: 'Contacts people left you' })}
      </Text>
      <Text style={styles.muted}>
        {t({ zh: '访客同意后留下的联系方式只给你本人，用于回复这一次的问题，到期自动删除。', en: 'Contacts Visitors consented to share are for you alone, to reply to that question; they are deleted when they expire.' })}
      </Text>
      {loading ? <ActivityIndicator testID="twin-leads-loading" /> : null}
      {noTwin ? (
        <View style={styles.card} testID="twin-leads-no-twin">
          <Text style={styles.body}>{t({ zh: '你还没有分身，还没有人能给你留联系方式。', en: 'You have no twin yet, so nobody can leave you a contact.' })}</Text>
        </View>
      ) : null}
      {failed ? (
        <View style={styles.card} testID="twin-leads-failed">
          <Text style={styles.body}>{t({ zh: '暂时读不到联系方式。', en: 'The contacts could not be read right now.' })}</Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '再试一次', en: 'Try again' })} onPress={() => void read.refetch()} testID="twin-leads-retry" />
        </View>
      ) : null}
      {ready && leads.length === 0 ? (
        <View style={styles.card} testID="twin-leads-empty">
          <Text style={styles.body}>{t({ zh: '还没有人给你留联系方式。', en: 'Nobody has left you a contact yet.' })}</Text>
          <Text style={styles.muted}>
            {t({ zh: '访客问到分身答不了的事时，可以给你本人留个联系方式，会列在这里。', en: 'When a visitor asks something your twin cannot answer, they can leave you a contact, and it shows up here.' })}
          </Text>
        </View>
      ) : null}
      {leads.map((lead) => (
        <View key={lead.id} style={styles.card} testID={`twin-leads-item-${lead.id}`}>
          <Text style={styles.label}>{t(twinLeadMetaLine(lead))}</Text>
          {/* Selectable: long-press copies the contact to reply with. */}
          <Text style={styles.cardTitle} selectable testID={`twin-leads-contact-${lead.id}`}>
            {lead.contact}
          </Text>
          {lead.message ? (
            <Text style={styles.body} selectable>
              {lead.message}
            </Text>
          ) : null}
          {lead.state === 'new' ? (
            <View style={styles.row}>
              <TwinEveryoneButton
                styles={styles}
                kind="primary"
                label={t({ zh: '接受', en: 'Accept' })}
                disabled={busy !== null}
                onPress={() => void answer(lead, 'accept')}
                testID={`twin-leads-accept-${lead.id}`}
              />
              <TwinEveryoneButton
                styles={styles}
                label={t({ zh: '不接受', en: 'Decline' })}
                disabled={busy !== null}
                onPress={() => void answer(lead, 'reject')}
                testID={`twin-leads-reject-${lead.id}`}
              />
              {busy === lead.id ? <ActivityIndicator /> : null}
            </View>
          ) : null}
          {notice?.leadId === lead.id ? (
            <Text style={notice.tone === 'ok' ? styles.ok : styles.problem} accessibilityLiveRegion="polite" testID={`twin-leads-notice-${notice.tone}`}>
              {t(notice.text)}
            </Text>
          ) : null}
        </View>
      ))}
      {ready ? (
        <>
          <Text style={styles.muted}>
            {t({ zh: '标成已联系、已成交，导出和删除，现在在网页的专业设置里做。', en: 'Marking contacted or converted, exporting and deleting are in the professional settings on the web for now.' })}
          </Text>
          <TwinEveryoneButton styles={styles} label={t({ zh: '在网页上打开', en: 'Open on the web' })} onPress={() => void Linking.openURL(webUrl).catch(() => undefined)} testID="twin-leads-web" />
        </>
      ) : null}
    </ScrollView>
  );
}
