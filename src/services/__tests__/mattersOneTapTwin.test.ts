/**
 * C-16 N-1: an owner with a one-tap twin finds its open visitor questions in 需要你 (the list behind 待复核 on the
 * twin home) and answers them on the phone. The professional queue, which lists those questions again and the
 * owner's own private asks as insights, is not read for such an owner; a professional twin is unchanged.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { MobileDesktopApproval } from '../desktopSync';
import { buildMattersPending } from '../mattersPending';
import { buildNeedsYou, needsYouSummary } from '../needsYou';
import { TWIN_EVERYONE_ROUTES } from '../twinEveryonePages';
import { FOUR_ZONE_STACK_SCREENS } from '../../navigation/four-zone/fourZoneRoutes';

const NOW = Date.parse('2026-11-22T02:00:00Z');
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const approval: MobileDesktopApproval = {
  approvalId: 'appr-1',
  deviceId: 'desk-1',
  taskId: 'task-1',
  title: 'Run tests',
  description: 'npm test in ~/proj',
  riskLevel: 'L1',
  status: 'pending',
  requestedAt: '2026-11-22T01:50:00Z',
  requestDigest: 'a'.repeat(64),
  expiresAt: '2026-11-22T02:10:00Z',
};
const later = { reviewRef: 'q-2', question: 'Do you take weekend bookings?', askedAt: '2026-11-21T18:00:00Z' };
const earlier = { reviewRef: 'q-1', question: 'What do you charge?', askedAt: '2026-11-21T17:00:00Z' };

describe('buildMattersPending with a one-tap twin', () => {
  // C-21: newest first, the order 复核 lists them in (the server's), whatever order they arrive in.
  it('lists its questions newest first, after what expires', () => {
    const items = buildMattersPending({ approvals: [approval], twinQuestions: [earlier, later], now: NOW });
    expect(items.map((item) => item.key)).toEqual(['computer_approval:appr-1', 'twin_question:q-2', 'twin_question:q-1']);
    expect(buildMattersPending({ twinQuestions: [later, earlier], now: NOW }).map((item) => item.id)).toEqual(['q-2', 'q-1']);
    expect(items[2]).toMatchObject({
      kind: 'twin_question',
      id: 'q-1',
      title: 'What do you charge?',
      createdAt: '2026-11-21T17:00:00Z',
      dueAt: null,
      expired: false,
      capabilities: null,
    });
  });

  it('shows a question once even when it is listed twice', () => {
    expect(buildMattersPending({ twinQuestions: [earlier, earlier], now: NOW })).toHaveLength(1);
  });

  it('is counted with the twin reviews where 需要你 is summed up', () => {
    const matters = buildMattersPending({ twinQuestions: [earlier], now: NOW });
    const cards = buildNeedsYou({ approvals: null, requests: null, followUps: null, goals: null, matters }, NOW);
    expect(cards.map((card) => card.kind)).toEqual(['twin_question']);
    expect(needsYouSummary(cards, 'zh')).toBe('1 件事要你拍板：1 件电脑审批或分身复核。');
  });
});

describe('需要你 for an owner with a one-tap twin', () => {
  const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');

  it('reads the one-tap home the twin pages read, and the professional queue only without a one-tap twin', () => {
    expect(matters).toContain('queryKey: TWIN_EVERYONE_QUERY_KEY,');
    expect(matters).toContain("const everyoneTwin = twinEveryoneTwin(everyone.data?.kind === 'ready' ? everyone.data.home : null);");
    expect(matters).toContain('enabled: signedIn && isSafeTwinAgentId(agentAccountId) && !everyoneTwin,');
    expect(matters).toContain('const reviewState = everyoneTwin ? undefined : review.data;');
    expect(matters).toContain('twinQuestions: everyoneTwin?.pendingQuestions ?? [],');
    expect(matters).toMatch(/const reviewFailed =\n\s+!everyoneTwin &&/);
    // FIX-6 (12-01): a pull collects its reads so the spinner stops when they finish.
    expect(matters).toContain('if (isSafeTwinAgentId(agentAccountId) && !everyoneTwin) reads.push(review.refetch());');
  });

  it('opens 复核 in the 分身 stack instead of the web, with the tapped question ready to answer (W-20)', () => {
    expect(FOUR_ZONE_STACK_SCREENS.Twin).toContain(TWIN_EVERYONE_ROUTES.review);
    expect(matters).toContain(
      "navigation.navigate('Main', { screen: 'Twin', params: { screen: TWIN_EVERYONE_ROUTES.review, params: { back: TWIN_BACK_TO_NEEDS_YOU, answer: reviewRef }, initial: false } })",
    );
    const button = matters.slice(matters.indexOf("{item.kind === 'twin_question' ? ("), matters.indexOf('testID={`matters-twin-question-${item.id}`}'));
    expect(button).toContain('onPress={() => openTwinQuestion(item.id)}');
    expect(button).not.toContain('openReviewOnWeb');
    expect(button).toContain("accessibilityLabel={t({ en: 'Answer it', zh: '去补一句' })}");
  });

  it('names the card for what it is', () => {
    expect(matters).toContain("if (item.kind === 'twin_question') {\n    return lang === 'zh' ? '分身答不上来的问题' : 'A question your twin could not answer';");
  });
});
