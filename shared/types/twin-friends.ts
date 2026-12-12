/**
 * 邀请链接加朋友（dev-queue-brief 第 3 条，coord C-77 第 3 条，C-88 第 3 条；lane-friends FR-2）。
 *
 * - 一个人在 App 里生成一条邀请链接 `/friend#<码>`，自己转给对方。码是 128 位随机数，放在 `#` 后面，浏览器不会把它发给服务器；
 *   服务器只存它的 SHA-256。一条链接 7 天内有效，只能一个人用。
 * - 对方在网页上打开，登录或注册，看到是谁邀请的，点「同意」：两边互相成为朋友，各记一行（档位「朋友」）。从这时起，
 *   约个时间、每周固定、还缺人、问遍身边人、帮我找人里两边都能选到对方。
 * - 「朋友」档默认最保守：分身对这一档什么都不替本人做（不查通行证、不读日历、不替本人答），都转给本人。
 * - 不交换联系方式。对方同意时可以填一个给邀请人看的名字（选填）；有昵称或公开名片的，名单里先用那个（D-74）。
 *
 * 服务器跟「约个时间」用同一个开关 `TWIN_HUDDLE_V0_ENABLED`（关着时所有路由 404）；网页 `NEXT_PUBLIC_TWIN_HUDDLE_ENABLED`，
 * 手机 `EXPO_PUBLIC_TWIN_HUDDLE`。迁移 2318 加两张表 `twin_friend_invites`、`twin_friends`。
 *
 * 路由（`/twin-friends`，都要登录）：
 * - `POST /invites`                    → `TwinFriendInviteCreatedV1`（码只在这里给一次）
 * - `POST /invites/view`   `{ code }`  → `TwinFriendInviteViewV1`
 * - `POST /invites/accept` `{ code, name? }` → `TwinFriendInviteAcceptedV1`
 * - `POST /invites/:inviteId/cancel`   → `{ cancelled: true }`（只能收回自己的、还没人用的）
 */
import { AGENT_PASS_TIER_PRESETS_V1, type AgentPassTierPresetV1 } from './agent-pass';
import { cleanRelationshipTextV1 } from './relationship-book';
import { twinPrechatTextViolationsV0 } from './twin-prechat';

export const TWIN_FRIEND_TIER_V1 = 'friend' as const;
export type TwinFriendTierV1 = typeof TWIN_FRIEND_TIER_V1;

/**
 * 「能选的人」名单上一个人的档：协作关系里的四档（都是通行证预设），或者邀请链接加的「朋友」。
 * 「朋友」不是通行证预设：没有一张通行证给这一档，分身对这一档什么都不替本人做。
 */
export const TWIN_CONTACT_TIERS_V1 = [...AGENT_PASS_TIER_PRESETS_V1, TWIN_FRIEND_TIER_V1] as const;
export type TwinContactTierV1 = AgentPassTierPresetV1 | TwinFriendTierV1;

export function isTwinContactTierV1(value: unknown): value is TwinContactTierV1 {
  return typeof value === 'string' && (TWIN_CONTACT_TIERS_V1 as readonly string[]).includes(value);
}

/** 这一档有通行证预设（分身才可能替本人做事）；「朋友」没有。 */
export function twinContactTierHasPassV1(tier: TwinContactTierV1 | null): tier is AgentPassTierPresetV1 {
  return tier !== null && (AGENT_PASS_TIER_PRESETS_V1 as readonly string[]).includes(tier);
}

export const TWIN_FRIENDS_PATH_V1 = '/twin-friends';
export const TWIN_FRIEND_INVITES_PATH_V1 = '/twin-friends/invites';
export const TWIN_FRIEND_INVITE_VIEW_PATH_V1 = '/twin-friends/invites/view';
export const TWIN_FRIEND_INVITE_ACCEPT_PATH_V1 = '/twin-friends/invites/accept';
/** 网页上接受邀请的那一页。 */
export const TWIN_FRIEND_PAGE_PATH_V1 = '/friend';

export const TWIN_FRIEND_LIMITS_V1 = {
  inviteTtlDays: 7,
  /** 同时开着（没人用、没过期、没收回）的邀请。 */
  openPerUserMax: 10,
  /** 一天里最多生成几条。 */
  createdPerDayMax: 20,
  /** 对方同意时填的、给邀请人看的名字。 */
  nameMax: 40,
} as const;

