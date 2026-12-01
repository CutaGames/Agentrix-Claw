/**
 * M-24 (mobile-audit): notifications were off on a fresh install and nothing asked, so the phone never registered for
 * pushes. 需要你 now shows one card to signed-in owners: 打开 turns the switch on (App.tsx then asks the system and
 * registers the phone), 不用了 closes it for good.
 */
import { describe, expect, it, beforeEach } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { notificationPromptShown } from '../notificationPrompt';
import { useSettingsStore } from '../../stores/settingsStore';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('when the card shows', () => {
  it('only to someone signed in, with notifications off, who has not closed it', () => {
    expect(notificationPromptShown({ signedIn: true, notificationsEnabled: false, dismissed: false })).toBe(true);
    expect(notificationPromptShown({ signedIn: false, notificationsEnabled: false, dismissed: false })).toBe(false);
    expect(notificationPromptShown({ signedIn: true, notificationsEnabled: true, dismissed: false })).toBe(false);
    expect(notificationPromptShown({ signedIn: true, notificationsEnabled: false, dismissed: true })).toBe(false);
  });
});

describe('the settings store', () => {
  beforeEach(() => {
    useSettingsStore.setState({ notificationsEnabled: false, notificationPromptDismissed: false });
  });

  it('starts with notifications off and the card not closed', () => {
    const source = read('src/stores/settingsStore.ts');
    expect(source).toMatch(/\n      notificationsEnabled: false,\n      notificationPromptDismissed: false,\n/);
  });

  it('不用了 remembers the card was closed and leaves notifications off', () => {
    useSettingsStore.getState().dismissNotificationPrompt();
    expect(useSettingsStore.getState().notificationPromptDismissed).toBe(true);
    expect(useSettingsStore.getState().notificationsEnabled).toBe(false);
  });

  it('打开 is the same switch as the one in settings', () => {
    useSettingsStore.getState().toggleNotifications(true);
    expect(useSettingsStore.getState().notificationsEnabled).toBe(true);
    expect(useSettingsStore.getState().notificationPromptDismissed).toBe(false);
  });
});

describe('the card and where it sits', () => {
  const card = read('src/components/NotificationPrompt.tsx');
  const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
  const app = read('App.tsx');

  it('turns the switch on or closes itself, and says where to change it later', () => {
    expect(card).toContain('if (!notificationPromptShown({ signedIn, notificationsEnabled, dismissed })) return null;');
    expect(card).toContain("useAuthStore((state) => state.isAuthenticated)");
    expect(card).toMatch(/onPress=\{\(\) => toggleNotifications\(true\)\}[^>]*testID="notification-prompt-on"/);
    expect(card).toMatch(/onPress=\{dismissNotificationPrompt\}[^>]*testID="notification-prompt-dismiss"/);
    expect(card).toContain("zh: '以后可以在「我的 → 设置与隐私 → 通知」里改。'");
  });

  it('sits right under the 需要你 title', () => {
    expect(matters).toContain("import { NotificationPrompt } from '../../components/NotificationPrompt';");
    expect(matters).toMatch(/t\(NAV_CATALOG\.matters\.label\)\}\n      <\/Text>\n      <NotificationPrompt \/>\n/);
    expect(matters.split('<NotificationPrompt />')).toHaveLength(2);
  });

  it('turning the switch on is what asks the system and registers the phone (App.tsx, unchanged)', () => {
    expect(app).toContain('if (skipStartupIntegrations || !isInitialized || !isAuthenticated || !token || !notificationsEnabled) {');
    expect(app).toContain('void registerForPushNotifications().then(async (pushToken) => {');
    expect(app).toContain('const { status } = await Notifications.requestPermissionsAsync();');
  });
});
