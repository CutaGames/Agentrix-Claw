/**
 * C-41 M-42 ①③: 「带个人 → 从我的名单里选」 listed the organizer and the people already in the plan (picking them only
 * came back as a link and cost a try), and after taking a link back 「转发链接」 still pointed at it.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { decodeTwinHuddleFillViewV0, TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0, type TwinHuddleFillViewV0 } from '../../../shared/types/twin-huddle-fill';
import {
  twinHuddleFillFreshAfterWithdraw,
  twinHuddleFillFreshLink,
  twinHuddleFillFreshShown,
  twinHuddleFillGoneWords,
  twinHuddleFillPickable,
} from '../twinHuddleFill';

const card = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/TwinHuddleFillCard.tsx'), 'utf8').replace(/\r\n/g, '\n');

const bridge = (extra: Partial<TwinHuddleFillViewV0> = {}): TwinHuddleFillViewV0 => ({
  schemaVersion: TWIN_HUDDLE_FILL_SCHEMA_VERSION_V0,
  huddleId: 'h1',
  role: 'bridge',
  fill: { wanted: 1, accepted: 0, endsAt: '2026-11-24T04:00:00.000Z', state: 'open' },
  canStart: false,
  canEnd: false,
  people: [],
  mine: [],
  canBring: true,
  triesLeft: 3,
  ...extra,
});
const friends = [
  { friendRef: 'rel:organizer', label: 'b@example.com' },
  { friendRef: 'rel:chen', label: 'chen@example.com' },
  { friendRef: 'rel:on-plan', label: 'c@example.com' },
];

describe('bringing someone (M-42)', () => {
  it('① leaves out the friends the server says are in the plan already, and offers everyone when it says nothing', () => {
    const view = decodeTwinHuddleFillViewV0({ ...bridge(), onPlan: ['rel:organizer', 'rel:on-plan'] });
    expect(view).not.toBeNull();
    expect(twinHuddleFillPickable(friends, view!)?.map((friend) => friend.friendRef)).toEqual(['rel:chen']);
    expect(twinHuddleFillPickable(friends, bridge())).toEqual(friends);
    expect(twinHuddleFillPickable(undefined, bridge())).toBeUndefined();
    expect(card).toMatch(/const pickable = twinHuddleFillPickable\(friends\.data, view\);/);
    expect(card).toMatch(/\{pickable\?\.map\(\(friend\) => \(/);
    expect(card).toContain('你名单里的人都已经在这次商量里了。');
  });

  it('③ taking back the link just made takes 「转发链接」 away; taking back someone else leaves it', () => {
    const mine = [
      { id: 'p-app', route: 'app' as const, friendRef: 'rel:chen', state: 'accepted' as const, canWithdraw: true },
      { id: 'p-link', route: 'link' as const, friendRef: null, state: 'waiting' as const, canWithdraw: true },
    ];
    const fresh = twinHuddleFillFreshLink({ view: bridge({ mine, canBring: false }), route: 'link', url: 'https://agentrix.top/huddle/bring#code' });
    expect(fresh).toEqual({ url: 'https://agentrix.top/huddle/bring#code', itemId: 'p-link' });
    expect(twinHuddleFillFreshAfterWithdraw(fresh, 'p-app')).toBe(fresh);
    expect(twinHuddleFillFreshAfterWithdraw(fresh, 'p-link')).toBeNull();
    expect(twinHuddleFillFreshAfterWithdraw({ url: 'x', itemId: null }, 'p-app')).toBeNull();
    expect(twinHuddleFillFreshLink({ view: bridge(), route: 'app' })).toBeNull();
    expect(card).toMatch(/onSuccess: \(\) => setFresh\(\(current\) => twinHuddleFillFreshAfterWithdraw\(current, item\.id\)\)/);
    expect(card).toMatch(/setFresh\(twinHuddleFillFreshLink\(outcome\)\);/);
  });
});

describe('the organizer keeps a grey line for whoever said yes and is gone (M-46 ②)', () => {
  it('says who brought them and why they are not in, never their own name', () => {
    expect(twinHuddleFillGoneWords({ reason: 'not_coming' }, '老王').zh).toBe('老王带来的那位 · 不来了');
    expect(twinHuddleFillGoneWords({ reason: 'passed' }, '老王').zh).toBe('老王带来的那位 · 这次没要');
    const view = decodeTwinHuddleFillViewV0({ ...bridge({ role: 'initiator', canBring: false, triesLeft: 0 }), gone: [{ id: 'g1', bridgeRef: 'rel:wang', reason: 'not_coming' }] });
    expect(view?.gone).toEqual([{ id: 'g1', bridgeRef: 'rel:wang', reason: 'not_coming' }]);
    expect(card).toMatch(/\{\(view\.gone \?\? \[\]\)\.map\(\(person\) => \(\s*<View key=\{person\.id\} style=\{styles\.row\} testID=\{`twin-huddle-fill-gone-\$\{person\.id\}`\}>/);
    expect(card).toContain('现在没有等你点头的人。');
  });
});
describe('the link to forward goes when the call ends or the one it was made for answers (C-74 #3, C-77 #2 ③)', () => {
  const link = (state: 'waiting' | 'agreed' | 'not_this_time' | 'withdrawn') => [{ id: 'p-link', route: 'link' as const, friendRef: null, state, canWithdraw: false }];
  const fresh = { url: 'https://agentrix.top/huddle/bring#code', itemId: 'p-link' };
  it('shows it only while the call is open and that one has not answered', () => {
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: link('waiting') }))).toBe(true);
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: link('agreed') }))).toBe(false);
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: link('withdrawn') }))).toBe(false);
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: link('not_this_time'), fill: { wanted: 1, accepted: 0, endsAt: '2026-11-24T04:00:00.000Z', state: 'ended' } }))).toBe(false);
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: link('waiting'), fill: { wanted: 1, accepted: 0, endsAt: '2026-11-24T04:00:00.000Z', state: 'ended' } }))).toBe(false);
    expect(twinHuddleFillFreshShown(fresh, bridge({ mine: [] }))).toBe(false);
    expect(twinHuddleFillFreshShown(null, bridge({ mine: link('waiting') }))).toBe(false);
  });
  it('without a known row, any link still waiting keeps it; the card asks this before showing 「转发链接」', () => {
    expect(twinHuddleFillFreshShown({ url: 'x', itemId: null }, bridge({ mine: link('waiting') }))).toBe(true);
    expect(twinHuddleFillFreshShown({ url: 'x', itemId: null }, bridge({ mine: link('agreed') }))).toBe(false);
    expect(card).toContain('{fresh && twinHuddleFillFreshShown(fresh, view) ? (');
  });
});
