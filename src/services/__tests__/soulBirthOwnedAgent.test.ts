/**
 * W-19 (D-37) and C-86 #11, iOS:
 * - B, an old account whose Agent was made earlier, signed in on a new iPhone and was shown 诞生你的 AI first.
 * - G finished the first run on this phone; after G → B → G, G was shown 诞生你的 AI again.
 */
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import { useSoulBirthStore, rememberFinishedUser, currentStep, SOUL_BIRTH_FINISHED_USERS_MAX } from '../../stores/soulBirthStore';
import { ownsAgentFromList } from '../../components/onboarding/ownedAgent';

const EMPTY = { birth: false, first_words: false, connect_desktop: false, settle_aeon: false };
const fresh = () =>
  useSoulBirthStore.setState({ completed: { ...EMPTY }, terminated: false, replaying: false, suspended: false, boundUserId: null, finishedUserIds: [] });

describe('an account that already has an Agent', () => {
  beforeEach(fresh);

  it('is read from the Agent list, with or without the { success, data } wrapper', () => {
    expect(ownsAgentFromList({ success: true, data: [{ id: 'a' }], pagination: { total: 1 } })).toBe(true);
    expect(ownsAgentFromList({ success: true, data: { success: true, data: [], pagination: { total: 2 } } })).toBe(true);
    expect(ownsAgentFromList({ success: true, data: [], pagination: { total: 0 } })).toBe(false);
    expect(ownsAgentFromList(null)).toBe(false);
    expect(ownsAgentFromList('x')).toBe(false);
  });

  it('skips 诞生你的 AI and 第一句话 and starts at 连接你的电脑', () => {
    const store = useSoulBirthStore.getState();
    store.bindUser('B');
    store.recompute({ hasInstance: false, desktopPairedBefore: false, hasClaimedPlot: false, hasAgent: true });
    expect(currentStep(useSoulBirthStore.getState().completed)).toBe('connect_desktop');
  });

  it('one without an Agent still starts with 诞生你的 AI', () => {
    const store = useSoulBirthStore.getState();
    store.bindUser('G');
    store.recompute({ hasInstance: false, desktopPairedBefore: false, hasClaimedPlot: false, hasAgent: false });
    expect(currentStep(useSoulBirthStore.getState().completed)).toBe('birth');
  });
});

describe('switching accounts on one phone', () => {
  beforeEach(fresh);

  it('G → B → G: G, who finished, does not see it again; B, who never did, does', () => {
    const store = useSoulBirthStore.getState();
    store.bindUser('G');
    for (const step of ['birth', 'first_words', 'connect_desktop', 'settle_aeon'] as const) useSoulBirthStore.getState().complete(step);
    expect(useSoulBirthStore.getState().terminated).toBe(true);
    useSoulBirthStore.getState().bindUser('B');
    expect(useSoulBirthStore.getState().terminated).toBe(false);
    useSoulBirthStore.getState().bindUser('G');
    expect(useSoulBirthStore.getState().terminated).toBe(true);
  });

  it('跳过 counts as finished for that account too', () => {
    useSoulBirthStore.getState().bindUser('G');
    useSoulBirthStore.getState().skip();
    useSoulBirthStore.getState().bindUser('B');
    useSoulBirthStore.getState().markTerminated();
    useSoulBirthStore.getState().bindUser('G');
    expect(useSoulBirthStore.getState().terminated).toBe(true);
    useSoulBirthStore.getState().bindUser('B');
    expect(useSoulBirthStore.getState().terminated).toBe(true);
    expect(useSoulBirthStore.getState().finishedUserIds).toEqual(['G', 'B']);
  });

  it('remembers a bounded number of accounts, newest last', () => {
    let list: string[] = [];
    for (let i = 0; i < SOUL_BIRTH_FINISHED_USERS_MAX + 5; i += 1) list = rememberFinishedUser(list, `u${i}`);
    expect(list).toHaveLength(SOUL_BIRTH_FINISHED_USERS_MAX);
    expect(rememberFinishedUser(['a', 'b'], 'a')).toEqual(['b', 'a']);
    expect(rememberFinishedUser(['a'], null)).toEqual(['a']);
  });
});

describe('the host', () => {
  const host = fs.readFileSync(path.join(__dirname, '../../components/onboarding/SoulBirthHost.tsx'), 'utf8');
  it('reads the facts once per account, with the Agent list, and holds 诞生你的 AI until they are in', () => {
    expect(host).toContain('if (!active || replaying || !userId || recomputedFor.current === userId) return;');
    expect(host).toContain('Promise.all([fetchExternalFacts(), fetchOwnsAgent()])');
    expect(host).toContain('recompute({ ...facts, hasAgent });');
    expect(host).toContain("if (step === 'birth' && !replaying && factsFor !== userId) return null;");
    expect(host).not.toContain('didRecompute');
  });
});
