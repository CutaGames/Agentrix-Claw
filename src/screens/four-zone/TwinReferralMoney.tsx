/**
 * A-5 (T-17, T-18): under a referral that started (`active`, or `closed` with its receipt still good), the receipt and the
 * share, as the web shows them (`pages/introductions/receipt.tsx`, `components/l9-orders/L9OrdersPanel.tsx` ShareBlock and
 * LinkedOrdersBlock). TEST MODE ONLY: the server records a share only on a test order, the App touches no payment switch.
 * - 「看回执」 opens the platform-signed receipt under the row: whether the signature holds, my role, the agreed share, when
 *   it started, its status; making a public check link stays on the web.
 * - 「我要分成」: each side clicks once, at a rate of 1% up to the server's cap and a service that needs no licence; the share
 *   is recorded only when both clicked the same rate. Withdrawing asks first and cannot be undone.
 * - The linked orders and what each one recorded (「分成已记账」 …); the income itself is on 分身 → 收入与回执.
 * A 404 (a server switch off, outside the L9 list, not A or B of it) draws that part not at all.
 */
import React, { useState } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { getTwinIncomeWebUrl } from '../../services/webHandoff';
import { INTRODUCTION_SHARE_CATEGORIES_V1, type IntroductionShareCategoryV1, type IntroductionShareOptinStatusV1 } from '../../../shared/types/l9-orders';
import type { IntroductionReceiptViewV1 } from '../../../shared/types/introduction-receipt-view';
import { IntroductionsError } from '../../services/introductions';
import { mobileIntroductionsClient } from '../../services/introductionsSession';
import {
  REFERRAL_LICENSED_NOTE_WORDS,
  REFERRAL_ORDER_NEXT_WORDS,
  REFERRAL_RECEIPT_REASON_WORDS,
  REFERRAL_RECEIPT_WORDS,
  REFERRAL_SHARE_CATEGORY_WORDS,
  REFERRAL_SHARE_WORDS,
  REFERRAL_TEST_MODE_WORDS,
  formatShareBps,
  receiptLocalTime,
  referralLinkedOrderWords,
  referralReceiptBothWantWords,
  referralShareAgreedWords,
  referralShareFailureWords,
  referralShareRates,
  referralShareSideWords,
  type Words,
} from '../../services/referralMoneyWords';
import { TwinEveryoneButton, type TwinEveryoneStyles } from './TwinEveryoneParts';
import { REFERRALS_KEY, referralBlockHidden, useSignedInUserId } from './referralQueries';

type T = (words: Words) => string;

export const referralMoneyKeys = {
  share: (id: string, userId: string | null) => [...REFERRALS_KEY, 'share', id, userId] as const,
  orders: (id: string, userId: string | null) => [...REFERRALS_KEY, 'orders', id, userId] as const,
  receipt: (id: string, userId: string | null) => [...REFERRALS_KEY, 'receipt', id, userId] as const,
};

function ReceiptBody({ view, share, styles, t }: { view: IntroductionReceiptViewV1; share: IntroductionShareOptinStatusV1 | null; styles: TwinEveryoneStyles; t: T }) {
  const W = REFERRAL_RECEIPT_WORDS;
  if (!view.verification.valid || !view.claims) {
    return (
      <Text style={styles.problem} testID="referral-receipt-invalid">
        {`${t(W.invalid)} ${view.verification.reasonCode ? t(REFERRAL_RECEIPT_REASON_WORDS[view.verification.reasonCode]) : ''}`.trim()}
      </Text>
    );
  }
  // With the share clicks on, the rate is the two clicks, not the one signed into the receipt (the web's ReceiptShare).
  const shareText = share === null ? formatShareBps(view.claims.share_bps) : share.agreed && share.agreedBps !== null ? t(referralReceiptBothWantWords(share.agreedBps)) : t(W.byChoices);
  const line = (label: Words, value: string, testID?: string) => (
    <View style={styles.spread}>
      <Text style={styles.label}>{t(label)}</Text>
      <Text style={styles.body} testID={testID}>{value}</Text>
    </View>
  );
  return (
    <>
      <Text style={styles.ok} testID="referral-receipt-valid">{t(W.valid)}</Text>
      {line(W.role, t(view.role === 'introducer' ? W.introducer : W.introduced))}
      {line(W.share, shareText, 'referral-receipt-share')}
      {line(W.startedAt, receiptLocalTime(view.claims.activated_at))}
      {line(W.status, t(view.status === 'active' ? W.active : W.closed))}
      {share !== null ? <Text style={styles.muted}>{t(W.unsigned)}</Text> : null}
      <Text style={styles.muted}>{t(W.shareOnWeb)}</Text>
      <Text style={styles.muted}>{t(W.noChain)}</Text>
    </>
  );
}

