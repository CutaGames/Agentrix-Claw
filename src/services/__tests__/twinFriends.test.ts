/**
 * FR-2 (dev-queue 3, C-77 #3): 「发邀请链接加朋友」 on the phone: every picker has the way in; the screen makes a link,
 * forwards it with one sentence and can withdraw it; the client reads only what the server should answer.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
jest.mock('../api', () => ({ apiFetch: async () => [] }));
import { parseServerNotifications } from '../serverNotifications';
import { TWIN_FRIEND_MY_NAME_MAX, TwinFriendsError, cleanTwinFriendMyName, createMobileTwinFriendsClient, twinFriendsMobileEnabled } from '../twinFriends';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const CODE = 'AbCdEfGhIjKlMnOpQrSt_-';
const ID = '0b6f3c1e-2d4a-4f5b-8c9d-1e2f3a4b5c6d';

function client(status: number, body: unknown, token: string | null = 'tok') {
  const request = jest.fn(async (_req: { method: string; path: string; headers: Record<string, string>; body?: unknown }) => ({ status, headers: {}, body }));
  const api = createMobileTwinFriendsClient({ transport: { request } as never, baseUrl: 'https://api.example/api/', webOrigin: 'https://web.example', token: () => token });
  return { api, request };
}

describe('the invite-link client', () => {
  it('makes a link on the web origin with the code after #, signed in', async () => {
    const { api, request } = client(200, { success: true, data: { inviteId: ID, code: CODE, expiresAt: '2026-12-08T01:00:00.000Z' } });
    expect(await api.createInvite()).toEqual({ inviteId: ID, url: `https://web.example/friend#${CODE}`, expiresAt: '2026-12-08T01:00:00.000Z' });
    expect(request.mock.calls[0][0]).toMatchObject({ method: 'POST', path: 'https://api.example/api/twin-friends/invites', headers: { Authorization: 'Bearer tok' } });
  });

  it('says why it could not: signed out, not open, too many, an answer it cannot read', async () => {
    await expect(client(200, {}, null).api.createInvite()).rejects.toEqual(new TwinFriendsError('no_session'));
    await expect(client(404, {}).api.createInvite()).rejects.toEqual(new TwinFriendsError('not_open'));
    await expect(client(409, {}).api.createInvite()).rejects.toEqual(new TwinFriendsError('too_many'));
    await expect(client(200, { data: { inviteId: ID, code: 'x', expiresAt: 'later' } }).api.createInvite()).rejects.toEqual(new TwinFriendsError('unreadable'));
  });

  it('prod QA 12-06 issue 1: reads the own nickname (wrapped or not) and saves a cleaned one with PUT /users/profile', async () => {
    const wrapped = client(200, { success: true, data: { id: 'u1', nickname: '  小周 ' } });
    expect(await wrapped.api.myName()).toBe('小周');
    expect(wrapped.request.mock.calls[0][0]).toMatchObject({ method: 'GET', path: 'https://api.example/api/users/profile' });
    expect(wrapped.request.mock.calls[0][0]).not.toHaveProperty('body');
    expect(await client(200, { id: 'u1', nickname: null }).api.myName()).toBe('');
    expect(await client(200, { nickname: 'Alex' }).api.myName()).toBe('Alex');
    const save = client(200, {});
    await save.api.setMyName(`  ${'名'.repeat(50)}  `);
    expect(save.request.mock.calls[0][0]).toMatchObject({ method: 'PUT', path: 'https://api.example/api/users/profile', body: { nickname: '名'.repeat(TWIN_FRIEND_MY_NAME_MAX) } });
    expect(cleanTwinFriendMyName(' 小\n 周 ')).toBe('小 周');
    const blank = client(200, {});
    await expect(blank.api.setMyName('   ')).rejects.toEqual(new TwinFriendsError('unavailable'));
    expect(blank.request).not.toHaveBeenCalled();
    await expect(client(200, {}, null).api.myName()).rejects.toEqual(new TwinFriendsError('no_session'));
  });

  it('withdraws by id; a used or withdrawn one reads as not found, and a malformed id is never sent', async () => {
    const ok = client(200, { data: { cancelled: true } });
    await ok.api.cancelInvite(ID);
    expect(ok.request.mock.calls[0][0].path).toBe(`https://api.example/api/twin-friends/invites/${ID}/cancel`);
    await expect(client(404, {}).api.cancelInvite(ID)).rejects.toEqual(new TwinFriendsError('not_found'));
    const bad = client(200, {});
    await expect(bad.api.cancelInvite('../x')).rejects.toEqual(new TwinFriendsError('not_found'));
    expect(bad.request).not.toHaveBeenCalled();
  });
});

describe('「接受了你的邀请」 on 通知 (FR-6)', () => {
  it('says what it is about over its one sentence, in the app language, and opens no page', () => {
    const [row] = parseServerNotifications([
      {
        id: 'n-1',
        type: 'system',
        title: '小丁接受了你的邀请，你们现在是朋友了，可以互相约时间、问问题、帮忙找人。',
        message: '小丁 accepted your invite. You are friends now and can make plans, ask and find people together.',
        read: false,
        data: { kind: 'twin_friend', inviteId: ID, node: 'accepted', dedupeKey: `twin-friend:${ID}:accepted` },
        createdAt: '2026-12-01T02:00:00.000Z',
      },
    ]);
    expect(row).toMatchObject({
      topic: { zh: '加朋友', en: 'Add a friend' },
      sentence: { zh: '小丁接受了你的邀请，你们现在是朋友了，可以互相约时间、问问题、帮忙找人。', en: '小丁 accepted your invite. You are friends now and can make plans, ask and find people together.' },
      plan: { kind: 'twin_friend', node: 'accepted' },
    });
    expect(row.opens).toBeUndefined();
  });
});

describe('the way in and the screen', () => {
  it.each([
    ['TwinHuddleStartScreen', 'twin-huddle-invite-friend'],
    ['TwinHuddleSeriesStartScreen', 'twin-huddle-series-invite-friend'],
    ['TwinAskStartScreen', 'twin-ask-invite-friend'],
    ['TwinFindStartScreen', 'twin-find-invite-friend'],
  ])('%s has 「发邀请链接加朋友」 once its friend list has been read', (name, testID) => {
    expect(read(`src/screens/four-zone/${name}.tsx`)).toContain(`{friends.data ? <TwinInviteFriendButton testID="${testID}" /> : null}`);
  });

  it('the button opens the invite screen, only with the friends switch (T-13’s), and the screen is registered under it', () => {
    const button = read('src/screens/four-zone/TwinInviteFriendButton.tsx');
    expect(button).toContain("export const TWIN_INVITE_FRIEND_WORDS = { en: 'Invite a friend by link', zh: '发邀请链接加朋友' } as const;");
    expect(button).toContain("onPress={() => navigation.navigate('TwinFriendInvite')}");
    expect(button).toContain('if (!TWIN_FRIENDS_ENABLED) return null;');
    const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(nav).toContain('  TwinFriendInvite: undefined;');
    expect(nav).toMatch(/\{TWIN_FRIENDS_ENABLED \? \(\n\s+<TwinStack\.Screen name="TwinFriendInvite" component=\{TwinFriendInviteScreen\}/);
  });

  it('C-121 F1 item 6: adding a friend has its own row on 分身 → 和朋友 and its own switch constant, the existing T-13 switch', () => {
    expect(twinFriendsMobileEnabled('1')).toBe(true);
    expect(twinFriendsMobileEnabled(undefined)).toBe(false);
    expect(twinFriendsMobileEnabled('true')).toBe(false);
    expect(read('src/services/twinFriends.ts')).toContain('twinFriendsMobileEnabled(process.env.EXPO_PUBLIC_TWIN_HUDDLE)');
    const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
    expect(home).toContain('social.huddle || social.ask || social.find || TWIN_FRIENDS_ENABLED ? (');
    expect(home).toContain("onPress={() => navigation.navigate('TwinFriendInvite')}");
    expect(home).toContain('testID="twin-open-friend-invite"');
    // The registration no longer sits under the 约个时间 constant.
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).not.toMatch(/\{TWIN_HUDDLE_ENABLED \? \(\n\s+<TwinStack\.Screen name="TwinFriendInvite"/);
  });

  it('the screen says what it is for and the link rule, forwards with the shared sentence, and can withdraw', () => {
    const screen = read('src/screens/four-zone/TwinFriendInviteScreen.tsx');
    expect(screen).toContain('{t(TWIN_FRIEND_WHAT_COPY_V1)}');
    expect(screen).toContain('{t(TWIN_FRIEND_LINK_RULE_COPY_V1)}');
    expect(screen).toContain('Share.share({ message: t(twinFriendShareWordsV1(url)) })');
    expect(screen).toContain('onPress={() => withdraw.mutate(link.inviteId)}');
    expect(screen).toContain('t(TWIN_FRIENDS_FAILURE_COPY[failureOf(make.error)])');
  });

  it('prod QA 12-06 issue 1: someone without a nickname names themselves before the first link, and the name is saved first', () => {
    const screen = read('src/screens/four-zone/TwinFriendInviteScreen.tsx');
    expect(screen).toContain("const needsName = myName.isSuccess && myName.data === '';");
    expect(screen).toContain('const canMake = !busy && (!needsName || cleanName.length > 0);');
    expect(screen).toMatch(/if \(needsName\) \{\s*await mobileTwinFriendsClient\(\)\.setMyName\(cleanName\);[\s\S]*?return mobileTwinFriendsClient\(\)\.createInvite\(\);/);
    expect(screen).toContain("zh: '朋友那边怎么称呼你？'");
    expect(screen).toContain('maxLength={TWIN_FRIEND_MY_NAME_MAX}');
    expect(screen).toContain('disabled={!canMake}');
  });
});
