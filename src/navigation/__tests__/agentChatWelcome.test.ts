/**
 * Mobile audit Q-5 (build 557, 11-21): on the chat page with no Agent yet, 「高级配置」 went to DeploySelect, and a finished
 * 「立即开始」 to SkillPack. Neither page is registered on the phone, so the taps did nothing; a failed set-up also went
 * to DeploySelect and said nothing. A guest's 「立即开始」 asked the server to make an Agent without an account.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('chat welcome page (no Agent yet)', () => {
  const chat = read('src/screens/agent/AgentChatScreen.tsx');
  const welcome = chat.slice(chat.indexOf('// Sprint 2: Auto-provision'), chat.indexOf('testID="agent-chat-screen"'));

  it('goes to no page that is not registered', () => {
    expect(welcome.length).toBeGreaterThan(0);
    for (const missing of ['DeploySelect', 'SkillPack', 'Advanced Setup', '高级配置']) expect(chat).not.toContain(missing);
    for (const route of ['DeploySelect', 'SkillPack']) {
      expect(read('src/navigation/RootNavigator.tsx')).not.toContain(`name="${route}"`);
      expect(read('src/navigation/MeStackNavigator.tsx')).not.toContain(`name="${route}"`);
    }
  });

  it('a finished set-up turns into the chat; a failed one says so on the page', () => {
    expect(welcome).toMatch(/\} else \{\n\s+setProvisionFailed\(true\);\n\s+\}\n\s+\} catch \{\n\s+setProvisionFailed\(true\);/);
    expect(welcome).toMatch(/\{provisionFailed \? \(\n\s+<Text [^>]*testID="agent-chat-welcome-failed">/);
    expect(welcome).toContain("zh: '暂时没准备好，请再试一次。'");
  });

  it('arriving by voice sets up once; after a failure it waits for a tap instead of asking again and again', () => {
    expect(welcome).toContain('voiceModeRequested && !provisioning && !provisionFailed) {');
    expect(welcome).toContain('[activeInstance, instanceId, voiceModeRequested, provisioning, provisionFailed, handleAutoProvision]');
  });

  it('a guest is offered sign-in, and set-up is never asked for without an account', () => {
    expect(chat).toContain('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(welcome).toContain('if (provisioning || !signedIn) return;');
    expect(welcome).toMatch(/onPress=\{signedIn \? handleAutoProvision : openSignIn\}/);
    expect(welcome).toContain("zh: '登录后，一键帮你准备好，就能开始对话。'");
  });
});
