/**
 * twinLeads — the contacts Visitors left for the owner when the twin could not answer them (M-15, C-27). The same list
 * and the same two answers as the Web twin home (W-22):
 *
 *   GET  /v1/agents/:agentId/twin/leads                     (owner-scoped)
 *   POST /v1/agents/:agentId/twin/leads/:leadRef/decision   { schemaVersion, action: 'accept' | 'reject' }
 *
 * Marking a lead contacted / converted, exporting and deleting stay in the Web professional settings.
 */
import { DIGITAL_TWIN_SCHEMA_VERSION } from '../../shared/types/digital-twin';
import { digitalTwinLocalDayV1 } from '../../shared/types/digital-twin-everyone';
import {
  DIGITAL_TWIN_LEAD_CHANNELS_V1,
  DIGITAL_TWIN_LEAD_STATES_V1,
  type DigitalTwinLeadChannelV1,
  type DigitalTwinLeadRecordStateV1,
} from '../../shared/types/digital-twin-lead';
import type { MobileReadState } from './mobileReadState';
import {
  getTwinJson,
  isSafeTwinAgentId,
  readDigitalTwinEnvelope,
  resolveTwinTransport,
  twinAuthHeaders,
  TWIN_STATUS_CAPABILITY,
  type TwinStatusTransportInput,
} from './twinStatus';

type Copy = { zh: string; en: string };

export type TwinLeadAnswer = 'accept' | 'reject';
export type TwinLeadState = Exclude<DigitalTwinLeadRecordStateV1, 'deleted'>;

export interface MobileTwinLead {
  id: string;
  state: TwinLeadState;
  channel: DigitalTwinLeadChannelV1;
  contact: string;
  message: string;
  createdAt: string;
  /** `YYYY-MM-DD` on this phone's calendar, as the Web list shows it. */
  leftOn: string;
  deletedOn: string;
}

export type TwinLeadsReadState = MobileReadState<{ leads: MobileTwinLead[] }>;

const LEAD_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;

/** One query for the twin home line, 「待我处理」 and the page, so an answer given on the page shows everywhere. */
export function twinLeadsQueryKey(agentAccountId: string) {
  return ['four-zone', 'twin-leads', agentAccountId] as const;
}

export function twinLeadsPath(agentAccountId: string): string {
  return `/v1/agents/${encodeURIComponent(agentAccountId)}/twin/leads`;
}