/** 码：128 位随机数的 base64url，22 个字符。 */
export const TWIN_FRIEND_INVITE_CODE_PATTERN_V1 = /^[A-Za-z0-9_-]{22}$/;
export const TWIN_FRIEND_INVITE_ID_PATTERN_V1 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TwinFriendInviteCreatedV1 {
  inviteId: string;
  /** 只给这一次；服务器只存哈希。 */
  code: string;
  expiresAt: string;
}

/**
 * 打开链接的人看到的状态：
 * - `open`：可以同意；
 * - `own`：是自己生成的链接；
 * - `already`：你们已经是朋友了；
 * - `used`：已经有人用过了（不说是谁）；
 * - `expired`：过期了，或者邀请人收回了。
 */
export const TWIN_FRIEND_INVITE_STATES_V1 = ['open', 'own', 'already', 'used', 'expired'] as const;
export type TwinFriendInviteStateV1 = (typeof TWIN_FRIEND_INVITE_STATES_V1)[number];

export interface TwinFriendInviteViewV1 {
  state: TwinFriendInviteStateV1;
  /** 邀请人的名字（D-74：昵称，没有就用正在公开的名片上的名字）；都没有是空串，页面写「一位朋友」。 */
  inviterName: string;
  expiresAt: string;
}

export interface TwinFriendInviteAcceptedV1 {
  /** `true`：这一次写了两行；已经是朋友时也回 accepted，`already` 是 true，什么都不多写。 */
  accepted: true;
  already: boolean;
  inviterName: string;
}

export interface TwinFriendInviteAcceptInputV1 {
  code: string;
  /** 给邀请人看的名字，选填。不能有链接、联系方式、金额、地址。 */
  name?: string;
}

export function twinFriendInviteLinkV1(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}${TWIN_FRIEND_PAGE_PATH_V1}#${code}`;
}

