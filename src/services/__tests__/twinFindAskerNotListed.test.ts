/**
 * C-82 #3: 帮我找人 — the friend who is asked picks someone from their own list, and that list had the one asking in it. Picking
 * them is refused by the server (they are the one looking), so the page leaves them out, by the reference the server gives
 * (`askerListRef`) and only when it gives one.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { decodeTwinFindViewV0, TWIN_FIND_SCHEMA_VERSION_V0 } from '../../../shared/types/twin-find';

const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/TwinFindDetailScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
const bridge = {
  schemaVersion: TWIN_FIND_SCHEMA_VERSION_V0,
  id: '0b6f3c1e-2d4a-4f5b-8c9d-1e2f3a4b5c6d',
  role: 'bridge',
  status: 'open',
  topic: 'home',
  question: 'piano tuner near Jingan',
  askerName: '验收甲',
  createdAt: '2026-11-30T04:00:00.000Z',
  endsAt: '2026-12-03T04:00:00.000Z',
  myState: 'asked',
  picked: null,
  picksLeft: 3,
  canPick: true,
  canDecline: true,
  canWithdraw: false,
  canRelink: false,
  suggestions: [],
  connectedAt: null,
};

describe('the one asking is not offered as someone to pick (C-82 #3)', () => {
  it('the phone reads the reference, and an older server sends none', () => {
    const view = decodeTwinFindViewV0({ ...bridge, askerListRef: 'rel:aaaa' });
    expect(view).toMatchObject({ role: 'bridge', askerListRef: 'rel:aaaa' });
    expect(decodeTwinFindViewV0(bridge)).not.toHaveProperty('askerListRef');
  });
  it('the picker leaves that entry out, and still leaves out the ones the twin already suggested', () => {
    expect(screen).toContain('friend.friendRef !== view.askerListRef && !suggested.some((item) => item.ref === friend.friendRef)');
  });
});