function ShareBlock({ introductionId, active, styles, t }: { introductionId: string; active: boolean; styles: TwinEveryoneStyles; t: T }) {
  const userId = useSignedInUserId();
  const queryClient = useQueryClient();
  const key = referralMoneyKeys.share(introductionId, userId);
  const status = useQuery({ queryKey: key, queryFn: () => mobileIntroductionsClient().shareStatus(introductionId), enabled: !!userId, retry: 0 });
  const [percent, setPercent] = useState(10);
  const [category, setCategory] = useState<IntroductionShareCategoryV1>('design_creative');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<Words | null>(null);
  if (status.isLoading || referralBlockHidden(status.error)) return null;
  if (status.isError || !status.data) return <Text style={styles.muted} testID={`referral-share-unreadable-${introductionId}`}>{t(REFERRAL_SHARE_WORDS.unreadable)}</Text>;
  const view = status.data;
  const rates = referralShareRates(view.capBps);
  const rate = rates.includes(percent) ? percent : rates[rates.length - 1];
  const run = async (call: () => Promise<IntroductionShareOptinStatusV1>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      queryClient.setQueryData(key, await call());
    } catch (error) {
      setNotice(referralShareFailureWords(error instanceof IntroductionsError ? error.failure : 'unavailable'));
      void queryClient.invalidateQueries({ queryKey: key });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };
  return (
    <View style={styles.item} testID={`referral-share-${introductionId}`}>
      <Text style={styles.cardTitle}>{t(REFERRAL_SHARE_WORDS.title)}</Text>
      <Text style={styles.body} testID={`referral-share-sides-${introductionId}`}>{`${t(referralShareSideWords(view.yours, true))} · ${t(referralShareSideWords(view.theirs, false))}`}</Text>
      {view.agreed && view.agreedBps !== null ? (
        <Text style={styles.ok} testID={`referral-share-agreed-${introductionId}`}>{t(referralShareAgreedWords(view.agreedBps))}</Text>
      ) : null}
      {active && !view.yours.want && !view.yours.withdrawn && rates.length > 0 ? (
        <>
          <Text style={styles.label}>{t(REFERRAL_SHARE_WORDS.rate)}</Text>
          <View style={styles.row}>
            {rates.map((p) => (
              <TouchableOpacity key={p} onPress={() => setPercent(p)} accessibilityRole="radio" accessibilityState={{ selected: rate === p, checked: rate === p }} testID={`referral-share-rate-${p}`}>
                <Text style={[styles.pill, rate === p ? styles.pillOn : null]}>{`${p}%`}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>{t(REFERRAL_SHARE_WORDS.category)}</Text>
          <View style={styles.row}>
            {INTRODUCTION_SHARE_CATEGORIES_V1.map((c) => (
              <TouchableOpacity key={c} onPress={() => setCategory(c)} accessibilityRole="radio" accessibilityState={{ selected: category === c, checked: category === c }} testID={`referral-share-category-${c}`}>
                <Text style={[styles.pill, category === c ? styles.pillOn : null]}>{t(REFERRAL_SHARE_CATEGORY_WORDS[c])}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TwinEveryoneButton
            styles={styles}
            kind="primary"
            label={t(REFERRAL_SHARE_WORDS.want)}
            disabled={busy}
            onPress={() => void run(() => mobileIntroductionsClient().shareWant(introductionId, rate * 100, category))}
            testID={`referral-share-want-${introductionId}`}
          />
        </>
      ) : null}
      {view.yours.want && !confirming ? (
        <TwinEveryoneButton styles={styles} label={t(REFERRAL_SHARE_WORDS.withdraw)} disabled={busy} onPress={() => setConfirming(true)} testID={`referral-share-withdraw-${introductionId}`} />
      ) : null}
      {confirming ? (
        <>
          <Text style={styles.warning}>{t(REFERRAL_SHARE_WORDS.withdrawWarning)}</Text>
          <TwinEveryoneButton
            styles={styles}
            kind="danger"
            label={t(REFERRAL_SHARE_WORDS.withdrawConfirm)}
            disabled={busy}
            onPress={() => void run(() => mobileIntroductionsClient().shareWithdraw(introductionId))}
            testID={`referral-share-withdraw-confirm-${introductionId}`}
          />
        </>
      ) : null}
      <Text style={styles.muted}>{t(REFERRAL_LICENSED_NOTE_WORDS)}</Text>
      {notice ? <Text style={styles.problem} accessibilityLiveRegion="polite">{t(notice)}</Text> : null}
    </View>
  );
}

function LinkedOrders({ introductionId, active, styles, t }: { introductionId: string; active: boolean; styles: TwinEveryoneStyles; t: T }) {
  const userId = useSignedInUserId();
  const navigation = useNavigation<any>();
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const orders = useQuery({ queryKey: referralMoneyKeys.orders(introductionId, userId), queryFn: () => mobileIntroductionsClient().linkedOrders(introductionId), enabled: !!userId, retry: 0 });
  // The same read as ShareBlock (one request): only the receiving side (party b) quotes the client, so only they get the quote link.
  const share = useQuery({ queryKey: referralMoneyKeys.share(introductionId, userId), queryFn: () => mobileIntroductionsClient().shareStatus(introductionId), enabled: !!userId, retry: 0 });
  const receiver = share.data?.yourParty === 'b';
  if (orders.isLoading || referralBlockHidden(orders.error)) return null;
  if (orders.isError || !orders.data) return <Text style={styles.muted}>{t(REFERRAL_SHARE_WORDS.ordersUnreadable)}</Text>;
  // R13 B1 T-18: with nothing linked yet, say what comes next and open the web quote (the deposit is paid from the quote link);
  // once a share is recorded, open 收入与回执 where the 转介分成 line is.
  const webUrl = getTwinIncomeWebUrl(agentAccountId || null);
  const recorded = orders.data.items.some((item) => item.shareState === 'recorded' || item.shareState === 'reversed');
  return (
    <View style={styles.item} testID={`referral-orders-${introductionId}`}>
      <Text style={styles.cardTitle}>{t(REFERRAL_SHARE_WORDS.ordersTitle)}</Text>
      {orders.data.items.length === 0 ? <Text style={styles.muted}>{t(REFERRAL_SHARE_WORDS.ordersEmpty)}</Text> : null}
      {orders.data.items.length === 0 && active ? <Text style={styles.muted} testID={`referral-orders-next-${introductionId}`}>{t(REFERRAL_ORDER_NEXT_WORDS.ordersEmptyNext)}</Text> : null}
      {orders.data.items.length === 0 && active && receiver && webUrl ? (
        <TwinEveryoneButton
          styles={styles}
          label={t(REFERRAL_ORDER_NEXT_WORDS.quoteOnWeb)}
          onPress={() => void Linking.openURL(webUrl).catch(() => undefined)}
          testID={`referral-orders-quote-web-${introductionId}`}
        />
      ) : null}
      {orders.data.items.map((item) => (
        <Text key={item.linkId} style={item.shareState === 'recorded' ? styles.ok : styles.body} testID={`referral-order-${item.linkId}`}>
          {t(referralLinkedOrderWords(item))}
        </Text>
      ))}
      {recorded ? (
        <TwinEveryoneButton styles={styles} label={t(REFERRAL_ORDER_NEXT_WORDS.seeIncome)} onPress={() => navigation.navigate('TwinIncome')} testID={`referral-orders-income-${introductionId}`} />
      ) : null}
    </View>
  );
}

function Receipt({ introductionId, styles, t }: { introductionId: string; styles: TwinEveryoneStyles; t: T }) {
  const userId = useSignedInUserId();
  const queryClient = useQueryClient();
  const receipt = useQuery({ queryKey: referralMoneyKeys.receipt(introductionId, userId), queryFn: () => mobileIntroductionsClient().receiptView(introductionId), enabled: !!userId, retry: 0 });
  const share = queryClient.getQueryData<IntroductionShareOptinStatusV1>(referralMoneyKeys.share(introductionId, userId)) ?? null;
  const W = REFERRAL_RECEIPT_WORDS;
  const failure = receipt.error instanceof IntroductionsError ? receipt.error.failure : null;
  return (
    <View style={styles.item} testID={`referral-receipt-${introductionId}`}>
      <Text style={styles.cardTitle}>{t(W.title)}</Text>
      {receipt.isLoading ? <Text style={styles.muted}>{t(W.checking)}</Text> : null}
      {receipt.isError ? (
        <Text style={failure === 'not_found' || failure === 'not_allowed' || failure === 'no_session' ? styles.body : styles.problem}>
          {t(failure === 'not_found' ? W.missing : failure === 'not_allowed' || failure === 'no_session' ? W.signIn : W.failed)}
        </Text>
      ) : null}
      {receipt.data ? <ReceiptBody view={receipt.data} share={share} styles={styles} t={t} /> : null}
    </View>
  );
}

/** The receipt, the share and the linked orders under one referral row (customer-first or the older kind). */
export function ReferralMoneyBlock({ introductionId, active, styles, t }: { introductionId: string; active: boolean; styles: TwinEveryoneStyles; t: T }) {
  const [open, setOpen] = useState(false);
  return (
    <View testID={`referral-money-${introductionId}`}>
      <Text style={styles.label}>{t(REFERRAL_TEST_MODE_WORDS)}</Text>
      <ShareBlock introductionId={introductionId} active={active} styles={styles} t={t} />
      <LinkedOrders introductionId={introductionId} active={active} styles={styles} t={t} />
      <TwinEveryoneButton
        styles={styles}
        label={t(open ? REFERRAL_RECEIPT_WORDS.hide : REFERRAL_RECEIPT_WORDS.open)}
        onPress={() => setOpen((value) => !value)}
        testID={`referral-receipt-toggle-${introductionId}`}
      />
      {open ? <Receipt introductionId={introductionId} styles={styles} t={t} /> : null}
    </View>
  );
}
