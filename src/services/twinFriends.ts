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
  const call = async (path: string): Promise<unknown> => {
    const token = deps.token();
    if (!token) throw new TwinFriendsError('no_session');
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method: 'POST',
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        body: {},
      });
    } catch {
      throw new TwinFriendsError('unavailable');
    }
    if (response.status < 200 || response.status >= 300) throw new TwinFriendsError(failureOf(response.status));
    return response.body;
  };
  return {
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
