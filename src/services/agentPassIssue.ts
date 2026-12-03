/**
 * C-121 F1 item 4 (T-23): a new Pass from the phone, the same way the web gives one out. On the web a Pass is given out
 * with a passport share link: minting the link (`POST /agent-accounts/:id/passport/shares`) issues its Pass
 * `share:<grantId>` (`AgentPassService.issueForShareLink`), and the Pass is listed, explained and revoked under
 * 「你发出去的通行证」 (AgentPassCard). The phone uses the same two routes and the same rule (D16): preview first, then
 * send the digest the owner saw; the server asks for a recent sign-in, which opens the step-up sheet once.
 *
 * Only for the signed-in owner's own Agent: the server reads the owner from the sign-in and the Agent guard refuses any
 * other account (`AgentAccountObjectGuard`); nothing here names a user. Off unless EXPO_PUBLIC_AGENT_PASS_ISSUE=1 inside
 * an EXPO_PUBLIC_AGENT_PASS=1 build; with it off the card is what it was (list, explain, revoke).
 * The link (with its one-time token) is only handed to the share sheet, never logged or stored.
 */
import { apiFetch } from './api';
import { AGENT_PASS_ENABLED } from './agentPass';
import type { StepUpReasonCopyV0 } from './stepUp';
import {
  PASSPORT_SHARE_FIELDS_DEFAULT,
  type AgentPassportShareRequestV1,
  type PassportAudience,
  type PassportShareField,
} from '../../shared/types/agent-passport';
import { STEP_UP_REQUIRED_CODE, VISIBILITY_PREVIEW_MISMATCH_CODE } from '../../shared/types/visibility-actions';

type Copy = { zh: string; en: string };

