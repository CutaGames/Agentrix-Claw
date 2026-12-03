/**
 * 记忆中心「带进来的」（T-20 收尾，release-1203 C 线第 1 项）: what the owner brought in, listed on the phone, with where and
 * when each item came from, and a way to take one out.
 *
 * Reads only what the web's 带入与备份 page reads, with the same rules:
 *   - the list is `GET /v1/continuity/approved-context` for the owner's primary Agent (owner from the session, never a
 *     parameter), checked against the journey: same owner ref, same Agent, same environment, or nothing is shown;
 *   - which bring wrote which item comes from the owner's own task feed (`/v1/agent-portability/experience-tasks`) and each
 *     committed receipt's verified read-back (the web's `useApprovedContextUndoTargets`);
 *   - taking one out is the receipt-bound undo (`POST …/receipts/:receiptId/compensate`, a fresh grant, the job version read
 *     right before). The canonical table refuses in-place edits, so an undo takes the whole bring that wrote the item; the
 *     screen says how many go with it before the owner confirms. Only `removal_proven` counts as taken out.
 *
 * Off unless EXPO_PUBLIC_MEMORY_BROUGHT_IN=1; off, the memory center is as it was. No React Native import here: the
 * transport, the token and the id source are injected (memoryBringInSession.ts binds them).
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { AGENT_PORTABILITY_SCHEMA_VERSION } from '../../shared/types/agent-portability';
import {
  APPROVED_CONTEXT_CONVERSATION_EXCERPT_PROFILE_V1,
  APPROVED_CONTEXT_INCLUDE_KINDS_V1,
  APPROVED_CONTEXT_KNOWLEDGE_ARTIFACT_PROFILE_V1,
  APPROVED_CONTEXT_MEMORY_FACT_PROFILE_V1,
  APPROVED_CONTEXT_PERSONA_FACT_PROFILE_V1,
  APPROVED_CONTEXT_PREFERENCE_PROFILE_V1,
  APPROVED_CONTEXT_SKILL_DECLARATION_PROFILE_V1,
  APPROVED_CONTEXT_WORKFLOW_DECLARATION_PROFILE_V1,
  WEB_FIRST_AI_CONTINUITY_SCHEMA_VERSION,
} from '../../shared/types/web-first-ai-continuity';

export function broughtInMemoriesEnabled(value: unknown): boolean {
  return value === '1';
}
// Read as a literal member expression so the Expo build inlines it.
export const MEMORY_BROUGHT_IN_ENABLED = broughtInMemoriesEnabled(process.env.EXPO_PUBLIC_MEMORY_BROUGHT_IN);

export const BROUGHT_IN_PATHS = {
  journey: '/v1/continuity/journey',
  approvedContext: `/v1/continuity/approved-context?include=${APPROVED_CONTEXT_INCLUDE_KINDS_V1.join(',')}`,
  tasks: '/v1/agent-portability/experience-tasks?limit=50',
  consent: '/v1/continuity/import-authority/consent',
  grants: '/v1/continuity/import-authority/grants',
  jobs: '/v1/agent-portability/import-jobs',
} as const;

/** How many receipts the list reads to find which bring wrote what. */
export const BROUGHT_IN_RECEIPT_LIMIT = 20;

export type BroughtInKind = 'preference' | 'memory' | 'persona' | 'goal' | 'conversation' | 'knowledge' | 'skill' | 'workflow';

/** The bring that wrote an item: undoing it takes every item it wrote. */
export interface BroughtInBatch {
  jobId: string;
  receiptId: string;
  /** Items this receipt verified as written. */
  itemCount: number;
  /** When the receipt was issued (the bring finished). */
  broughtAt: string | null;
}

export interface BroughtInItem {
  canonicalId: string;
  kind: BroughtInKind;
  /** One line to show, at most 200 characters. */
  text: string;
  truncated: boolean;
  /** A file name or conversation title the item carried, if any. */
  sourceName: string | null;
  createdAt: string;
  /** `null`: no bring of this owner's can be shown to have written it, so it cannot be taken out here. */
  batch: BroughtInBatch | null;
}

