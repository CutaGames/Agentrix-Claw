/**
 * M-24 (mobile-audit): when 需要你 shows the 打开通知 card (`components/NotificationPrompt.tsx`). Only with an account,
 * because a guest cannot register for pushes; never again once notifications are on or the card was closed.
 */
export function notificationPromptShown(input: { signedIn: boolean; notificationsEnabled: boolean; dismissed: boolean }): boolean {
  return input.signedIn && !input.notificationsEnabled && !input.dismissed;
}

/** F-9 (three-end-1121 C-15): what the phone says once the system dialog said no (App.tsx `afterPushPermissionDenied`). */
export const NOTIFICATIONS_DENIED_TEXT = Object.freeze({
  title: { en: 'Notifications are off', zh: '通知没有打开' },
  body: {
    en: 'To get them later, first allow notifications for Agentrix in the phone settings, then turn them on in Me → Settings → Notifications.',
    zh: '以后想收通知：先在手机的系统设置里允许 Agentrix 发通知，再到「我的 → 设置与隐私 → 通知」打开。',
  },
  ok: { en: 'OK', zh: '好' },
  openSettings: { en: 'Open phone settings', zh: '去系统设置' },
});
