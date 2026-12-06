/**
 * 邀请链接加朋友（lane-friends FR-2，`shared/types/twin-friends.ts`）：手机只生成链接、收回链接；对方在网页 `/friend` 上
 * 登录并同意。和「约个时间」同一个开关（`EXPO_PUBLIC_TWIN_HUDDLE`）。
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import {
  TWIN_FRIEND_INVITES_PATH_V1,
  TWIN_FRIEND_INVITE_ID_PATTERN_V1,
  decodeTwinFriendInviteCreatedV1,
  twinFriendInviteCancelPathV1,
  twinFriendInviteLinkV1,
  type TwinFriendWordsV1,
} from '../../shared/types/twin-friends';

/**
 * C-121 F1 item 6 (inventory 3.2 item 9): adding a friend is its own entry now, not a screen of 约个时间. It reads T-13's
 * existing switch on its own (no new switch): the phone's EXPO_PUBLIC_TWIN_HUDDLE, as the backend (`twinFriendsEnabled`,
 * TWIN_HUDDLE_V0_ENABLED) and the web `/friend` page (NEXT_PUBLIC_TWIN_HUDDLE_ENABLED) do.
 */
export function twinFriendsMobileEnabled(value: unknown): boolean {
  return value === '1';
}
// Read as a literal member expression so the Expo build inlines it.
export const TWIN_FRIENDS_ENABLED = twinFriendsMobileEnabled(process.env.EXPO_PUBLIC_TWIN_HUDDLE);

export type TwinFriendsFailure = 'no_session' | 'not_open' | 'too_many' | 'rate_limited' | 'not_found' | 'unreadable' | 'unavailable';

export class TwinFriendsError extends Error {
  constructor(readonly failure: TwinFriendsFailure) {
    super(`twin friends: ${failure}`);
    this.name = 'TwinFriendsError';
  }
}

export interface TwinFriendInviteLink {
  inviteId: string;
  url: string;
  expiresAt: string;
}

export interface MobileTwinFriendsClient {
  createInvite(): Promise<TwinFriendInviteLink>;
  cancelInvite(inviteId: string): Promise<void>;
  /** The account's own nickname (what friends see), '' when there is none. */
  myName(): Promise<string>;
  /** Saves the nickname friends see (`PUT /users/profile`); trimmed, at most TWIN_FRIEND_MY_NAME_MAX characters. */
  setMyName(name: string): Promise<void>;
}

/**
 * Production QA 12-06 (issue 1): someone who only sends invites had no name on the friend's side (an empty row in the
 * pickers, 「一位朋友约你」 on the card), because the name comes from the account's nickname or public card and the
 * inviter was never asked. The invite screen asks once, before the first link, and saves it as the nickname.
 */
export const TWIN_FRIEND_MY_NAME_MAX = 40;
export const TWIN_FRIEND_PROFILE_PATH = '/users/profile';

export function cleanTwinFriendMyName(value: string): string {
  return Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, TWIN_FRIEND_MY_NAME_MAX).join('').trim();
}

function nicknameOf(body: unknown): string {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const inner = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : record;
  return typeof inner.nickname === 'string' ? inner.nickname.trim() : '';
}

function failureOf(status: number): TwinFriendsFailure {
  if (status === 401 || status === 403) return 'no_session';
  if (status === 404) return 'not_open';
  if (status === 409) return 'too_many';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}

export function createMobileTwinFriendsClient(deps: { transport: HttpTransportV1; baseUrl: string; webOrigin: string; token: () => string | null | undefined }): MobileTwinFriendsClient {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const call = async (path: string, method: 'GET' | 'POST' | 'PUT' = 'POST', body: unknown = {}): Promise<unknown> => {
    const token = deps.token();
    if (!token) throw new TwinFriendsError('no_session');
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(method === 'GET' ? {} : { body }),
      });
    } catch {
      throw new TwinFriendsError('unavailable');
    }
    if (response.status < 200 || response.status >= 300) throw new TwinFriendsError(failureOf(response.status));
    return response.body;
  };
  return {
    async myName() {
      return nicknameOf(await call(TWIN_FRIEND_PROFILE_PATH, 'GET'));
    },
    async setMyName(name) {
      const nickname = cleanTwinFriendMyName(name);
      if (!nickname) throw new TwinFriendsError('unavailable');
      await call(TWIN_FRIEND_PROFILE_PATH, 'PUT', { nickname });
    },
    async createInvite() {
      const created = decodeTwinFriendInviteCreatedV1(await call(TWIN_FRIEND_INVITES_PATH_V1));
      if (!created) throw new TwinFriendsError('unreadable');
      return { inviteId: created.inviteId, url: twinFriendInviteLinkV1(deps.webOrigin, created.code), expiresAt: created.expiresAt };
    },
    async cancelInvite(inviteId) {
      if (!TWIN_FRIEND_INVITE_ID_PATTERN_V1.test(inviteId)) throw new TwinFriendsError('not_found');
      try {
        await call(twinFriendInviteCancelPathV1(inviteId));
      } catch (error) {
        throw error instanceof TwinFriendsError && error.failure === 'not_open' ? new TwinFriendsError('not_found') : error;
      }
    },
  };
}

export const TWIN_FRIENDS_FAILURE_COPY: Readonly<Record<TwinFriendsFailure, TwinFriendWordsV1>> = {
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
  not_open: { zh: '这项功能还没对你的账号开放。', en: 'This is not open to your account yet.' },
  too_many: { zh: '开着的邀请太多了（同时最多 10 条，一天最多 20 条）。先收回几条没人用的，或者明天再来。', en: 'Too many invites are open (10 at a time, 20 a day). Withdraw some unused ones, or come back tomorrow.' },
  rate_limited: { zh: '点得太快了，请等一分钟再试。', en: 'Too fast. Wait a minute and try again.' },
  not_found: { zh: '这条邀请已经有人用了，或者已经收回了。', en: 'This invite has been used or withdrawn already.' },
  unreadable: { zh: '现在读不出来，请稍后再试。', en: 'Cannot be read right now. Try again later.' },
  unavailable: { zh: '现在生成不了，请稍后再试。', en: 'Cannot make one right now. Try again later.' },
};
