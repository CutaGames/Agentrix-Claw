/**
 * C-121 F1 item 7 (inventory 3.2 item 5): hardware pairing, watches and the local AI model are not deleted; they moved
 * off the first screen into a 高级 fold that starts closed (我的 → 设备, 我的 → 设置).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

describe('我的 → 设备', () => {
  const screen = read('src/screens/four-zone/MyDevicesScreen.tsx');
  it('keeps hardware pairing and watches, inside the 高级 fold that starts closed', () => {
    expect(screen).toContain("zh: '高级：硬件和手表'");
    expect(screen).toContain('const [advancedOpen, setAdvancedOpen] = React.useState(false);');
    const fold = screen.indexOf('{advancedOpen ? (');
    expect(fold).toBeGreaterThan(screen.indexOf('testID="my-devices-advanced"'));
    for (const id of ['testID="my-devices-manage-hardware"', 'testID="my-devices-wearables"']) expect(screen.indexOf(id)).toBeGreaterThan(fold);
    expect(screen).toContain("navigation.navigate('ToyBinding')");
    expect(screen).toContain("navigation.navigate('WearableHub')");
  });
});

describe('我的 → 设置', () => {
  const screen = read('src/screens/me/ClawSettingsScreen.tsx');
  it('the local AI model is the last group, 高级, closed until tapped; the row still opens its page', () => {
    expect(screen).toContain("zh: '高级：本机模型'");
    expect(screen).toContain('const [advancedOpen, setAdvancedOpen] = useState(false);');
    expect(screen).toMatch(/advancedGroup,\r?\n  \];/);
    expect(screen).not.toContain("title: t({ en: 'AI Engine', zh: 'AI 引擎' })");
    expect(screen).toContain('(group.advanced && !advancedOpen ? [] : group.items).map(');
    expect(screen).toContain('testID="settings-advanced-toggle"');
    expect(screen).toContain("navigation.navigate('LocalAiModel' as never);");
  });

  it('O-22: watches have one entry (我的 → 设备 → 高级) and appearance one place (我的 → 外观)', () => {
    expect(screen).not.toContain('WearableHub');
    expect(screen).not.toContain("id: 'wearable-devices'");
    expect(read('src/screens/four-zone/MyDevicesScreen.tsx')).toContain("navigation.navigate('WearableHub')");
    expect(screen).toContain("navigation.navigate('Appearance' as never);");
  });
});
