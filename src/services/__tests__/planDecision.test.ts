/**
 * T-30 on the phone (release-1203 gaps #4): 「批准」「拒绝」 under a plan in 伙伴, through the owner-checked
 * /agent-intelligence/plan routes; buttons only while the server says the plan waits; off, nothing changes.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import { PLAN_DECISION_COPY, PLAN_DECISION_PATH, decidePlan, planConfirmBody, planDecisionEnabled, readPlanDecision, readPlanDecisionBody } from '../planDecision';
import { latestPlanMessageIdOf } from '../../screens/agent/chatMessage.utils';

const root = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const PLAN_TEXT = JSON.stringify({
  goal: '整理下载文件夹',
  reasoning: '先看再分。',
  steps: [{ id: 'step_1', description: '列出文件', toolName: 'desktop_list_directory', toolParams: { path: '~/Downloads' } }],
});

describe('the switch', () => {
  it('is on only for "1"; off, the chat renders no card', () => {
    expect(planDecisionEnabled('1')).toBe(true);
    for (const value of [undefined, '', '0', 'true']) expect(planDecisionEnabled(value)).toBe(false);
    const screen = read('src/screens/agent/AgentChatScreen.tsx');
    // O-33: the card is drawn in chat/MessageCards.tsx; the screen hands it the latest plan's id.
    expect(screen).toContain('latestPlanMessageId={latestPlanMessageId}');
    expect(read('src/screens/agent/chat/MessageCards.tsx')).toMatch(/\{MOBILE_PLAN_DECISION_ENABLED && item\.id === latestPlanMessageId \? \(\s*<PlanDecisionCard/);
    expect(screen).toMatch(/if \(!MOBILE_PLAN_DECISION_ENABLED\) return null;\s*return latestPlanMessageIdOf\(messages\);/);
    expect(read('.github/workflows/build-apk.yml')).toContain("EXPO_PUBLIC_MOBILE_PLAN_DECISION: ${{ startsWith(github.ref_name, 'build/mobile-four-zone-staging-') && '1' || '' }}");
  });
});

describe('which answer gets it', () => {
  it('only the newest finished assistant answer, and only when it is a plan', () => {
    expect(latestPlanMessageIdOf([{ id: 'a1', role: 'assistant', content: PLAN_TEXT }])).toBe('a1');
    expect(latestPlanMessageIdOf([{ id: 'a1', role: 'assistant', content: PLAN_TEXT }, { id: 'u', role: 'user', content: 'x' }, { id: 'a2', role: 'assistant', content: 'ok' }])).toBeNull();
    expect(latestPlanMessageIdOf([{ id: 'a1', role: 'assistant', content: PLAN_TEXT, streaming: true }])).toBeNull();
    expect(latestPlanMessageIdOf([{ id: 'a1', role: 'assistant', content: 'just words' }])).toBeNull();
  });
});

describe('reading the plan', () => {
  it('shows the buttons only for awaiting_approval', () => {
    expect(readPlanDecisionBody({ plan: { id: 'p1', status: 'awaiting_approval', goal: 'g' } })).toEqual({ status: 'awaiting', planId: 'p1', goal: 'g' });
    for (const status of ['approved', 'executing', 'rejected', 'completed', 'draft']) {
      expect(readPlanDecisionBody({ plan: { id: 'p1', status } })).toEqual({ status: 'none' });
    }
    expect(readPlanDecisionBody({ plan: null })).toEqual({ status: 'none' });
    expect(readPlanDecisionBody(null)).toEqual({ status: 'none' });
  });

  it('negative: someone else’s session (404) is closed, never a card', async () => {
    const notMine = jest.fn(async () => { throw Object.assign(new Error('404'), { status: 404 }); });
    expect(await readPlanDecision('session-x', notMine as never)).toEqual({ status: 'closed' });
    const down = jest.fn(async () => { throw Object.assign(new Error('502'), { status: 502 }); });
    await expect(readPlanDecision('session-x', down as never)).rejects.toThrow('502');
    expect(PLAN_DECISION_PATH('a/b')).toBe('/agent-intelligence/plan/a%2Fb');
  });
});

describe('deciding', () => {
  it('approve and reject call the owner-checked routes; the result is read back', async () => {
    const fetcher = jest.fn(async (p: string, _options?: unknown) => ({ plan: { id: 'p1', status: p.endsWith('/approve') ? 'executing' : 'rejected' } }));
    expect(await decidePlan('s1', 'approve', fetcher as never)).toBe('approved');
    expect(await decidePlan('s1', 'reject', fetcher as never)).toBe('rejected');
    expect(fetcher.mock.calls.map((call) => [call[0], (call[1] as { method: string }).method])).toEqual([
      ['/agent-intelligence/plan/s1/approve', 'POST'],
      ['/agent-intelligence/plan/s1/reject', 'POST'],
    ]);
  });

  it('review #6: no English feedback goes to the server; the approve confirm shows the waiting plan’s goal in one line', async () => {
    const fetcher = jest.fn(async (_p: string, _options?: unknown) => ({ plan: { id: 'p1', status: 'rejected' } }));
    await decidePlan('s1', 'reject', fetcher as never);
    expect(JSON.parse((fetcher.mock.calls[0][1] as { body: string }).body)).toEqual({});
    const zh = (words: { zh: string; en: string }) => words.zh;
    expect(planConfirmBody(zh, '整理\n下载文件夹')).toBe('Agent 会开始按计划做。\n计划要做的：整理 下载文件夹');
    expect(planConfirmBody(zh, '')).toBe('Agent 会开始按计划做。');
    expect(planConfirmBody(zh, 'x'.repeat(300)).length).toBeLessThan(160);
    const card = read('src/components/PlanDecisionCard.tsx');
    expect(card).toContain('Alert.alert(t(PLAN_DECISION_COPY.confirmTitle), planConfirmBody(t, goal), [');
    // Spinning buttons have a Chinese screen-reader name (C-121 #7).
    expect(card.match(/PLAN_DECISION_COPY\.working/g)).toHaveLength(2);
  });

  it('negative: a plan already handled is "gone" and the chat does not send approve', async () => {
    const none = jest.fn(async () => ({ error: 'No plan awaiting approval' }));
    expect(await decidePlan('s1', 'approve', none as never)).toBe('gone');
    const card = read('src/components/PlanDecisionCard.tsx');
    expect(card).toContain("if (outcome === 'approved') onApproved();");
    expect(card.match(/onApproved\(\)/g)).toHaveLength(1);
    expect(card).toContain("queryKey: ['plan-decision', userId, sessionId]");
  });

  it('words are Chinese in Chinese and say the computer still asks', () => {
    expect(PLAN_DECISION_COPY.body.zh).toContain('在电脑上再确认一次');
    for (const value of Object.values(PLAN_DECISION_COPY)) {
      expect(value.zh).toMatch(/[\u3400-\u9fff]/);
      expect(value.en).not.toMatch(/[\u3400-\u9fff]/);
    }
  });
});
