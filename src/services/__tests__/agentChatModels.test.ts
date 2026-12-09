/**
 * O-33 (m154 debt3a): the model helpers that moved out of AgentChatScreen.tsx into src/screens/agent/chat/chatModels.ts
 * work as they did there.
 */
import { describe, expect, it, jest } from '@jest/globals';

// The real service reaches native modules; only its default on-device id matters here.
jest.mock('../mobileLocalInference.service', () => ({ MobileLocalInferenceService: { modelId: 'default-local-model' } }));

import {
  LOCAL_ONLY_MODEL_IDS,
  estimateTokens,
  getLocalModelLabel,
  isLocalOnlyModelId,
  trimHistoryToTokenBudget,
} from '../../screens/agent/chat/chatModels';

describe('on-device models', () => {
  it('knows the on-device ids, including the service default, and nothing else', () => {
    for (const id of ['default-local-model', 'gemma-4-2b', 'gemma-4-4b', 'qwen3.5-omni-light', 'qwen2.5-omni-3b', 'gemma-nano-2b', 'gemma-nano-2b-local']) {
      expect([id, isLocalOnlyModelId(id)]).toEqual([id, true]);
    }
    expect(LOCAL_ONLY_MODEL_IDS.size).toBe(7);
    expect(isLocalOnlyModelId('claude-haiku-4-5')).toBe(false);
    expect(isLocalOnlyModelId('')).toBe(false);
    expect(isLocalOnlyModelId(null)).toBe(false);
    expect(isLocalOnlyModelId(undefined)).toBe(false);
  });

  it('names each on-device model, and Gemma 4 E2B for anything else', () => {
    expect(getLocalModelLabel('qwen3.5-omni-light')).toBe('Qwen 3.5 Omni Light (Local)');
    expect(getLocalModelLabel('qwen2.5-omni-3b')).toBe('Qwen 2.5 Omni 3B (Local)');
    expect(getLocalModelLabel('gemma-4-4b')).toBe('Gemma 4 E4B (Local)');
    expect(getLocalModelLabel('gemma-nano-2b-local')).toBe('Gemma Nano 2B (Local)');
    expect(getLocalModelLabel('gemma-nano-2b')).toBe('Gemma Nano 2B (Local)');
    expect(getLocalModelLabel('gemma-4-2b')).toBe('Gemma 4 E2B (Local)');
    expect(getLocalModelLabel('something-else')).toBe('Gemma 4 E2B (Local)');
  });
});

describe('the local context budget', () => {
  it('counts about two characters a token', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('a')).toBe(1);
    expect(estimateTokens('abcd')).toBe(2);
    expect(estimateTokens('abcde')).toBe(3);
  });

  it('keeps the newest turns that fit 4096 - 2048 - 400 - the new message', () => {
    const turn = (n: number, chars: number) => ({ role: n % 2 ? 'assistant' : 'user', content: String(n % 10).repeat(chars) });
    // Three newest turns are 500 tokens each. A 148-token message leaves 4096 - 2048 - 400 - 148 = 1500 tokens: all three
    // fit exactly; one token less and the third does not.
    const history = [turn(0, 2000), turn(1, 1000), turn(2, 1000), turn(3, 1000)];
    expect(trimHistoryToTokenBudget(history, 148)).toEqual(history.slice(1));
    expect(trimHistoryToTokenBudget(history, 149)).toEqual(history.slice(2));
  });

  it('keeps nothing when the new message alone fills the budget, and stops at the first turn that does not fit', () => {
    expect(trimHistoryToTokenBudget([{ role: 'user', content: 'hi' }], 1648)).toEqual([]);
    const history = [{ role: 'user', content: 'small' }, { role: 'assistant', content: 'x'.repeat(4000) }, { role: 'user', content: 'tiny' }];
    expect(trimHistoryToTokenBudget(history, 0)).toEqual([history[2]]);
  });
});