export function twinLeadDecisionPath(agentAccountId: string, leadId: string): string {
  return `${twinLeadsPath(agentAccountId)}/${encodeURIComponent(leadId)}/decision`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One `DigitalTwinLeadRecordV1` → what the phone shows; a deleted (or expired) lead and anything malformed are dropped. */
export function normalizeTwinLead(input: unknown): MobileTwinLead | null {
  if (!isRecord(input) || !isRecord(input.leadRef) || !isRecord(input.contact)) return null;
  const id = typeof input.leadRef.id === 'string' ? input.leadRef.id.trim() : '';
  const state = input.state;
  if (!LEAD_ID.test(id) || !(DIGITAL_TWIN_LEAD_STATES_V1 as readonly unknown[]).includes(state) || state === 'deleted') return null;
  const contact = typeof input.contact.value === 'string' ? input.contact.value.trim() : '';
  if (!contact) return null;
  const channel = (DIGITAL_TWIN_LEAD_CHANNELS_V1 as readonly unknown[]).includes(input.contact.channel)
    ? (input.contact.channel as DigitalTwinLeadChannelV1)
    : 'other';
  const createdAt = typeof input.createdAt === 'string' ? input.createdAt : '';
  return {
    id,
    state: state as TwinLeadState,
    channel,
    contact,
    message: typeof input.message === 'string' ? input.message.trim() : '',
    createdAt,
    leftOn: digitalTwinLocalDayV1(createdAt),
    deletedOn: digitalTwinLocalDayV1(isRecord(input.retention) ? input.retention.expiresAt : undefined),
  };
}

function newestFirst(a: MobileTwinLead, b: MobileTwinLead): number {
  return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
}

export function twinLeadsCount(leads: readonly MobileTwinLead[]): { total: number; fresh: number } {
  return { total: leads.length, fresh: leads.filter((lead) => lead.state === 'new').length };
}

/** The line on the twin home, in the Web home's words. */
export function twinLeadsLine(leads: readonly MobileTwinLead[]): Copy {
  const { total, fresh } = twinLeadsCount(leads);
  const many = total === 1 ? '' : 's';
  return fresh > 0
    ? { zh: `别人给你留了 ${total} 条联系方式，${fresh} 条还没处理。`, en: `People left you ${total} contact${many}; ${fresh} not handled yet.` }
    : { zh: `别人给你留了 ${total} 条联系方式。`, en: `People left you ${total} contact${many}.` };
}

export const TWIN_LEAD_STATE_COPY: Record<TwinLeadState, Copy> = {
  new: { zh: '还没处理', en: 'Not handled yet' },
  accepted: { zh: '已接受', en: 'Accepted' },
  rejected: { zh: '不接受', en: 'Declined' },
  contacted: { zh: '已联系', en: 'Contacted' },
  converted: { zh: '已成交', en: 'Converted' },
};

export const TWIN_LEAD_CHANNEL_COPY: Record<DigitalTwinLeadChannelV1, Copy> = {
  email: { zh: '邮箱', en: 'Email' },
  phone: { zh: '电话', en: 'Phone' },
  wechat: { zh: '微信', en: 'WeChat' },
  other: { zh: '其他', en: 'Other' },
};

/** "还没处理 · 邮箱 · 留于 2026-11-22，2027-02-20 自动删除", the line above each contact on the Web list. */
export function twinLeadMetaLine(lead: Pick<MobileTwinLead, 'state' | 'channel' | 'leftOn' | 'deletedOn'>): Copy {
  const zh = [TWIN_LEAD_STATE_COPY[lead.state].zh, TWIN_LEAD_CHANNEL_COPY[lead.channel].zh];
  const en = [TWIN_LEAD_STATE_COPY[lead.state].en, TWIN_LEAD_CHANNEL_COPY[lead.channel].en];
  if (lead.leftOn) {
    zh.push(lead.deletedOn ? `留于 ${lead.leftOn}，${lead.deletedOn} 自动删除` : `留于 ${lead.leftOn}`);
    en.push(lead.deletedOn ? `left ${lead.leftOn}, deleted on ${lead.deletedOn}` : `left ${lead.leftOn}`);
  }
  return { zh: zh.join(' · '), en: en.join(' · ') };
}

/** "邮箱 · 留于 2026-11-22" for the 待我处理 card, which lists only the ones not handled yet. */
export function twinLeadShortLine(lead: Pick<MobileTwinLead, 'channel' | 'leftOn'>): Copy {
  const channel = TWIN_LEAD_CHANNEL_COPY[lead.channel];
  return lead.leftOn
    ? { zh: `${channel.zh} · 留于 ${lead.leftOn}`, en: `${channel.en} · left ${lead.leftOn}` }
    : channel;
}

export async function fetchTwinLeads(agentAccountId: string, input: TwinStatusTransportInput = {}): Promise<TwinLeadsReadState> {
  if (!isSafeTwinAgentId(agentAccountId)) {
    return { kind: 'unavailable', capability: TWIN_STATUS_CAPABILITY, reason: 'agent_account_required' };
  }
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'unauthorized', reason: 'authentication_required' };
  const now = input.now ?? (() => new Date().toISOString());
  const response = await getTwinJson(transport, `${baseUrl}${twinLeadsPath(agentAccountId)}`, token);
  if (!response) return { kind: 'error', retryable: true, reason: 'network' };
  const read = readDigitalTwinEnvelope(response.status, response.body);
  if ('state' in read) return read.state;
  if (!Array.isArray(read.value.leads)) return { kind: 'error', retryable: false, reason: 'lead_list_malformed' };
  const leads = read.value.leads.map(normalizeTwinLead).filter((lead): lead is MobileTwinLead => !!lead);
  return { kind: 'ready', data: { leads: leads.sort(newestFirst) }, capturedAt: now() };
}

