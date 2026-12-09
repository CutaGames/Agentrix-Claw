/**
 * C-15 (small item): the bar under the chat title showed the raw model id 「claude-haiku-4-5」, because the server lists
 * upstream ids with a date and the phone's default has none; the title showed the server's default name 「My Agent」 on
 * a Chinese screen.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { modelDisplayLabel, prettifyModelId } from '../modelDisplayLabel';
import { agentTitleName } from '../agentDisplayName';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const zh = (desc: { en: string; zh: string }) => desc.zh;
const en = (desc: { en: string; zh: string }) => desc.en;

describe('model names in the chat bar', () => {
  const server = [
    { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
    { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra' },
  ];
  const builtIn = [{ id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (平台默认 API)' }];

  it('matches the phone default to the server id that carries a date', () => {
    expect(modelDisplayLabel('claude-haiku-4-5', [server, builtIn])).toBe('Claude Haiku 4.5');
  });

  it('falls back to the built-in list, without its trailing note', () => {
    expect(modelDisplayLabel('claude-haiku-4-5', [[], builtIn])).toBe('Claude Haiku 4.5');
  });

  it('uses the label of an exact id', () => {
    expect(modelDisplayLabel('gpt-5.6-terra', [server])).toBe('GPT-5.6 Terra');
  });

  it('tidies an id found in no list instead of showing it raw', () => {
    expect(modelDisplayLabel('claude-sonnet-4-6', [server, builtIn])).toBe('Claude Sonnet 4.6');
    expect(prettifyModelId('gemini-3.1-pro')).toBe('Gemini 3.1 Pro');
    expect(prettifyModelId('claude-haiku-4-5-20251001')).toBe('Claude Haiku 4.5');
  });

  it('keeps a label as it is, minus a trailing note', () => {
    expect(modelDisplayLabel('Claude Haiku 4.5', [])).toBe('Claude Haiku 4.5');
    expect(modelDisplayLabel('Qwen 2.5 0.5B (端侧)', [])).toBe('Qwen 2.5 0.5B');
    expect(modelDisplayLabel('', [server])).toBe('');
    expect(modelDisplayLabel(null, [server])).toBe('');
  });
});

describe('the chat title', () => {
  it('shows the server default name in the app language', () => {
    expect(agentTitleName('My Agent', zh)).toBe('我的 Agent');
    expect(agentTitleName('My Agent', en)).toBe('My Agent');
    expect(agentTitleName('Agent', zh)).toBe('我的 Agent');
    expect(agentTitleName('  ', zh)).toBe('我的 Agent');
  });

  it('keeps a name the person chose', () => {
    expect(agentTitleName('小灵', en)).toBe('小灵');
    expect(agentTitleName('Spark', zh)).toBe('Spark');
  });

  it('the chat screen uses both, in the bar and in the settings sheet', () => {
    const chat = fs.readFileSync(path.join(ROOT, 'src/screens/agent/AgentChatScreen.tsx'), 'utf8');
    expect(chat).toContain('🤖 {agentTitleName(instanceName, t)}');
    // O-33: the settings sheet is chat/ChatSettingsSheet.tsx; the screen hands it the same label it shows in the bar.
    const sheet = fs.readFileSync(path.join(ROOT, 'src/screens/agent/chat/ChatSettingsSheet.tsx'), 'utf8');
    const handedOn = chat.split('chatBarModelLabel={chatBarModelLabel}').length - 1;
    expect(handedOn).toBe(1);
    expect(chat.split('{chatBarModelLabel}').length - 1 - handedOn).toBe(1);
    expect(sheet.split('{chatBarModelLabel}').length - 1).toBe(1);
    // m154 fix 2: the bar names the server's model for this Agent, never the phone's routing default.
    expect(chat).toContain('resolvedModelLabel || chatBarModelId({');
    expect(chat).toContain(') || t(PLATFORM_DEFAULT_MODEL_LABEL);');
    for (const source of [chat, sheet]) {
      expect(source).not.toContain('modelDisplayLabel(resolvedModelLabel || effectiveModelId');
      expect(source).not.toContain('?.label || effectiveModelId}');
    }
  });
});
