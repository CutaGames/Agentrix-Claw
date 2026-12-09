/**
 * O-06 (12-06 inventory, E335; phone 1.5.3): the 伙伴 chat sends every message to the model.
 *
 * Before 1.5.3, AgentChatScreen answered 「推荐几个好用的工具」, 「帮我找个助理」 and /找 /搜 itself: it searched the
 * aggregated market and drew 「全网机会」 cards (prediction markets with a bet button) without asking the model. The
 * search, the cards and the component are gone; aggregatedMarket.api stays for the old 宠物收益 screen, which M0
 * builds do not register (mobileM0.ts, PetEarnings).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('O-06: no market search inside the chat', () => {
  // O-33: the chat screen is AgentChatScreen.tsx plus the files in src/screens/agent/chat/.
  const chatDir = 'src/screens/agent/chat';
  // Only source files: an image or snapshot put in chat/ later must not be read as text.
  const chatFiles = fs.readdirSync(path.join(ROOT, chatDir)).filter((f) => /\.tsx?$/.test(f));
  const chat = [read('src/screens/agent/AgentChatScreen.tsx'), ...chatFiles.map((f) => read(`${chatDir}/${f}`))].join('\n');

  it('reads every source file in chat/', () => {
    expect(chatFiles.length).toBeGreaterThanOrEqual(10);
  });

  it('the chat neither recognises market wording nor searches the market', () => {
    for (const gone of ['detectMarketIntent', 'searchAggregatedOpportunities', 'aggregatedMarket.api', 'OpportunityCards', 'aggCards', '全网机会']) {
      expect([gone, chat.includes(gone)]).toEqual([gone, false]);
    }
  });

  it('the opportunity card component (with its bet button) is gone, and nothing imports it', () => {
    expect(fs.existsSync(path.join(ROOT, 'src', 'components', 'agent', 'OpportunityCards.tsx'))).toBe(false);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(p);
        } else if (/\.(ts|tsx)$/.test(entry.name)) files.push(p);
      }
    };
    walk(path.join(ROOT, 'src'));
    const importers = files.filter((f) => /from '[^']*\/OpportunityCards'/.test(fs.readFileSync(f, 'utf8')));
    expect(importers).toEqual([]);
  });

  it('the only screen left that searches the market is one M0 builds do not register', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { mobileM0Registers } = require('../mobileM0') as typeof import('../mobileM0');
    expect(read('src/screens/me/PetEarningsScreen.tsx')).toContain('searchAggregatedOpportunities');
    expect(mobileM0Registers('PetEarnings', true)).toBe(false);
  });
});
