/**
 * C-98 #2 (A, staging): two of the four 「线索两天没回」 cards on 需要你 had only the label and 「复制跟进草稿」, the line in the
 * middle empty: those leads were left without a message, so the card has no title. The card stays (the lead still waits
 * for an answer), says so in the web's words, and opens the leads like the web's 「去线索」.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { LEAD_NO_REPLY_NO_TEXT, buildNeedsYou, leadNoReplyLine, needsYouSummary } from '../needsYou';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const AGENT = '1129f3c4-8da8-43cf-b795-26062cd68d0d';
const lead = (id: string, title?: string) => ({
  cardId: `lead_no_reply:${id}`,
  kind: 'lead_no_reply' as const,
  refId: id,
  agentAccountId: AGENT,
  dueAt: '2026-11-29T03:00:00.000Z',
  ...(title === undefined ? {} : { title }),
  draft: { zh: '你好，看到你的留言了。', en: 'Hi, I saw your message.' },
});

describe('a lead without a message still reads as a card', () => {
  it('the line is the lead\'s message, or the web\'s sentence when it has none', () => {
    expect(leadNoReplyLine('想问开专用发票的事', 'zh')).toBe('想问开专用发票的事');
    for (const empty of ['', '   ', undefined, null]) {
      expect(leadNoReplyLine(empty, 'zh')).toBe('有一条线索两天没回');
      expect(leadNoReplyLine(empty, 'en')).toBe('A lead has waited two days');
    }
  });

  it('uses the same words as the web follow-up list', () => {
    const web = read('frontend/components/settings/OwnerGoalsSection.tsx');
    expect(web).toContain(`t({ zh: '${LEAD_NO_REPLY_NO_TEXT.zh}', en: '${LEAD_NO_REPLY_NO_TEXT.en}' })`);
  });

  it('a lead with no message keeps its card, its draft, and counts as a follow-up', () => {
    const cards = buildNeedsYou(
      { approvals: null, requests: null, followUps: { cards: [lead('l1', '想约周六上门看看，方便吗？'), lead('l2')] } as never, goals: null, matters: null },
      Date.parse('2026-12-01T04:00:00.000Z'),
    );
    expect(cards.map((c) => [c.key, c.title, Boolean(c.draft)])).toEqual([
      ['lead_no_reply:l1', '想约周六上门看看，方便吗？', true],
      ['lead_no_reply:l2', '', true],
    ]);
    expect(cards.map((c) => leadNoReplyLine(c.title, 'zh'))).toEqual(['想约周六上门看看，方便吗？', '有一条线索两天没回']);
    expect(needsYouSummary(cards, 'zh')).toBe('2 件事要你拍板：2 件跟进。');
  });

  it('the card draws that line and a 「去线索」 that opens the leads, back to 需要你', () => {
    const section = read('src/components/NeedsYouSection.tsx');
    expect(section).toContain("{card.kind === 'lead_no_reply' ? leadNoReplyLine(card.title, lang) : followUpLine(card, lang)}");
    expect(section).toContain("params: { screen: 'TwinLeads', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false }");
    expect(section).toContain('testID={`needs-you-leads-${card.id}`}');
    expect(section).toContain("{lang === 'zh' ? '去线索' : 'Open leads'}");
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toContain('TwinLeads: { back?: TwinBackTo } | undefined;');
  });
});
