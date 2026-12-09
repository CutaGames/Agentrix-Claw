/**
 * O-13 phone part (m154 fix 6): the brand is Agentrix. No 「Agentrix Claw」, 「Agentrix-Claw」, 「Powered by OpenClaw」 or 🦀
 * in what a person sees, and the agreed words (AI 账号与密钥, 本机模型, 急停记录, 电脑上, 绑定, 需要你, 信任与信誉, 设备出租) on
 * the pages that used the old ones. Package names, deep-link schemes, storage keys and routes are not wording and stay.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('expo-sharing', () => ({}));
jest.mock('expo-clipboard', () => ({}));
jest.mock('../api', () => ({ apiFetch: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { buildShareText } = require('../sharing.service') as typeof import('../sharing.service');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const OLD_BRAND = /Agentrix[ -]Claw|Powered by OpenClaw|🦀/;

/** Screens no navigator registers (O-26 deletes them); listed so a new use elsewhere still fails. */
const UNREGISTERED = new Set([
  'src/screens/auth/InvitationGateScreen.tsx',
  'src/screens/agent/OpenClawBindScreen.tsx',
  'src/screens/agent/LocalConnectScreen.tsx',
  'src/screens/onboarding/LocalDeployScreen.tsx',
  'src/screens/onboarding/DeploySelectScreen.tsx',
  'src/screens/social/GroupChatScreen.tsx',
  'src/screens/social/ChatListScreen.tsx',
  'src/watch/WatchApp.tsx',
]);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === '__mocks__') continue;
      out.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('the brand is Agentrix', () => {
  it('no old brand in any file the app can reach', () => {
    const offenders = sourceFiles(path.join(ROOT, 'src'))
      .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
      .filter((rel) => !UNREGISTERED.has(rel))
      .filter((rel) => OLD_BRAND.test(read(rel)));
    expect(offenders).toEqual([]);
  });

  it('the share card defaults say Agentrix', () => {
    const card = read('src/components/ShareCardView.tsx');
    expect(card).toContain("export const SHARE_CARD_DEFAULT_TITLE = 'Agentrix';");
    expect(card).toContain("export const SHARE_CARD_DEFAULT_SUBTITLE = Object.freeze({ zh: '你的 AI Agent', en: 'Your AI Agent' });");
    expect(card).toContain('const subtitle = subtitleProp ?? t(SHARE_CARD_DEFAULT_SUBTITLE);');
    expect(read('src/screens/ShareCardScreen.tsx')).toContain("title={title ?? 'Agentrix'}");
  });

  it('shared texts name Agentrix in both languages', () => {
    for (const kind of ['agent_result', 'skill', 'invite'] as const) {
      for (const lang of ['zh', 'en'] as const) {
        const text = buildShareText(kind, { url: 'https://agentrix.top/x', agentName: 'A', skillName: 'S', lang });
        expect(text).toContain('Agentrix');
        expect(text).not.toMatch(/OpenClaw|Claw/);
      }
    }
  });

  it('the settings version card, skill share and checkout share say Agentrix', () => {
    expect(read('src/screens/SettingsScreen.tsx')).toMatch(/\n\s+Agentrix\r?\n/);
    const skill = read('src/screens/market/ClawSkillDetailScreen.tsx');
    expect(skill).toContain('来看看 Agentrix 上的「');
    expect(skill).toContain("zh ? '🔗 分享推广' : '🔗 Share & Promote'");
    expect(read('src/screens/market/CheckoutScreen.tsx')).toContain('我刚在 Agentrix 上买了「');
  });
});

describe('m154 review #6: the retired name OpenClaw is not in what reachable pages show', () => {
  /** ApiKeysScreen's Copilot guide names an 「OpenClaw 兼容的中继服务」, a kind of third-party relay; left as is (fix-impl.md). */
  const PAGES = [
    'src/screens/market/ClawMarketplaceScreen.tsx',
    'src/screens/market/MarketplaceScreen.tsx',
    'src/screens/agent/AgentConsoleScreen.tsx',
  ];

  it.each(PAGES)('%s', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/(zh|en): ['"][^'"]*OpenClaw/);
    expect(source).not.toContain("'Restart your OpenClaw instance?'");
  });
});

describe('the agreed words (O-13)', () => {
  it('我的 and its titles', () => {
    const profile = read('src/screens/me/ProfileScreen.tsx');
    expect(profile).toContain("zh: 'AI 账号与密钥'");
    expect(profile).toContain("zh: '本机模型'");
    expect(profile).toContain("zh: '信任与信誉'");
    const stack = read('src/navigation/MeStackNavigator.tsx');
    expect(stack).not.toMatch(/AI 厂商与订阅|本地 AI 模型|zh: '元神'/);
  });

  it('急停记录, 电脑上, 绑定, 需要你', () => {
    expect(read('src/services/deviceSafetyReceipts.ts')).not.toContain('急停回执');
    expect(read('src/screens/agent/DesktopControlScreen.tsx')).not.toMatch(/急停回执|桌面控制/);
    expect(read('src/screens/me/ScanScreen.tsx')).toContain("zh: '绑定成功！'");
    expect(read('src/screens/four-zone/MattersHomeScreen.tsx')).toContain("t({ en: 'Needs you', zh: '需要你' })");
    expect(read('src/screens/four-zone/MyDevicesScreen.tsx')).toContain("zh: '设备出租收入'");
  });
});
