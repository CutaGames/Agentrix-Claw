/**
 * C-18 N-10: the chat title said 「我的 Agent」, but the first message still said 「你好！我是 My Agent，…」 and the input
 * 「给 My Agent 发消息…」. An Agent without a chosen name now greets without one, and the input uses the title's name.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { agentGreeting } from '../agentDisplayName';

const zh = (desc: { en: string; zh: string }) => desc.zh;
const en = (desc: { en: string; zh: string }) => desc.en;

describe('agentGreeting', () => {
  it('an Agent without a chosen name does not call itself My Agent', () => {
    for (const name of ['My Agent', 'my agent', 'Agent', '', '  ', null, undefined]) {
      expect(agentGreeting(name, zh)).toBe('你好！我是你的个人智能体。接下来想让我帮你做什么？');
      expect(agentGreeting(name, en)).toBe("Hi! I'm your personal AI agent. What would you like to do next?");
    }
  });

  it('keeps a chosen name in both languages', () => {
    expect(agentGreeting(' 小灵 ', zh)).toBe('你好！我是 **小灵**，你的个人智能体。接下来想让我帮你做什么？');
    expect(agentGreeting('Spark', en)).toBe("Hi! I'm **Spark**, your personal AI agent. What would you like to do next?");
  });
});

describe('the chat screen', () => {
  const chat = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'agent', 'AgentChatScreen.tsx'), 'utf8');

  it('greets with agentGreeting in the four places a chat starts, never with the raw name', () => {
    expect(chat.split('content: agentGreeting(instanceName, t),').length - 1).toBe(4);
    expect(chat).not.toMatch(/\*\*\$\{instanceName\}\*\*/);
  });

  it("the input says the title's name", () => {
    expect(chat).toMatch(/placeholder=\{t\(\{ en: `Message \$\{agentTitleName\(instanceName, t\)\}\.\.\.`, zh: `给 \$\{agentTitleName\(instanceName, t\)\} 发消息…` \}\)\}/);
    expect(chat).not.toMatch(/Message \$\{instanceName\}/);
  });
});