/** 链接 `#` 后面那段里的码，或者 null。 */
export function twinFriendInviteCodeFromFragmentV1(fragment: string | null | undefined): string | null {
  const code = (fragment ?? '').replace(/^#/, '').trim();
  return TWIN_FRIEND_INVITE_CODE_PATTERN_V1.test(code) ? code : null;
}

export function twinFriendInviteCancelPathV1(inviteId: string): string {
  return `${TWIN_FRIEND_INVITES_PATH_V1}/${encodeURIComponent(inviteId)}/cancel`;
}

// ── 服务器读请求 ─────────────────────────────────────────────────────────────

export type TwinFriendDecodeResultV1<T> = { ok: true; value: T } | { ok: false; field: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 名字：去掉控制字符、合并空白，1–40 个字；有链接、联系方式、金额、地址的不收。空串当没填。 */
export function cleanTwinFriendNameV1(raw: unknown): { ok: true; value: string | undefined } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (typeof raw !== 'string') return { ok: false };
  if (raw.trim() === '') return { ok: true, value: undefined };
  const cleaned = cleanRelationshipTextV1(raw, TWIN_FRIEND_LIMITS_V1.nameMax);
  if (cleaned === null || twinPrechatTextViolationsV0(cleaned).length > 0) return { ok: false };
  return { ok: true, value: cleaned };
}

export function decodeTwinFriendInviteCodeInputV1(value: unknown): TwinFriendDecodeResultV1<{ code: string }> {
  if (!isRecord(value)) return { ok: false, field: '$' };
  for (const key of Object.keys(value)) if (key !== 'code') return { ok: false, field: key };
  return typeof value.code === 'string' && TWIN_FRIEND_INVITE_CODE_PATTERN_V1.test(value.code) ? { ok: true, value: { code: value.code } } : { ok: false, field: 'code' };
}

export function decodeTwinFriendInviteAcceptInputV1(value: unknown): TwinFriendDecodeResultV1<TwinFriendInviteAcceptInputV1> {
  if (!isRecord(value)) return { ok: false, field: '$' };
  for (const key of Object.keys(value)) if (key !== 'code' && key !== 'name') return { ok: false, field: key };
  if (typeof value.code !== 'string' || !TWIN_FRIEND_INVITE_CODE_PATTERN_V1.test(value.code)) return { ok: false, field: 'code' };
  const name = cleanTwinFriendNameV1(value.name);
  if (!name.ok) return { ok: false, field: 'name' };
  return { ok: true, value: { code: value.code, ...(name.value !== undefined ? { name: name.value } : {}) } };
}

// ── 手机和网页读服务器的回答 ─────────────────────────────────────────────────

function unwrap(body: unknown, marker: string): unknown {
  return isRecord(body) && isRecord(body.data) && body[marker] === undefined ? body.data : body;
}

function isIso(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

export function decodeTwinFriendInviteCreatedV1(body: unknown): TwinFriendInviteCreatedV1 | null {
  const value = unwrap(body, 'code');
  if (!isRecord(value)) return null;
  const { inviteId, code, expiresAt } = value;
  if (typeof inviteId !== 'string' || !TWIN_FRIEND_INVITE_ID_PATTERN_V1.test(inviteId)) return null;
  if (typeof code !== 'string' || !TWIN_FRIEND_INVITE_CODE_PATTERN_V1.test(code) || !isIso(expiresAt)) return null;
  return { inviteId, code, expiresAt };
}

export function decodeTwinFriendInviteViewV1(body: unknown): TwinFriendInviteViewV1 | null {
  const value = unwrap(body, 'state');
  if (!isRecord(value)) return null;
  const { state, inviterName, expiresAt } = value;
  if (typeof state !== 'string' || !(TWIN_FRIEND_INVITE_STATES_V1 as readonly string[]).includes(state)) return null;
  if (typeof inviterName !== 'string' || !isIso(expiresAt)) return null;
  return { state: state as TwinFriendInviteStateV1, inviterName, expiresAt };
}

export function decodeTwinFriendInviteAcceptedV1(body: unknown): TwinFriendInviteAcceptedV1 | null {
  const value = unwrap(body, 'accepted');
  if (!isRecord(value)) return null;
  const { accepted, already, inviterName } = value;
  if (accepted !== true || typeof already !== 'boolean' || typeof inviterName !== 'string') return null;
  return { accepted: true, already, inviterName };
}

// ── 页面上的话 ───────────────────────────────────────────────────────────────

export interface TwinFriendWordsV1 {
  zh: string;
  en: string;
}

/** 成为朋友以后能做什么：手机生成链接的页面和网页接受的页面说同一句。 */
export const TWIN_FRIEND_WHAT_COPY_V1: TwinFriendWordsV1 = {
  zh: '成为朋友以后，你们在「约个时间」「问遍身边人」「帮我找人」「每周固定」里都能选到对方。不交换手机号、邮箱这些联系方式。分身不替任何一方回答，都由本人来答。',
  en: 'Once you are friends, each of you can pick the other in Make plans, Ask around, Find someone and Regular plans. No phone numbers, emails or other contact details are exchanged. Neither twin answers for anyone; each of you answers yourself.',
};

/** 生成链接时的提示。 */
export const TWIN_FRIEND_LINK_RULE_COPY_V1: TwinFriendWordsV1 = {
  zh: '链接 7 天内有效，只能一个人用。对方点开、登录并同意以后，你们就成了朋友。',
  en: 'The link works for 7 days, for one person. Once they open it, sign in and agree, you are friends.',
};

/** 转发出去的那句话。分身叫 Plopi（E362 ②）。 */
export function twinFriendShareWordsV1(url: string): TwinFriendWordsV1 {
  return { zh: `我在用 Plopi，点开这个链接加我为朋友：${url}`, en: `I'm on Plopi. Open this link to add me as a friend: ${url}` };
}

export const TWIN_FRIEND_STATE_COPY_V1: Readonly<Record<Exclude<TwinFriendInviteStateV1, 'open'>, TwinFriendWordsV1>> = {
  own: { zh: '这是你自己生成的邀请链接，请把它转给想加的朋友。', en: 'This is your own invite link. Send it to the friend you want to add.' },
  already: { zh: '你们已经是朋友了。', en: 'You are already friends.' },
  used: { zh: '这条邀请链接已经有人用过了。请让对方重新生成一条。', en: 'Someone has already used this invite link. Ask them to make a new one.' },
  expired: { zh: '这条邀请链接已经过期或被收回了。请让对方重新生成一条。', en: 'This invite link has expired or was withdrawn. Ask them to make a new one.' },
};