export type BroughtInList =
  /** The server does not offer this (switch off, 404 / 503), or the capability is not open for this account. */
  | { status: 'closed' }
  /** The owner has no primary Agent yet. */
  | { status: 'no_agent' }
  /** The answer did not check out (another owner, another Agent, a shape the phone does not know): nothing is shown. */
  | { status: 'unreadable' }
  | {
      status: 'ready';
      agentAccountId: string;
      items: BroughtInItem[];
      /** The server capped the list. */
      truncated: boolean;
      /** Items can be taken out here (the server says undo goes through compensation). */
      removable: boolean;
      /** The task feed or the receipts could not be read: no item offers removal. */
      batchesUnreadable: boolean;
    };

export type BroughtInRemoveFailure =
  | 'no_session'
  /** The bring is not this owner's, or no longer exists (404). */
  | 'not_found'
  /** The bring changed since the list was read (409): read the list again. */
  | 'changed'
  | 'rate_limited'
  /** The undo ran, but the read-back could not prove everything was removed. */
  | 'unproven'
  | 'unavailable'
  | 'unreadable';

export class BroughtInError extends Error {
  constructor(readonly failure: BroughtInRemoveFailure, readonly code?: string) {
    super(`brought-in memories: ${failure}${code ? ` (${code})` : ''}`);
    this.name = 'BroughtInError';
  }
}

export interface BroughtInDeps {
  http: HttpTransportV1;
  baseUrl: string;
  token: () => string | null | undefined;
  newKey: () => string;
}

