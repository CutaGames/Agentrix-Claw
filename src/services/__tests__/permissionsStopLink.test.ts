/**
 * C-85 #3 ① (低): 「我的 → 权限与急停」 had no emergency stop on it. It now has a line that opens 分身 → 公开状态与急停.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { PERMISSIONS_STOP_COPY, permissionsStopTarget } from '../permissionsStopLink';
import { twinBackRoutes, twinBackTo } from '../../navigation/four-zone/twinBackTo';
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
describe('权限与急停 says where the emergency stop is', () => {
  it('the line names the stop page and its button in both languages, using the stop page\'s own words', () => {
    expect(PERMISSIONS_STOP_COPY.hint.zh).toContain('公开状态与急停');
    expect(PERMISSIONS_STOP_COPY.hint.zh).toContain('立即停止分身');
    expect(PERMISSIONS_STOP_COPY.hint.en).toContain('Visibility and stop');
    expect(PERMISSIONS_STOP_COPY.hint.en).toContain('Stop twin now');
    const status = read('src/screens/four-zone/TwinStatusScreen.tsx');
    expect(status).toContain("zh: '立即停止分身'");
    expect(status).toContain("en: 'Stop twin now'");
  });
  it('opens 分身 → 公开状态, and back there goes to 我的 where this page is still open', () => {
    const [root, params] = permissionsStopTarget();
    expect(root).toBe('Main');
    expect(params.screen).toBe('Twin');
    expect(params.params.screen).toBe('TwinStatus');
    expect(params.params.initial).toBe(false);
    const back = twinBackTo(params.params.params);
    expect(back).toEqual({ tab: 'My' });
    expect(twinBackRoutes(back!)).toEqual(['My']);
  });
  it('the page shows the line at the top, and the stop page takes `back`', () => {
    const page = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
    expect(page).toContain('testID="permissions-stop-card"');
    expect(page).toContain('testID="permissions-open-stop"');
    expect(page.indexOf('permissions-stop-card')).toBeLessThan(page.indexOf('Permission Tier'));
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toContain('TwinStatus: { tab?: string; ref?: string; back?: TwinBackTo } | undefined;');
  });
  it('the row on 我的 keeps its name, which is now true', () => {
    expect(read('shared/types/nav-catalog.ts')).toContain("{ id: 'permissions', label: { zh: '权限与急停', en: 'Permissions & stop' } }");
  });
});
