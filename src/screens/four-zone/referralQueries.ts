/**
 * A5: the reads the referral pages share (introductions.ts), one definition each, so the twin home's entry, 转介,
 * 发起一次转介 and 信得过的同行 read the same cache. Every key starts with `REFERRALS_KEY`: after a step on any page,
 * one invalidation reads them all again.
 */
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { INTRODUCTIONS_ENABLED, IntroductionsError, referralsEntryShownV1 } from '../../services/introductions';
import { mobileIntroductionsClient } from '../../services/introductionsSession';
import { referralWaitsForMyAnswer, referralsWaitingForMe } from '../../services/introductionWords';
import type { IntroductionCfViewV1 } from '../../../shared/types/introduction';

export const REFERRALS_KEY = ['four-zone', 'referrals'] as const;

export const referralKeys = {
  cohort: [...REFERRALS_KEY, 'cohort'] as const,
  regulated: [...REFERRALS_KEY, 'regulated'] as const,
  customerFirst: [...REFERRALS_KEY, 'customer-first'] as const,
  ledger: [...REFERRALS_KEY, 'ledger'] as const,
  recipient: [...REFERRALS_KEY, 'as-recipient'] as const,
  list: [...REFERRALS_KEY, 'list'] as const,
  peers: [...REFERRALS_KEY, 'peers'] as const,
  peerSettings: [...REFERRALS_KEY, 'peer-settings'] as const,
  proposals: [...REFERRALS_KEY, 'proposals'] as const,
};

/** A 404 (the server switch, or outside the L9 list) is "no block here", not an error to show. */
export function referralBlockHidden(error: unknown): boolean {
  return error instanceof IntroductionsError && (error.failure === 'not_found' || error.failure === 'no_session');
}

export function useSignedInUserId(): string | null {
  return useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));
}

export function useReferralCohort() {
  const userId = useSignedInUserId();
  return useQuery({
    queryKey: [...referralKeys.cohort, userId],
    queryFn: () => mobileIntroductionsClient().cohort(),
    enabled: INTRODUCTIONS_ENABLED && !!userId,
    retry: 0,
    staleTime: 5 * 60_000,
  });
}

export function useCustomerFirstReferrals(enabled = true) {
  const userId = useSignedInUserId();
  return useQuery({
    queryKey: [...referralKeys.customerFirst, userId],
    queryFn: () => mobileIntroductionsClient().customerFirst(),
    enabled: INTRODUCTIONS_ENABLED && !!userId && enabled,
    retry: 0,
  });
}

/**
 * The twin home's 转介 row (M-07): drawn only once the L9 list said the owner is on it or something waits for them, and
 * naming how many customer-first referrals wait for the owner's approval. A list that answers 404 or a phone without an
 * account shows no row; another failure keeps it (the page says what went wrong), like the friend entries.
 */
export function useReferralsEntry(): { shown: boolean; waiting: number; answers: number; list: IntroductionCfViewV1[] | null; failed: boolean } {
  const cohort = useReferralCohort();
  const shown = referralsEntryShownV1({ built: INTRODUCTIONS_ENABLED, cohort: cohort.data, error: cohort.isError ? cohort.error : null });
  const list = useCustomerFirstReferrals(shown && cohort.data !== undefined);
  return {
    shown,
    waiting: list.data ? referralsWaitingForMe(list.data) : 0,
    // A5-12: referrals sent my way that wait for my answer, as a peer with an account.
    answers: list.data ? list.data.filter(referralWaitsForMyAnswer).length : 0,
    // `null` until read (or in a build without referrals): 需要你 and the tab then count nothing for it.
    list: shown && list.data ? list.data : null,
    failed: list.isError && !referralBlockHidden(list.error),
  };
}
