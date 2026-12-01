/**
 * C-14 F-1 (three-end board): in a preview build the 「连接 staging」 switch sat behind 我的 → 设置与隐私, which a tester
 * reaches only after signing in or entering as a guest, and both go to production first. A long press on the login
 * page's logo now opens the same switch, in preview builds only.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the staging switch on the login page', () => {
  const login = read('src/screens/auth/LoginScreen.tsx');

  it('a long press on the logo opens it, and only a preview build lets the logo be pressed', () => {
    const start = login.indexOf('        <TouchableOpacity\n          activeOpacity={1}\n          disabled={!STAGING_SWITCH_BUILD}\n');
    expect(start).toBeGreaterThan(-1);
    const logo = login.slice(start, login.indexOf('</TouchableOpacity>', start));
    expect(logo).toContain('onLongPress={() => setStagingSwitchOpen(true)}');
    expect(logo).toContain('agentrix_logo_square_transparent.png');
    expect(logo).not.toContain('onPress=');
  });

  it('the switch is mounted only in a preview build, and renders nothing elsewhere', () => {
    expect(login).toContain("import { STAGING_SWITCH_BUILD } from '../../config/stagingMode';");
    expect(login).toContain(
      '{STAGING_SWITCH_BUILD ? <StagingSwitchModal visible={stagingSwitchOpen} onClose={() => setStagingSwitchOpen(false)} /> : null}',
    );
    expect(read('src/components/StagingSwitchModal.tsx')).toContain('if (!STAGING_SWITCH_BUILD) return null;');
  });

  it('the entry on 设置与隐私 stays', () => {
    const settings = read('src/screens/me/ClawSettingsScreen.tsx');
    expect(settings).toContain("onLongPress={item.id === 'version' && STAGING_SWITCH_BUILD ? () => setStagingSwitchOpen(true) : undefined}");
  });
});
