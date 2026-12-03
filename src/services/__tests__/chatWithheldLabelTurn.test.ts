/**
 * release-1203 gaps (T-20, coord c121-t20-d): with brought-in memory not allowed, the reply should say 「已隐去 N 条」.
 * The stream sends thinking → context_layers → context_withheld → turn_info → text_delta → done, the label as a
 * structured `{ type: 'meta', kind: 'context_withheld' }` line. The shared parser dropped it, and the phone hung labels
 * on the latest assistant bubble. Now: the parser hands it over, and the label sits on this turn's bubble whether it
 * comes before or after the text, and stays when the text is final.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { AgentrixStreamParser } from '../../../shared/stream-parser';
import { describeContextWithheld, isChatLabelMetaKind, readChatRiskLabels, withTurnRiskLabels } from '../chatRiskLabels';

const WITHHELD = { schemaVersion: 1, type: 'meta', kind: 'context_withheld', count: 3 };
const sse = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const STREAM = [
  { type: 'thinking', text: 'Preparing' },
  { type: 'meta', kind: 'context_layers', layers: [] },
  WITHHELD,
  { type: 'turn_info', turnIndex: 0, messageCount: 6, contextTokens: 44, budgetRemaining: 3072, isCompacted: false },
  { type: 'text_delta', text: 'I don’t know.' },
  { type: 'done', reason: 'end_turn' },
];

describe('the shared parser', () => {
  it('hands structured meta lines to onStructuredMeta, in order, and not to onMeta', () => {
    const order: string[] = [];
    const structured: unknown[] = [];
    const legacy = jest.fn();
    const parser = new AgentrixStreamParser({
      onStructuredMeta: (meta) => { structured.push(meta); order.push(`meta:${meta.kind}`); },
      onMeta: legacy,
      onTextDelta: () => order.push('text'),
      onDone: () => order.push('done'),
    });
    parser.feed(STREAM.map(sse).join(''));
    expect(order).toEqual(['meta:context_layers', 'meta:context_withheld', 'text', 'done']);
    expect(structured[1]).toEqual(WITHHELD);
    expect(legacy).not.toHaveBeenCalled();
  });

  it('the phone passes on only the two label kinds; the desktop does the same', () => {
    expect(isChatLabelMetaKind(WITHHELD)).toBe(true);
    expect(isChatLabelMetaKind({ type: 'meta', kind: 'risk_label' })).toBe(true);
    expect(isChatLabelMetaKind({ type: 'meta', kind: 'context_layers' })).toBe(false);
    expect(isChatLabelMetaKind({ type: 'meta', requestId: 'r' })).toBe(false);
    const root = path.resolve(__dirname, '..', '..', '..');
    expect(fs.readFileSync(path.join(root, 'src/services/realtime.service.ts'), 'utf8')).toMatch(/onStructuredMeta: \(meta\) => \{\s*if \(isChatLabelMetaKind\(meta\)\) callbacks\.onMeta\?\.\(/);
    expect(fs.readFileSync(path.join(root, 'desktop/src/services/store.ts'), 'utf8')).toMatch(/onStructuredMeta: \(meta\) => \{[\s\S]{0,120}kind === "context_withheld" \|\| kind === "risk_label"\) callbacks\.onMeta\?\.\(/);
  });
});

type Msg = { id: string; role: string; content: string; streaming?: boolean; riskLabels?: ReturnType<typeof readChatRiskLabels> & object };
const labels = readChatRiskLabels(WITHHELD)!;

describe('the label goes on this turn’s bubble', () => {
  const before: Msg[] = [
    { id: 'user-1', role: 'user', content: 'q1' },
    { id: 'assistant-1', role: 'assistant', content: 'old answer' },
    { id: 'user-2', role: 'user', content: 'Do I take sugar?' },
    { id: 'assistant-2', role: 'assistant', content: '', streaming: true },
  ];

  it('meta before the text: on assistant-2, not the earlier one; the text and the final text keep it', () => {
    const { messages, attached } = withTurnRiskLabels(before, 'assistant-2', labels);
    expect(attached).toBe(true);
    expect(messages[1].riskLabels).toBeUndefined();
    let turn = messages[3];
    turn = { ...turn, content: turn.content + 'I don’t know.' };
    turn = { ...turn, streaming: false };
    expect(turn.riskLabels?.contextWithheld?.count).toBe(3);
    expect(describeContextWithheld(turn.riskLabels!.contextWithheld!)).toBe('已隐去 3 条：它们的数据级别不允许交给这次用的模型');
  });

  it('meta after the text: still on assistant-2', () => {
    const streamed = before.map((m) => (m.id === 'assistant-2' ? { ...m, content: 'I don’t know.', streaming: false } : m));
    const { messages } = withTurnRiskLabels(streamed, 'assistant-2', labels);
    expect(messages[3]).toMatchObject({ content: 'I don’t know.', riskLabels: { contextWithheld: { count: 3 } } });
    expect(messages[1].riskLabels).toBeUndefined();
  });

  it('bubble not there yet: nothing changes and it is not attached (the screen keeps it and puts it on later)', () => {
    const early = before.slice(0, 3);
    const first = withTurnRiskLabels(early, 'assistant-2', labels);
    expect(first.attached).toBe(false);
    expect(first.messages).toBe(early);
    expect(withTurnRiskLabels(before, 'assistant-2', labels).attached).toBe(true);
    expect(withTurnRiskLabels(before, null, labels).attached).toBe(false);
  });

  it('the screen uses this turn’s id, keeps a pending label and puts it on when the text flushes', () => {
    const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/agent/AgentChatScreen.tsx'), 'utf8');
    expect(screen).toContain('const turnId = activeAssistantMessageIdRef.current;');
    expect(screen).toContain('const result = withTurnRiskLabels(prev, turnId, labels);');
    expect(screen).toContain('return withTurnRiskLabels(updated, pending.turnId, pending.labels).messages;');
    // Review #5: the flush updater never clears the held labels (a replayed updater would drop them); an effect does.
    expect(screen).not.toContain('if (result.attached) pendingRiskLabelsRef.current = null;');
    expect(screen).not.toMatch(/riskLabels: \{ \.\.\.\(prev\[i\]\.riskLabels/);
    expect(screen).toMatch(/useEffect\(\(\) => \{\s*const pending = pendingRiskLabelsRef\.current;\s*if \(pending && messages\.some\(\(m\) => m\.id === pending\.turnId && m\.role === 'assistant'\)\) pendingRiskLabelsRef\.current = null;\s*\}, \[messages\]\);/);
  });

  it('replaying the merge (what a re-run updater does) keeps the labels once, on the same bubble', () => {
    const once = withTurnRiskLabels(before, 'assistant-2', labels).messages;
    const twice = withTurnRiskLabels(once, 'assistant-2', labels).messages;
    expect(twice[3].riskLabels).toEqual(once[3].riskLabels);
    expect(twice[1].riskLabels).toBeUndefined();
  });
});
