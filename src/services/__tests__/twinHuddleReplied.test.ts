/**
 * dev-queue 4 (owner 11-26, D-106 #3 #6): the organizer's 「约了谁」 says whether each person replied, never what they said.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { decodeTwinHuddleViewV0 } from '../../../shared/types/twin-huddle';
import { TWIN_HUDDLE_ROUTE_WORDS, twinHuddlePersonLineWords, twinHuddleRepliedWords } from '../twinHuddleView';

const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/TwinHuddleDetailScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('「约了谁」 says replied or not yet (dev-queue 4)', () => {
  it('has two words and nothing about the answer', () => {
    expect(twinHuddleRepliedWords({ replied: true })).toEqual({ en: 'Replied', zh: '回了' });
    expect(twinHuddleRepliedWords({ replied: false })).toEqual({ en: 'Not replied yet', zh: '还没回' });
    expect(twinHuddleRepliedWords({})).toBeNull();
    const all = JSON.stringify([twinHuddleRepliedWords({ replied: true }), twinHuddleRepliedWords({ replied: false })]);
    for (const answer of ['行', '不行', '来', 'Works', "Doesn't", 'coming']) expect(all).not.toContain(answer);
  });

  it('follows the route words on each line; an older server without it keeps the route words alone', () => {
    expect(twinHuddlePersonLineWords({ route: 'twin', replied: false }).zh).toBe(`${TWIN_HUDDLE_ROUTE_WORDS.twin.zh} · 还没回`);
    expect(twinHuddlePersonLineWords({ route: 'owner', replied: true }).zh).toBe('本人在 App 里选 · 回了');
    expect(twinHuddlePersonLineWords({ route: 'link', replied: true }).en).toBe('Picks by link · Replied');
    expect(twinHuddlePersonLineWords({ route: 'link' })).toEqual(TWIN_HUDDLE_ROUTE_WORDS.link);
  });

  it('the page reads the server field through the decoder and shows the line under each name', () => {
    const view = decodeTwinHuddleViewV0({
      schemaVersion: 'agentrix.twin-huddle.v0',
      id: '0b6f3c1e-2d4a-4f5b-8c9d-1e2f3a4b5c6d',
      role: 'initiator',
      status: 'collecting',
      stageEndsAt: '2026-12-02T11:00:00.000Z',
      createdAt: '2026-12-01T11:00:00.000Z',
      details: { kind: 'meal', candidates: [{ startAt: '2026-12-03T11:00:00.000Z', endAt: '2026-12-03T12:00:00.000Z' }], budget: 'mid' },
      people: [
        { ref: 'rel:a', label: '验收乙', route: 'twin', replied: true },
        { ref: 'guest:1', label: '小王', route: 'link', replied: false },
      ],
      proposals: [],
      chosen: null,
      confirmed: [],
    });
    expect(view && view.role === 'initiator' ? view.people.map((person) => twinHuddlePersonLineWords(person).zh) : null).toEqual([
      `${TWIN_HUDDLE_ROUTE_WORDS.twin.zh} · 回了`,
      '用链接选 · 还没回',
    ]);
    expect(screen).toContain('{t(twinHuddlePersonLineWords(person))}');
    expect(screen).not.toContain('t(TWIN_HUDDLE_ROUTE_WORDS[person.route])');
  });
});
