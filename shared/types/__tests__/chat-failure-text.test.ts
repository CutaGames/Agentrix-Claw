/**
 * C-86 #1: 伙伴 showed 「⚠️ 503 No available accounts: no available accounts」 with the model pool out of accounts, and the
 * Web chat passed the same text on. Both now say one plain sentence in the app's language.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { CHAT_UNAVAILABLE_TEXT, chatFailureText } from '../chat-failure-text';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

describe('a chat failure is said plainly', () => {
  it('the pool with no accounts', () => {
    expect(chatFailureText('503 No available accounts: no available accounts', 'zh')).toBe('AI 暂时用不了，过一会儿再试。');
    expect(chatFailureText('503 No available accounts: no available accounts', 'en')).toBe(CHAT_UNAVAILABLE_TEXT.en);
  });

  it('status codes, gateway and network words, and English under Chinese', () => {
    for (const raw of ['HTTP 502', 'Request failed with status code 500', 'Stream error', 'AI error', 'Upstream timed out', 'Monthly request limit exceeded', 'Something broke']) {
      expect({ raw, text: chatFailureText(raw, 'zh') }).toEqual({ raw, text: CHAT_UNAVAILABLE_TEXT.zh });
    }
    expect(chatFailureText('', 'zh')).toBe(CHAT_UNAVAILABLE_TEXT.zh);
    expect(chatFailureText(undefined, 'en')).toBe(CHAT_UNAVAILABLE_TEXT.en);
  });

  it('the app’s own sentences pass through', () => {
    expect(chatFailureText('你的 Agent 不在线，请重新连接后再试。', 'zh')).toBe('你的 Agent 不在线，请重新连接后再试。');
    expect(chatFailureText('Your agent is offline. Reconnect it or try again shortly.', 'en')).toBe('Your agent is offline. Reconnect it or try again shortly.');
  });

  it('伙伴 and the Web chat both use it', () => {
    const chat = read('src/screens/agent/AgentChatScreen.tsx');
    expect(chat).toContain("import { chatFailureText } from '../../../shared/types/chat-failure-text';");
    expect(chat).toContain('proxyFailureMessage = chatFailureText(err, language);');
    expect(chat).toContain('`⚠️ ${chatFailureText(err, language)}`');
    expect(chat).toContain('const friendlyMsg = chatFailureText(err?.message, language);');
    expect(chat).not.toContain('rawMsg');
    const web = read('frontend/lib/api/unifiedChat.ts');
    expect(web).toContain('handlers.onError(chatFailureText(msg, pageLanguage()), detail);');
  });
});