export function agentPassIssueEnabled(passEnabled: boolean, value: unknown): boolean {
  return passEnabled && value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const AGENT_PASS_ISSUE_ENABLED = agentPassIssueEnabled(AGENT_PASS_ENABLED, process.env.EXPO_PUBLIC_AGENT_PASS_ISSUE);

/** Who the new Pass is for, as the web share sheet offers it. */
export const AGENT_PASS_ISSUE_AUDIENCES: readonly PassportAudience[] = ['public', 'partner', 'agent'];
/** The phone offers the two ends; a link that never ends stays on the web. */
export type AgentPassIssueExpiry = '7d' | '30d';
export const AGENT_PASS_ISSUE_EXPIRIES: readonly AgentPassIssueExpiry[] = ['7d', '30d'];

export const AGENT_PASS_ISSUE_AUDIENCE_WORDS: Readonly<Record<PassportAudience, Copy>> = {
  public: { zh: '拿到链接的任何人', en: 'Anyone with the link' },
  partner: { zh: '合作方', en: 'A partner' },
  agent: { zh: '别人的 Agent', en: "Someone else's Agent" },
};
export const AGENT_PASS_ISSUE_EXPIRY_WORDS: Readonly<Record<AgentPassIssueExpiry, Copy>> = {
  '7d': { zh: '7 天', en: '7 days' },
  '30d': { zh: '30 天', en: '30 days' },
};
/** Same words as the passport screen's share list (TwinPassportScreen FIELD_TEXT, the web share sheet). */
export const AGENT_PASS_ISSUE_FIELD_WORDS: Readonly<Record<PassportShareField, Copy>> = {
  persona: { zh: '它是谁', en: 'Who it is' },
  skills: { zh: '它会什么', en: 'What it does' },
  track: { zh: '它做过什么（区间）', en: 'Track record (ranges)' },
  credentials: { zh: '可验证凭证（区间）', en: 'Verifiable credentials (range)' },
  credentialsMaterial: { zh: '可复验材料（含 DID）', en: 'Verification material (with DID)' },
  description: { zh: '主人写的描述', en: 'Owner’s description' },
  issuedOn: { zh: '安家日期', en: 'Home date' },
  exactCounts: { zh: '精确履历数与凭证数', en: 'Exact track and credential counts' },
};

export const AGENT_PASS_ISSUE_WORDS = {
  start: { zh: '新建通行证', en: 'New Pass' },
  intro: {
    zh: '新建一条分享链接，就多一张通行证：拿到链接的一方能看你 Agent 护照上下面这些内容，到期或你撤销为止。',
    en: 'A new share link gives out one more Pass: whoever has the link can see these parts of your Agent passport until it expires or you revoke it.',
  },
  forWhom: { zh: '给谁', en: 'For whom' },
  howLong: { zh: '多久', en: 'How long' },
  preview: { zh: '先看对方会看到什么', en: 'See what they will see' },
  willSee: { zh: '对方会看到：', en: 'They will see: ' },
  revokeNote: { zh: '随时可以在这里撤销，撤销后对方马上读不到了。', en: 'You can revoke it here at any time; they lose access at once.' },
  confirm: { zh: '确认新建', en: 'Create it' },
  cancel: { zh: '取消', en: 'Cancel' },
  working: { zh: '正在处理…', en: 'Working…' },
  made: { zh: '已新建。链接只在这里显示这一次，请现在发给对方。', en: 'Created. The link is shown only this once; send it now.' },
  shareLink: { zh: '发送链接', en: 'Send the link' },
  done: { zh: '完成', en: 'Done' },
  previewFailed: { zh: '暂时看不了预览，请稍后再试。', en: 'Cannot preview right now. Please try again.' },
  changed: { zh: '内容有变化，请重新预览一次。', en: 'Something changed; please preview again.' },
  cancelled: { zh: '没有确认是你本人，没有新建。', en: 'Not confirmed, so nothing was created.' },
  failed: { zh: '没新建成功，请稍后再试。', en: 'Could not create it. Please try again.' },
} as const satisfies Record<string, Copy>;

export const AGENT_PASS_ISSUE_STEP_UP_REASON: StepUpReasonCopyV0 = {
  title: { zh: '确认新建通行证', en: 'Confirm the new Pass' },
  why: { zh: '新建以后，拿到链接的一方能看你 Agent 护照上的内容。', en: 'Once created, whoever has the link can see your Agent passport.' },
};

/** The share request for one audience and end: the default fields of that audience, no label. */
export function agentPassIssueRequest(audience: PassportAudience, expiresIn: AgentPassIssueExpiry): AgentPassportShareRequestV1 {
  return { audience, fields: [...PASSPORT_SHARE_FIELDS_DEFAULT[audience]], expiresIn, label: null };
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;

function sharesPath(agentAccountId: string): string {
  if (!SAFE_ID.test(String(agentAccountId ?? ''))) throw Object.assign(new Error('agent_id_invalid'), { code: 'agent_id_invalid' });
  return `/agent-accounts/${encodeURIComponent(agentAccountId)}/passport/shares`;
}

function unwrap(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  return record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : record;
}

export interface AgentPassIssuePreview {
  previewDigest: string;
  fields: PassportShareField[];
}

export interface AgentPassIssueClient {
  preview(request: AgentPassportShareRequestV1): Promise<AgentPassIssuePreview>;
  /** Returns the link (with its one-time token) or throws the server's error (`status`, `code`). */
  create(request: AgentPassportShareRequestV1, previewDigest: string): Promise<{ url: string }>;
}

export function createAgentPassIssueClient(agentAccountId: string, fetcher: typeof apiFetch = apiFetch): AgentPassIssueClient {
  const path = sharesPath(agentAccountId);
  return {
    async preview(request) {
      const data = unwrap(await fetcher<unknown>(`${path}/preview`, { method: 'POST', body: JSON.stringify(request) }));
      const visibility = data && typeof data.visibility === 'object' && data.visibility ? (data.visibility as Record<string, unknown>) : null;
      const digest = visibility?.previewDigest;
      if (typeof digest !== 'string' || !digest) throw Object.assign(new Error('unreadable'), { code: 'unreadable' });
      // What the owner confirms is the server's view (`view.fields`), falling back to the request when it is unreadable.
      const view = data && typeof data.view === 'object' && data.view ? (data.view as Record<string, unknown>) : null;
      const shown = Array.isArray(view?.fields) ? (view!.fields as unknown[]).filter((f): f is PassportShareField => typeof f === 'string' && Object.prototype.hasOwnProperty.call(AGENT_PASS_ISSUE_FIELD_WORDS, f)) : [];
      return { previewDigest: digest, fields: shown.length > 0 ? shown : [...request.fields] };
    },
    async create(request, previewDigest) {
      const data = unwrap(await fetcher<unknown>(path, { method: 'POST', body: JSON.stringify({ ...request, previewDigest }) }));
      const url = data?.url;
      if (typeof url !== 'string' || !/^https:\/\//.test(url)) throw Object.assign(new Error('unreadable'), { code: 'unreadable' });
      return { url };
    },
  };
}

export type AgentPassIssueOutcome =
  | { kind: 'made'; url: string }
  | { kind: 'failed'; failure: 'changed' | 'cancelled' | 'failed' };

function codeOf(error: unknown): { status: number | null; code: string | null } {
  const e = error as { status?: unknown; code?: unknown } | null;
  return { status: typeof e?.status === 'number' ? e.status : null, code: typeof e?.code === 'string' ? e.code : null };
}

/**
 * Create once with the digest the owner saw. A 403 STEP_UP_REQUIRED opens `confirmStepUp` and sends the same request
 * once more; a 409 digest mismatch asks for a new preview. Nothing else retries.
 */
export async function runAgentPassIssue(input: {
  client: AgentPassIssueClient;
  request: AgentPassportShareRequestV1;
  previewDigest: string;
  confirmStepUp: () => Promise<boolean>;
}): Promise<AgentPassIssueOutcome> {
  const classify = (error: unknown): AgentPassIssueOutcome | 'step_up' => {
    const { status, code } = codeOf(error);
    if (status === 403 && code === STEP_UP_REQUIRED_CODE) return 'step_up';
    if (status === 409 && code === VISIBILITY_PREVIEW_MISMATCH_CODE) return { kind: 'failed', failure: 'changed' };
    return { kind: 'failed', failure: 'failed' };
  };
  try {
    return { kind: 'made', ...(await input.client.create(input.request, input.previewDigest)) };
  } catch (error) {
    const first = classify(error);
    if (first !== 'step_up') return first;
  }
  let confirmed = false;
  try {
    confirmed = await input.confirmStepUp();
  } catch {
    confirmed = false;
  }
  if (!confirmed) return { kind: 'failed', failure: 'cancelled' };
  try {
    return { kind: 'made', ...(await input.client.create(input.request, input.previewDigest)) };
  } catch (error) {
    const again = classify(error);
    return again === 'step_up' ? { kind: 'failed', failure: 'failed' } : again;
  }
}
