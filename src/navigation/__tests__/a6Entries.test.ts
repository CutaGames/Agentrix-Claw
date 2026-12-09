/**
 * A6 (IOS-4, IOS-5): the phone's way in to 日程 (is the calendar connected) and 带入与备份 (bring memory over). Both go
 * through the catalog route table, so the 事项 and 我的 lists and the `/go/...` links reach them without a new entry point.
 * Connecting the calendar and bringing memory over stay on the web; the pages hand off to it and make no write request.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { FOUR_ZONE_STACK_SCREENS, fourZoneTarget, resolveFourZoneNavigation } from '../four-zone/fourZoneRoutes';
import { WEB_SERVED_PHONE_PAGE_TABS, WEB_SERVED_UNBUILT_TABS, getZoneWebUrl } from '../../services/webHandoff';
import { MY_IMPORT_FILE_ON_WEB, MY_IMPORT_FILE_WEB_BUTTON, MY_IMPORT_PROMISES, MY_IMPORT_STEPS } from '../../services/myImportWords';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('route table', () => {
  it('日程 opens the calendar page in 事项, 带入与备份 the import page in 我的', () => {
    expect(fourZoneTarget('matters', 'schedule')).toEqual({ tab: 'Matters', screen: 'MattersSchedule' });
    expect(fourZoneTarget('my', 'import')).toEqual({ tab: 'My', screen: 'MyImport' });
    expect(FOUR_ZONE_STACK_SCREENS.Matters).toContain('MattersSchedule');
    expect(FOUR_ZONE_STACK_SCREENS.My).toContain('MyImport');
  });

  it('a link to either tab lands on its page, not on the "not on the phone yet" notice', () => {
    expect(resolveFourZoneNavigation({ zone: 'matters', tab: 'schedule' })).toEqual({
      name: 'Main',
      params: { screen: 'Matters', params: { screen: 'MattersSchedule', params: { tab: 'schedule' } } },
    });
    expect(resolveFourZoneNavigation({ zone: 'my', tab: 'import' })).toEqual({
      name: 'Main',
      params: { screen: 'My', params: { screen: 'MyImport', params: { tab: 'import' } } },
    });
  });

  it('both left the "not on the phone yet" list and keep a web page to hand off to', () => {
    expect(WEB_SERVED_UNBUILT_TABS.matters).toBeUndefined();
    expect(WEB_SERVED_UNBUILT_TABS.my).not.toContain('import');
    expect(WEB_SERVED_PHONE_PAGE_TABS).toEqual({ matters: ['schedule'], my: ['import'] });
    expect(getZoneWebUrl('matters', 'schedule', 'https://www.agentrix.top')).toBe('https://www.agentrix.top/go/matters/schedule');
    expect(getZoneWebUrl('my', 'import', 'https://www.agentrix.top')).toBe('https://www.agentrix.top/go/my/import');
  });
});

describe('screens are registered', () => {
  it('日程 in the 事项 stack, 带入与备份 in the 我的 stack, and the calendar row in 约时间设置', () => {
    const tabs = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(tabs).toContain('name="MattersSchedule" component={MattersScheduleScreen}');
    expect(tabs).toContain("MattersSchedule: { tab?: string; ref?: string } | undefined;");
    expect(read('src/navigation/MeStackNavigator.tsx')).toContain('name="MyImport" component={MyImportScreen}');
    expect(read('src/navigation/types.ts')).toContain('MyImport: { tab?: string; ref?: string } | undefined;');
    const settings = read('src/screens/four-zone/TwinHuddleSettingsScreen.tsx');
    expect(settings).toContain('<TwinCalendarRow />');
    expect(read('src/screens/four-zone/TwinCalendarRow.tsx')).toContain("screen: 'Matters', params: { screen: 'MattersSchedule'");
  });
});

describe('the pages hand off to the web and write nothing', () => {
  const schedule = read('src/screens/four-zone/MattersScheduleScreen.tsx');
  const importScreen = read('src/screens/four-zone/MyImportScreen.tsx');

  it('日程 reads and disconnects through calendarConnect.ts and opens the web schedule panel to connect', () => {
    expect(schedule).toContain("getZoneWebUrl('matters', 'schedule')");
    expect(schedule).toContain('readCalendarConnection(');
    expect(schedule).toContain('disconnectCalendar(');
    // disconnect asks first: the only place that starts it is the confirm dialog's own button
    expect(schedule.match(/disconnect\.mutate\(/g)).toHaveLength(1);
    expect(schedule).toContain("style: 'destructive', onPress: () => disconnect.mutate(connectionId)");
    expect(schedule).toContain('onPress={() => confirmDisconnect(ready.connectionId as string)}');
    // the state is read again when the app comes back to the front (the web sign-in happens outside the app)
    expect(schedule).toContain('useReadAgainOnFocus(');
  });

  it('带入与备份 itself makes no request and opens the web page; pasted text goes through the paste card (F-13)', () => {
    expect(importScreen).toContain("getZoneWebUrl('my', 'import')");
    expect(importScreen).not.toMatch(/fetch\(|apiFetch|transport|\.request\(/);
    // With EXPO_PUBLIC_MEMORY_BROUGHT_IN on it opens on 「带进来的」 (release-1203 gaps #1); off, no params, as before.
    expect(importScreen).toContain("navigation.navigate('MemoryManagement', MEMORY_BROUGHT_IN_ENABLED ? { tab: 'brought' } : undefined)");
    expect(importScreen).toContain('<MyImportPasteCard webUrl={webUrl} />');
  });

  it('the import words say confirm-before-write, no sign-in to ChatGPT or Claude, and undo', () => {
    expect(MY_IMPORT_STEPS).toHaveLength(3);
    const all = [...MY_IMPORT_STEPS, ...MY_IMPORT_PROMISES].map((copy) => copy.zh).join('\n');
    expect(all).toContain('确认后才写入');
    expect(all).toContain('不用登录');
    expect(all).toContain('撤回');
    for (const copy of [...MY_IMPORT_STEPS, ...MY_IMPORT_PROMISES]) {
      expect(copy.zh.length).toBeGreaterThan(0);
      expect(copy.en.length).toBeGreaterThan(0);
    }
  });
});
describe('O-16: bringing in a file', () => {
  const importScreen = read('src/screens/four-zone/MyImportScreen.tsx');
  it('O-16 #6: files are picked on the phone in the card; the web button stays for files the phone cannot read', () => {
    // The picker is a dependency (Expo SDK 54's version) and only the card's tap loads it (memoryBringIn.test.ts).
    const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string> };
    expect(pkg.dependencies?.['expo-document-picker']).toBe('~14.0.8');
    expect(importScreen).not.toMatch(/DocumentPicker|getDocumentAsync/);
    expect(read('src/screens/four-zone/MyImportPasteCard.tsx')).toContain('testID="my-import-file-pick"');
    expect(importScreen).toContain('{t(MY_IMPORT_FILE_ON_WEB)}');
    expect(importScreen).toContain('{t(MY_IMPORT_FILE_WEB_BUTTON)}');
    expect(importScreen.indexOf('<MyImportPasteCard webUrl={webUrl} />')).toBeLessThan(importScreen.indexOf('testID="my-import-file-note"'));
    expect(importScreen.indexOf('testID="my-import-file-note"')).toBeLessThan(importScreen.indexOf('testID="my-import-web"'));
    expect(MY_IMPORT_FILE_ON_WEB.zh).toContain('先看预览、勾选，确认后才写入');
    expect(MY_IMPORT_FILE_ON_WEB.zh).not.toContain('还不能从手机里选文件');
    expect(MY_IMPORT_FILE_WEB_BUTTON.zh).toBe('到网页上选文件带入');
  });
});
