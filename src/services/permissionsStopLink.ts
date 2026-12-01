/**
 * C-85 #3 ① (低): 「我的 → 权限与急停」 had no emergency stop on it. The stop is 立即停止分身 on 分身 → 公开状态与急停
 * (TwinStatusScreen); the page now has one line that opens it, so the name of the page and of its row on 「我的」 stay true.
 * Back on that page goes to 我的 again, where this page is still open (TwinPageBack, M-21).
 */
import type { TwinBackTo } from '../navigation/four-zone/twinBackTo';

export const PERMISSIONS_STOP_COPY = {
  title: { zh: '急停在「分身」里', en: 'The emergency stop is under 分身' },
  hint: { zh: '要马上让分身停下，去「公开状态与急停」，点「立即停止分身」。', en: 'To stop your twin at once, open “Visibility and stop” and tap “Stop twin now”.' },
  button: { zh: '去急停', en: 'Go to the stop' },
} as const;

/** `navigation.navigate(...)` arguments for the stop page, with back going to 我的. */
export function permissionsStopTarget(): [string, { screen: string; params: { screen: string; params: { tab: string; back: TwinBackTo }; initial: false } }] {
  return ['Main', { screen: 'Twin', params: { screen: 'TwinStatus', params: { tab: 'status', back: { tab: 'My' } }, initial: false } }];
}
