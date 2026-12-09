/**
 * F-9 (three-end-1121 C-15): after 打开 on the 需要你 card, 不允许 in the system dialog left the app switch on, the card
 * went away, and the next start asked the system again by itself. Now a no from the system turns the switch back off,
 * keeps the card away, and says where to turn notifications on later (with a way to the phone settings).
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { NOTIFICATIONS_DENIED_TEXT, notificationPromptShown } from '../notificationPrompt';
import { useSettingsStore } from '../../stores/settingsStore';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('what the phone says after the system said no', () => {
  it('in both languages, with the way back in settings', () => {
    expect(NOTIFICATIONS_DENIED_TEXT.title).toEqual({ en: 'Notifications are off', zh: '通知没有打开' });
    expect(NOTIFICATIONS_DENIED_TEXT.body.zh).toContain('系统设置里允许 Agentrix 发通知');
    expect(NOTIFICATIONS_DENIED_TEXT.body.zh).toContain('「我的 → 设置与隐私 → 通知」');
    expect(NOTIFICATIONS_DENIED_TEXT.body.en).toContain('Me → Settings → Notifications');
    expect(NOTIFICATIONS_DENIED_TEXT.ok).toEqual({ en: 'OK', zh: '好' });
    expect(NOTIFICATIONS_DENIED_TEXT.openSettings).toEqual({ en: 'Open phone settings', zh: '去系统设置' });
  });
});

describe('the switch and the card after a no', () => {
  beforeEach(() => {
    useSettingsStore.setState({ notificationsEnabled: true, notificationPromptDismissed: false });
  });

  it('the switch is off again and the card does not come back', () => {
    const settings = useSettingsStore.getState();
    settings.toggleNotifications(false);
    settings.dismissNotificationPrompt();
    const after = useSettingsStore.getState();
    expect(after.notificationsEnabled).toBe(false);
    expect(notificationPromptShown({ signedIn: true, notificationsEnabled: after.notificationsEnabled, dismissed: after.notificationPromptDismissed })).toBe(false);
  });
});

describe('App.tsx', () => {
  const app = read('App.tsx');

  it('a denied permission goes through afterPushPermissionDenied before giving up', () => {
    // m154 fix 8: giving up also records why, so 设置 → 通知 can say the phone gets no pushes.
    expect(app).toContain("    if (finalStatus === 'denied') afterPushPermissionDenied();\n    if (finalStatus !== 'granted') {\n      recordPushFailed('permission_denied');\n      return null;\n    }\n");
  });

  it('which turns the switch off, keeps the card away and offers the phone settings', () => {
    const body = app.slice(app.indexOf('function afterPushPermissionDenied(): void {'), app.indexOf('async function registerForPushNotifications()'));
    expect(body).toContain('  settings.toggleNotifications(false);\n  settings.dismissNotificationPrompt();\n');
    expect(body).toContain('Alert.alert(say(NOTIFICATIONS_DENIED_TEXT.title), say(NOTIFICATIONS_DENIED_TEXT.body), [');
    expect(body).toContain("{ text: say(NOTIFICATIONS_DENIED_TEXT.ok), style: 'cancel' }");
    expect(body).toContain('onPress: () => void Linking.openSettings().catch(() => undefined)');
    expect(body).toContain("getCurrentLanguage() === 'en' ? text.en : text.zh");
  });

  it('the start-up registration itself is unchanged: on with the switch, off without it', () => {
    expect(app).toContain('if (skipStartupIntegrations || !isInitialized || !isAuthenticated || !token || !notificationsEnabled) {');
    expect(app).toContain('void registerForPushNotifications().then(async (pushToken) => {');
  });
});