export interface BroughtInClient {
  list(): Promise<BroughtInList>;
  /** Undo the bring that wrote this item. Resolves with how many items the read-back proved removed. */
  remove(agentAccountId: string, batch: BroughtInBatch): Promise<{ removed: number }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function dataOf(body: unknown): unknown {
  return isRecord(body) && Object.prototype.hasOwnProperty.call(body, 'data') ? body.data : body;
}
function codeOf(body: unknown): string | undefined {
  if (!isRecord(body)) return undefined;
  const nested = isRecord(body.response) ? body.response : body;
  const code = nested.code ?? body.code;
  return typeof code === 'string' ? code : undefined;
}
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

const PROFILE_KIND: Record<string, Exclude<BroughtInKind, 'goal'>> = {
  [APPROVED_CONTEXT_PREFERENCE_PROFILE_V1]: 'preference',
  [APPROVED_CONTEXT_MEMORY_FACT_PROFILE_V1]: 'memory',
  [APPROVED_CONTEXT_PERSONA_FACT_PROFILE_V1]: 'persona',
  [APPROVED_CONTEXT_CONVERSATION_EXCERPT_PROFILE_V1]: 'conversation',
  [APPROVED_CONTEXT_KNOWLEDGE_ARTIFACT_PROFILE_V1]: 'knowledge',
  [APPROVED_CONTEXT_SKILL_DECLARATION_PROFILE_V1]: 'skill',
  [APPROVED_CONTEXT_WORKFLOW_DECLARATION_PROFILE_V1]: 'workflow',
};

const TEXT_LIMIT = 200;
function oneLine(value: string): { text: string; truncated: boolean } {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length <= TEXT_LIMIT ? { text: flat, truncated: false } : { text: flat.slice(0, TEXT_LIMIT), truncated: true };
}
function firstString(...values: unknown[]): string | null {
  for (const value of values) if (typeof value === 'string' && value.trim().length > 0) return value;
  return null;
}

/** One approved-context row as the phone shows it; `null` for a row it does not know (never guessed). */
export function broughtInItemOf(row: unknown): Omit<BroughtInItem, 'batch'> | null {
  if (!isRecord(row) || !nonEmpty(row.canonicalId) || typeof row.payloadProfile !== 'string' || typeof row.createdAt !== 'string') return null;
  const profileKind = PROFILE_KIND[row.payloadProfile];
  if (!profileKind) return null;
  const payload = isRecord(row.payload) ? row.payload : {};
  let kind: BroughtInKind = profileKind;
  let raw: string | null;
  let sourceName: string | null = null;
  switch (profileKind) {
    case 'preference':
      raw = typeof payload.value === 'number' || typeof payload.value === 'boolean' ? String(payload.value) : firstString(payload.value);
      if (raw !== null && nonEmpty(row.preferenceKey)) raw = `${row.preferenceKey}：${raw}`;
      break;
    case 'memory':
      raw = firstString(payload.fact);
      break;
    case 'persona':
      if (payload.factKind === 'goal') kind = 'goal';
      raw = firstString(payload.instructions, payload.name);
      sourceName = firstString(payload.filename, payload.name);
      break;
    case 'conversation':
      raw = firstString(payload.excerpt);
      sourceName = firstString(payload.title);
      break;
    case 'knowledge':
      raw = firstString(payload.body);
      sourceName = firstString(payload.title, payload.citation);
      break;
    default:
      raw = firstString(payload.description, payload.name);
      sourceName = firstString(payload.name);
  }
  if (raw === null) return null;
  const line = oneLine(raw);
  return { canonicalId: row.canonicalId, kind, text: line.text, truncated: line.truncated, sourceName, createdAt: row.createdAt };
}

/** canonicalId → the bring that wrote it, from committed receipts' verified read-back (a later bring wins). */
export function batchesFromReceipts(entries: ReadonlyArray<{ jobId: string; receipt: unknown }>): Map<string, BroughtInBatch> {
  const out = new Map<string, BroughtInBatch>();
  const ordered = [...entries].sort((a, b) => issuedAt(a.receipt).localeCompare(issuedAt(b.receipt)));
  for (const { jobId, receipt } of ordered) {
    if (!isRecord(receipt) || receipt.terminalState !== 'committed') continue;
    const document = isRecord(receipt.receipt) ? receipt.receipt : null;
    if (!document || document.state !== 'committed' || !nonEmpty(document.receiptId)) continue;
    const readBack = Array.isArray(receipt.authoritativeReadBack) ? receipt.authoritativeReadBack : [];
    const ids = new Set<string>();
    for (const row of readBack) {
      if (isRecord(row) && row.readBackStatus === 'verified' && nonEmpty(row.canonicalId)) ids.add(row.canonicalId);
    }
    if (ids.size === 0) continue;
    const batch: BroughtInBatch = { jobId, receiptId: document.receiptId, itemCount: ids.size, broughtAt: typeof document.issuedAt === 'string' ? document.issuedAt : null };
    for (const id of ids) out.set(id, batch);
  }
  return out;
}
function issuedAt(receipt: unknown): string {
  return isRecord(receipt) && isRecord(receipt.receipt) && typeof receipt.receipt.issuedAt === 'string' ? receipt.receipt.issuedAt : '';
}

export function createBroughtInClient(deps: BroughtInDeps): BroughtInClient {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const auth = (): Record<string, string> => {
    const token = deps.token();
    if (!token) throw new BroughtInError('no_session');
    return { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' };
  };
  const send = async (
    method: 'GET' | 'POST',
    path: string,
    options: { body?: unknown; headers?: Record<string, string>; schema?: string } = {},
  ): Promise<HttpResponseV1> => {
    const headers = {
      ...auth(),
      'Accept-Schema-Version': options.schema ?? AGENT_PORTABILITY_SCHEMA_VERSION,
      'X-Request-Id': `phone-brought:${deps.newKey()}`.slice(0, 80),
      ...(options.headers ?? {}),
    };
    try {
      return await deps.http.request({ method, path: `${base}${path}`, headers, ...(method === 'GET' ? {} : { body: options.body ?? {} }) });
    } catch {
      throw new BroughtInError('unavailable');
    }
  };
  const continuity = String(WEB_FIRST_AI_CONTINUITY_SCHEMA_VERSION);
  const jobPath = (jobId: string, rest = '') => `${BROUGHT_IN_PATHS.jobs}/${encodeURIComponent(jobId)}${rest}`;
  const ok = (response: HttpResponseV1) => response.status >= 200 && response.status < 300;

  /** Which bring wrote which item. `null`: the feed or every receipt could not be read. */
  const readBatches = async (): Promise<Map<string, BroughtInBatch> | null> => {
    const tasks = await send('GET', BROUGHT_IN_PATHS.tasks).catch(() => null);
    if (!tasks || !ok(tasks)) return null;
    const feed = dataOf(tasks.body);
    const rows = isRecord(feed) && Array.isArray(feed.tasks) ? feed.tasks : null;
    if (!rows) return null;
    const compensable = rows
      .filter(isRecord)
      .filter((task) => task.kind === 'import' && task.nextAction === 'compensate' && nonEmpty(task.jobRef) && nonEmpty(task.receiptRef))
      .slice(0, BROUGHT_IN_RECEIPT_LIMIT);
    const entries: { jobId: string; receipt: unknown }[] = [];
    let failed = 0;
    for (const task of compensable) {
      const jobId = task.jobRef as string;
      const response = await send('GET', jobPath(jobId, '/receipt')).catch(() => null);
      if (!response || !ok(response)) {
        failed += 1;
        continue;
      }
      const receipt = dataOf(response.body);
      // The receipt the feed points at, and no other.
      if (isRecord(receipt) && isRecord(receipt.receipt) && receipt.receipt.receiptId === task.receiptRef) entries.push({ jobId, receipt });
      else failed += 1;
    }
    if (compensable.length > 0 && entries.length === 0 && failed > 0) return null;
    return batchesFromReceipts(entries);
  };

  return {
    async list() {
      const journeyResponse = await send('GET', BROUGHT_IN_PATHS.journey, { schema: continuity });
      if (journeyResponse.status === 401 || journeyResponse.status === 403) throw new BroughtInError('no_session');
      if (journeyResponse.status === 404 || journeyResponse.status === 503) return { status: 'closed' };
      if (!ok(journeyResponse)) throw new BroughtInError('unavailable', codeOf(journeyResponse.body));
      const journey = dataOf(journeyResponse.body);
      if (!isRecord(journey) || !isRecord(journey.owner) || !isRecord(journey.agent) || !isRecord(journey.capabilities)) return { status: 'unreadable' };
      if (journey.agent.state === 'not_configured') return { status: 'no_agent' };
      const agent = journey.agent.state === 'available' && isRecord(journey.agent.data) ? journey.agent.data : null;
      if (!agent || !nonEmpty(agent.agentAccountId)) return { status: 'closed' };
      const continueCapability = journey.capabilities.continue_approved_context;
      if (!isRecord(continueCapability) || continueCapability.state !== 'available') return { status: 'closed' };

      const contextResponse = await send('GET', BROUGHT_IN_PATHS.approvedContext, { schema: continuity });
      if (contextResponse.status === 401 || contextResponse.status === 403) throw new BroughtInError('no_session');
      if (contextResponse.status === 404 || contextResponse.status === 503) return { status: 'closed' };
      if (!ok(contextResponse)) throw new BroughtInError('unavailable', codeOf(contextResponse.body));
      const projection = dataOf(contextResponse.body);
      // Only this owner's context, for this owner's primary Agent, in this environment.
      if (
        !isRecord(projection) ||
        !isRecord(projection.owner) ||
        !nonEmpty(journey.owner.principalRef) ||
        projection.owner.principalRef !== journey.owner.principalRef ||
        !nonEmpty(journey.environment) ||
        projection.environment !== journey.environment ||
        !isRecord(projection.agent) ||
        projection.agent.state !== 'available' ||
        !isRecord(projection.agent.data) ||
        projection.agent.data.agentAccountId !== agent.agentAccountId ||
        !isRecord(projection.context)
      ) {
        return { status: 'unreadable' };
      }
      const context = projection.context;
      if (context.state !== 'available' || !isRecord(context.data)) {
        return { status: 'ready', agentAccountId: agent.agentAccountId, items: [], truncated: false, removable: false, batchesUnreadable: false };
      }
      const rows = Array.isArray(context.data.items) ? context.data.items : [];
      const shown = rows.map(broughtInItemOf).filter((item): item is Omit<BroughtInItem, 'batch'> => item !== null);
      const removableHere = context.data.mutability === 'revoke_via_compensation';
      const bring = journey.capabilities.bring_import_generic_archive;
      const canUndo = removableHere && isRecord(bring) && bring.state === 'available' && shown.length > 0;
      const batches = canUndo ? await readBatches() : new Map<string, BroughtInBatch>();
      return {
        status: 'ready',
        agentAccountId: agent.agentAccountId,
        items: shown
          .map((item) => ({ ...item, batch: batches?.get(item.canonicalId) ?? null }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        truncated: context.data.truncated === true || shown.length < rows.length,
        removable: canUndo,
        batchesUnreadable: canUndo && batches === null,
      };
    },

    async remove(agentAccountId, batch) {
      const fail = (response: HttpResponseV1): never => {
        const code = codeOf(response.body);
        if (response.status === 401 || response.status === 403) throw new BroughtInError('no_session', code);
        if (response.status === 404) throw new BroughtInError('not_found', code);
        if (response.status === 409) throw new BroughtInError('changed', code);
        if (response.status === 429) throw new BroughtInError('rate_limited', code);
        throw new BroughtInError('unavailable', code);
      };
      // 1. A live grant for this Agent (the web's resume path asks for one too).
      const consent = await send('GET', BROUGHT_IN_PATHS.consent, { schema: continuity });
      if (!ok(consent)) fail(consent);
      const grantResponse = await send('POST', BROUGHT_IN_PATHS.grants, {
        schema: continuity,
        headers: { 'Idempotency-Key': `phone-brought:grant:${deps.newKey()}`.slice(0, 120) },
      });
      if (!ok(grantResponse)) fail(grantResponse);
      const grant = dataOf(grantResponse.body);
      if (!isRecord(grant) || !nonEmpty(grant.authorizationEvidenceRef) || grant.agentAccountId !== agentAccountId) throw new BroughtInError('unreadable', 'grant');
      // 2. The job version right now: undo is a compare-and-set on it.
      const jobResponse = await send('GET', jobPath(batch.jobId));
      if (!ok(jobResponse)) fail(jobResponse);
      const jobBody = dataOf(jobResponse.body);
      const job = isRecord(jobBody) && isRecord(jobBody.job) ? jobBody.job : jobBody;
      if (!isRecord(job) || job.jobId !== batch.jobId || typeof job.stateVersion !== 'number') throw new BroughtInError('unreadable', 'job');
      // 3. The receipt-bound undo.
      const response = await send('POST', jobPath(batch.jobId, `/receipts/${encodeURIComponent(batch.receiptId)}/compensate`), {
        headers: { 'Idempotency-Key': `phone-brought:undo:${deps.newKey()}`.slice(0, 120) },
        body: {
          schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION,
          confirm: true,
          receiptRef: batch.receiptId,
          expectedJobVersion: job.stateVersion,
          targetAgentAccountId: agentAccountId,
          authorizationEvidenceRef: grant.authorizationEvidenceRef,
        },
      });
      if (!ok(response)) fail(response);
      const result = dataOf(response.body);
      if (!isRecord(result) || result.receiptRef !== batch.receiptId || (result.outcome !== 'removal_proven' && result.outcome !== 'removal_unproven')) {
        throw new BroughtInError('unreadable', 'compensation');
      }
      if (result.outcome !== 'removal_proven' || result.removalProven !== true) throw new BroughtInError('unproven', typeof result.reasonCode === 'string' ? result.reasonCode : undefined);
      const readBack = isRecord(result.readBack) && typeof result.readBack.compensatedCount === 'number' ? result.readBack.compensatedCount : batch.itemCount;
      return { removed: readBack };
    },
  };
}

// ── Words ────────────────────────────────────────────────────────────────────────

export type BroughtInWords = { zh: string; en: string };

export const BROUGHT_IN_KIND_COPY: Readonly<Record<BroughtInKind, BroughtInWords>> = {
  preference: { zh: '偏好', en: 'Preference' },
  memory: { zh: '记忆', en: 'Memory' },
  persona: { zh: '人设', en: 'Persona' },
  goal: { zh: '目标', en: 'Goal' },
  conversation: { zh: '对话', en: 'Conversation' },
  knowledge: { zh: '资料', en: 'Knowledge' },
  skill: { zh: '技能', en: 'Skill' },
  workflow: { zh: '工作流', en: 'Workflow' },
};

export const BROUGHT_IN_REMOVE_FAILURE_COPY: Readonly<Record<BroughtInRemoveFailure, BroughtInWords>> = {
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
  not_found: { zh: '找不到这次带入，可能已经撤回了。下拉刷新再看。', en: 'That bring is gone, maybe already undone. Pull to refresh.' },
  changed: { zh: '这次带入刚刚有了变化，什么都没删。下拉刷新后再试。', en: 'That bring just changed, so nothing was removed. Pull to refresh and try again.' },
  rate_limited: { zh: '点得太快了，请等一分钟再试。', en: 'Too fast. Wait a minute and try again.' },
  unproven: { zh: '撤回做了，但没能逐条确认都删掉了。请到网页「带入与备份」里看这次的回执。', en: 'The undo ran, but it could not confirm every item is gone. See this bring’s receipt on the web page Bring in & backup.' },
  unavailable: { zh: '现在连不上，什么都没删。请稍后再试。', en: 'Cannot reach the server right now. Nothing was removed. Try again later.' },
  unreadable: { zh: '服务器的回答读不出来，没有当作已删除。下拉刷新再看。', en: 'The server’s answer could not be read, so it is not treated as removed. Pull to refresh.' },
};

export const BROUGHT_IN_COPY = {
  tab: { zh: '带进来的', en: 'Brought in' },
  banner: {
    zh: '这些是你从别的 AI 带进来、写进主 Agent 的内容。删一条，会撤回写入它的那一次带入。',
    en: 'What you brought in from other AI apps, written into your primary Agent. Removing one undoes the bring that wrote it.',
  },
  empty: { zh: '还没有带进来的内容。到「我的 → 带入与备份」里粘贴就能带进来。', en: 'Nothing brought in yet. Paste some under Me → Bring in & backup.' },
  closed: { zh: '这个账号现在还看不到带进来的内容，可以到网页「带入与备份」里看。', en: 'Brought-in content is not open for this account yet. See it on the web page Bring in & backup.' },
  noAgent: { zh: '你还没有主 Agent，所以还没有带进来的内容。', en: 'You have no primary Agent yet, so nothing has been brought in.' },
  unreadable: { zh: '服务器的回答对不上你的账号或主 Agent，这次什么都不显示。下拉刷新再看。', en: 'The answer did not match your account or primary Agent, so nothing is shown. Pull to refresh.' },
  failed: { zh: '现在读不到带进来的内容，请稍后下拉刷新。', en: 'Cannot read what was brought in right now. Pull to refresh later.' },
  truncated: { zh: '只列出了一部分，其余的到网页「带入与备份」里看。', en: 'Only part of it is listed. See the rest on the web page Bring in & backup.' },
  batchesUnreadable: { zh: '这次没读到带入记录，所以条目旁没有删除。下拉刷新再试，或者到网页上撤回。', en: 'The bring history could not be read, so items have no remove button. Pull to refresh, or undo on the web.' },
  noBatch: { zh: '这条找不到是哪次带入写的，手机上删不了，到网页上撤回。', en: 'Which bring wrote this cannot be found, so it cannot be removed here. Undo it on the web.' },
  from: (batch: BroughtInBatch | null, when: string): BroughtInWords =>
    batch && batch.itemCount > 1
      ? { zh: `${when} 带进来的（那次共 ${batch.itemCount} 条）`, en: `Brought in ${when} (${batch.itemCount} items that time)` }
      : { zh: `${when} 带进来的`, en: `Brought in ${when}` },
  remove: { zh: '删除', en: 'Remove' },
  confirmTitle: { zh: '删除这条？', en: 'Remove this?' },
  confirmBody: (batch: BroughtInBatch): BroughtInWords =>
    batch.itemCount > 1
      ? {
          zh: `会撤回写入它的那次带入，同一次带进来的另外 ${batch.itemCount - 1} 条也会一起删掉。删了以后 Agent 不再记得这些。`,
          en: `This undoes the bring that wrote it, so the other ${batch.itemCount - 1} items from that bring go too. The Agent will no longer remember them.`,
        }
      : { zh: '会撤回写入它的那次带入。删了以后 Agent 不再记得这条。', en: 'This undoes the bring that wrote it. The Agent will no longer remember it.' },
  removed: (count: number): BroughtInWords => ({ zh: `删掉了 ${count} 条。`, en: `${count} removed.` }),
  cancel: { zh: '取消', en: 'Cancel' },
  routingHeading: { zh: '平台的模型能不能用这些', en: 'Can the platform’s models use these' },
  routingOn: {
    zh: '现在：能用。平台提供的模型（额度池）也会用你带进来的内容，受限级的照旧不给。',
    en: 'Now: yes. The platform’s models (the shared pool) use what you brought in too; restricted items still stay out.',
  },
  routingOff: {
    zh: '现在：不能用。只有你自己的 Key 或本机模型能用带进来的内容；平台提供的模型问到会说不知道。',
    en: 'Now: no. Only your own key or a model on your device can use it; the platform’s models will say they do not know.',
  },
  routingAllow: { zh: '让平台的模型也用', en: 'Let them use it' },
  routingStop: { zh: '不让平台的模型用', en: 'Stop them using it' },
  routingFailed: { zh: '没改成，请稍后再试，或者到网页「模型与密钥」里改。', en: 'That did not work. Try again later, or change it under Models & keys on the web.' },
  /** Screen-reader name of a button while it spins (iOS otherwise reads the system's English 「In progress」). */
  working: { zh: '正在处理', en: 'Working' },
} as const;