export type TwinLeadDecisionOutcome =
  | { kind: 'done' }
  /** Already answered somewhere else (409 `version_conflict`), or no longer there. */
  | { kind: 'stale'; reason: 'already_answered' | 'gone' }
  | { kind: 'failed'; reason: string; retryable: boolean }
  | { kind: 'blocked'; reason: 'agent_account_required' | 'authentication_required' | 'lead_ref_invalid' };

export async function decideTwinLead(
  agentAccountId: string,
  leadId: string,
  answer: TwinLeadAnswer,
  input: TwinStatusTransportInput = {},
): Promise<TwinLeadDecisionOutcome> {
  if (!isSafeTwinAgentId(agentAccountId)) return { kind: 'blocked', reason: 'agent_account_required' };
  if (!LEAD_ID.test(leadId) || (answer !== 'accept' && answer !== 'reject')) return { kind: 'blocked', reason: 'lead_ref_invalid' };
  const { baseUrl, token, transport } = resolveTwinTransport(input);
  if (!token) return { kind: 'blocked', reason: 'authentication_required' };
  let status: number;
  let body: unknown;
  try {
    const response = await transport.request({
      method: 'POST',
      path: `${baseUrl}${twinLeadDecisionPath(agentAccountId, leadId)}`,
      headers: { ...twinAuthHeaders(token), 'Content-Type': 'application/json' },
      body: { schemaVersion: DIGITAL_TWIN_SCHEMA_VERSION, action: answer },
    });
    status = response.status;
    body = response.body;
  } catch {
    return { kind: 'failed', reason: 'network', retryable: true };
  }
  if (status === 409) return { kind: 'stale', reason: 'already_answered' };
  if (status === 404) return { kind: 'stale', reason: 'gone' };
  if (status < 200 || status >= 300) return { kind: 'failed', reason: `http_${status}`, retryable: status >= 500 || status === 429 };
  const data = isRecord(body) && body.success === true ? body.data : undefined;
  if (isRecord(data) && (data.status === 'applied' || data.status === 'replayed')) return { kind: 'done' };
  if (isRecord(data) && data.status === 'rejected' && data.reasonCode === 'invalid_request') return { kind: 'stale', reason: 'gone' };
  return { kind: 'failed', reason: isRecord(data) && typeof data.reasonCode === 'string' ? data.reasonCode : 'response_malformed', retryable: false };
}

/** What the page says after an answer; the list is read again either way. */
export function twinLeadDecisionCopy(outcome: TwinLeadDecisionOutcome, answer: TwinLeadAnswer): { tone: 'ok' | 'problem'; text: Copy } {
  if (outcome.kind === 'done') {
    return answer === 'accept'
      ? { tone: 'ok', text: { zh: '已接受。用这条联系方式回复对方就行。', en: 'Accepted. Reply to them through this contact.' } }
      : { tone: 'ok', text: { zh: '已标为不接受。', en: 'Marked as declined.' } };
  }
  if (outcome.kind === 'stale') {
    return outcome.reason === 'already_answered'
      ? { tone: 'problem', text: { zh: '这条已经在别处处理过了，列表已刷新。', en: 'This one was already handled elsewhere; the list was refreshed.' } }
      : { tone: 'problem', text: { zh: '这条联系方式已经不在了（可能到期删除了），列表已刷新。', en: 'This contact is no longer there (it may have expired); the list was refreshed.' } };
  }
  if (outcome.kind === 'blocked' && outcome.reason === 'authentication_required') {
    return { tone: 'problem', text: { zh: '登录过期了，请重新登录后再试。', en: 'Your sign-in expired; sign in again and retry.' } };
  }
  if (outcome.kind === 'failed' && outcome.reason === 'network') {
    return { tone: 'problem', text: { zh: '连不上服务器，没有改成。请稍后再试。', en: "Can't reach the server, so nothing changed. Please try again later." } };
  }
  return { tone: 'problem', text: { zh: '没有改成，请稍后再试。', en: 'Nothing changed; please try again later.' } };
}
