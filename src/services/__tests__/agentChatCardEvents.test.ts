/**
 * O-33 (m154 debt3a): the stream events that put a card on the latest answer moved out of the chat screen's
 * handleStructuredStreamEvent into src/screens/agent/chat/messageCardEvents.ts. Same handling: which events stop
 * there, which go on to the end-of-turn code, and which bubble gets the card.
 */
import { describe, expect, it } from '@jest/globals';
import { applyCardStreamEvent } from '../../screens/agent/chat/messageCardEvents';
import type { Message } from '../../screens/agent/chat/chatShared';
import { CREATE_SHOP_TOOL_NAME, extractConversationalCreate } from '../../../shared/types/conversational-create';

function harness(initial: Message[]) {
  let messages = initial;
  let calls = 0;
  const setMessages = (next: Message[] | ((prev: Message[]) => Message[])) => {
    calls += 1;
    messages = typeof next === 'function' ? next(messages) : next;
  };
  return { setMessages: setMessages as any, get messages() { return messages; }, get calls() { return calls; } };
}

const at = (id: string, role: Message['role']): Message => ({ id, role, content: id, createdAt: 0 });
const shopOutput = {
  status: 'published',
  creationId: 'c-9',
  title: '手冲店',
  coverUrl: 'https://cdn.agentrix.top/covers/x.png',
  shareCode: 'Z9',
  landingUrl: 'https://agentrix.top/w/Z9',
  deepLink: 'agentrix://world/creation/Z9',
};

describe('card events from the chat stream', () => {
  it('ignores retired lsm_* tool results and stops there', () => {
    const h = harness([at('a1', 'assistant')]);
    expect(applyCardStreamEvent({ type: 'tool_result', toolName: 'lsm_quote', result: {} } as any, h.setMessages)).toBe(true);
    expect(h.calls).toBe(0);
  });

  it('a create_shop result goes on the latest assistant answer, not on a later user message', () => {
    const h = harness([at('a1', 'assistant'), at('a2', 'assistant'), at('u3', 'user')]);
    const event = { type: 'tool_result', toolName: CREATE_SHOP_TOOL_NAME, result: shopOutput } as any;
    expect(applyCardStreamEvent(event, h.setMessages)).toBe(true);
    const expected = extractConversationalCreate({ toolCalls: [{ name: CREATE_SHOP_TOOL_NAME, output: shopOutput }] });
    expect(expected).not.toBeNull();
    expect(h.messages.map((m) => m.conversationalCreate ?? null)).toEqual([null, expected, null]);
  });

  it('other tool results, text and the end of the turn go on to the screen', () => {
    const h = harness([at('a1', 'assistant')]);
    expect(applyCardStreamEvent({ type: 'tool_result', toolName: 'web_search', result: { hits: [] } } as any, h.setMessages)).toBe(false);
    expect(applyCardStreamEvent({ type: 'text', text: 'hi' } as any, h.setMessages)).toBe(false);
    expect(applyCardStreamEvent({ type: 'done', reason: 'max_tokens' } as any, h.setMessages)).toBe(false);
    expect(h.calls).toBe(0);
  });

  it('with the payment card switch off (the default), an approval request stops there and adds nothing', () => {
    const h = harness([at('a1', 'assistant')]);
    const event = { type: 'approval_required', approvalRef: 'spa_abc', spend: {}, expiresAt: '2030-01-01T00:00:00Z' } as any;
    expect(applyCardStreamEvent(event, h.setMessages)).toBe(true);
    expect(h.messages[0].spendApprovals).toBeUndefined();
  });

  it('with the automation switch off (the default), a proposal stops there and leaves the answers as they were', () => {
    const before = [at('a1', 'assistant')];
    const h = harness(before);
    expect(applyCardStreamEvent({ type: 'automation_proposal', proposal: {} } as any, h.setMessages)).toBe(true);
    expect(h.messages).toBe(before);
  });
});
