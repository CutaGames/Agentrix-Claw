/**
 * 把记忆带过来，在手机上（backlog F-13, lane-friends FR-39, IOS-7 #2, T-20）: paste text, preview, tick, write.
 *
 * The same server flow the web bring-in page runs (`frontend/lib/api/preference-import.api.ts`,
 * `frontend/components/agent-portability/PreferenceImportBeta.tsx`), with its rules:
 *   journey (the owner's primary Agent and the bring-in capability) → the import consent and one grant → create a job →
 *   upload the archive → scan (wait until it passes) → capture → preview → the owner ticks → decision → commit → receipt.
 *
 * Pasted text is split like the web (`official-export-pack.ts` collectTextLines / ArchivePacker.admit): one memory per
 * line, blank and `#` lines dropped, whitespace collapsed, at most 2000 characters each, at most 200 items, and a line that
 * looks like a secret is dropped whole (the same pattern; memoryBringIn.test.ts compares it with the web's, character by
 * character). The items are the shared generic archive v2 (`shared/types/agent-portability-archive-v2.ts`), packed in a
 * stored (uncompressed) zip: the phone has no zip library and the server only takes zip archives.
 *
 * Undo is not on the phone: the web's 带入与备份 page has it (receipt-bound compensation).
 * No React Native import here: the transport, the uploader, the clock and the id source are injected.
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { AGENT_PORTABILITY_SCHEMA_VERSION } from '../../shared/types/agent-portability';
import {
  GENERIC_ARCHIVE_ITEMS_SCHEMA_V2,
  createGenericArchiveItemV2,
  defaultArchiveMetadataV2,
  type GenericArchiveItemV2,
} from '../../shared/types/agent-portability-archive-v2';
import { WEB_FIRST_AI_CONTINUITY_SCHEMA_VERSION } from '../../shared/types/web-first-ai-continuity';
import { PRIMARY_AGENT_SELECTION_SCHEMA_VERSION } from '../../shared/types/identity-ownership';

// ── Splitting pasted text (the web's rules) ─────────────────────────────────────

/** Same as `SECRET_TEXT` in frontend/lib/workbench/official-export-pack.ts (memoryBringIn.test.ts checks they match). */
export const BRING_IN_SECRET_TEXT =
  /(?:\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)\b\s*[:=]\s*\S+|\bBearer\s+[A-Za-z0-9._~+/=-]+=*|\bsk-[A-Za-z0-9_-]{20,}\b)/i;
export const BRING_IN_LIMITS = { items: 200, chars: 2_000 } as const;
/** The namespace the web uses for text pasted from an assistant. */
export const BRING_IN_PASTE_NAMESPACE = 'user.assistant-text';

export interface PastedMemories {
  items: GenericArchiveItemV2[];
  /** Non-empty lines read (before the secret filter and the ceiling). */
  lines: number;
  skippedSecrets: number;
  /** Lines clipped to 2000 characters. */
  clipped: number;
  /** Lines past the 200-item ceiling, left out. */
  overLimit: number;
}

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim();

export function packPastedMemories(text: string): PastedMemories {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  const out: PastedMemories = { items: [], lines: lines.length, skippedSecrets: 0, clipped: 0, overLimit: 0 };
  for (const line of lines) {
    const collapsed = collapse(line);
    if (!collapsed) continue;
    if (out.items.length >= BRING_IN_LIMITS.items) {
      out.overLimit += 1;
      continue;
    }
    const value = collapsed.length <= BRING_IN_LIMITS.chars ? collapsed : collapsed.slice(0, BRING_IN_LIMITS.chars);
    if (BRING_IN_SECRET_TEXT.test(value)) {
      out.skippedSecrets += 1;
      continue;
    }
    if (value.length < collapsed.length) out.clipped += 1;
    out.items.push(
      createGenericArchiveItemV2({
        itemType: 'memory',
        sourceRef: { namespace: BRING_IN_PASTE_NAMESPACE, objectType: 'memory', id: `memory-${String(out.items.length + 1).padStart(4, '0')}` },
        payload: { content: value },
        ...defaultArchiveMetadataV2('memory'),
      } as Omit<GenericArchiveItemV2, 'sourceDigest'>),
    );
  }
  return out;
}

// ── A stored zip ─────────────────────────────────────────────────────────────────

let CRC_TABLE: Uint32Array | null = null;

export function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return Uint8Array.from(out);
}

/** One-or-more files, no compression (method 0), fixed 1980-01-01 time, UTF-8 names. */
export function storedZip(files: readonly { name: string; bytes: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (view: DataView, at: number, value: number) => view.setUint16(at, value, true);
  const u32 = (view: DataView, at: number, value: number) => view.setUint32(at, value >>> 0, true);
  for (const file of files) {
    const name = utf8(file.name);
    const crc = crc32(file.bytes);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    u32(lv, 0, 0x04034b50);
    u16(lv, 4, 20);
    u16(lv, 6, 0x0800);
    u16(lv, 8, 0);
    u16(lv, 10, 0);
    u16(lv, 12, 0x21);
    u32(lv, 14, crc);
    u32(lv, 18, file.bytes.length);
    u32(lv, 22, file.bytes.length);
    u16(lv, 26, name.length);
    u16(lv, 28, 0);
    local.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const cv = new DataView(entry.buffer);
    u32(cv, 0, 0x02014b50);
    u16(cv, 4, 20);
    u16(cv, 6, 20);
    u16(cv, 8, 0x0800);
    u16(cv, 10, 0);
    u16(cv, 12, 0);
    u16(cv, 14, 0x21);
    u32(cv, 16, crc);
    u32(cv, 20, file.bytes.length);
    u32(cv, 24, file.bytes.length);
    u16(cv, 28, name.length);
    u32(cv, 42, offset);
    entry.set(name, 46);
    parts.push(local, file.bytes);
    central.push(entry);
    offset += local.length + file.bytes.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  u32(ev, 0, 0x06054b50);
  u16(ev, 8, files.length);
  u16(ev, 10, files.length);
  u32(ev, 12, centralSize);
  u32(ev, 16, offset);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The archive the server takes: `items.json` (generic archive v2) in a zip. */
export function bringInArchive(items: readonly GenericArchiveItemV2[]): Uint8Array {
  return storedZip([{ name: 'items.json', bytes: utf8(JSON.stringify({ schemaVersion: GENERIC_ARCHIVE_ITEMS_SCHEMA_V2, items })) }]);
}

// ── The server flow ──────────────────────────────────────────────────────────────

export const BRING_IN_PATHS = {
  journey: '/v1/continuity/journey',
  /** T-20 (C-119): picking the primary Agent on the phone, the same two routes the web's picker uses (`primary-agent-client.ts`). */
  primaryAgent: '/v1/identity-governance/primary-agent',
  agents: '/agent-accounts?page=1&limit=100',
  consent: '/v1/continuity/import-authority/consent',
  grants: '/v1/continuity/import-authority/grants',
  jobs: '/v1/agent-portability/import-jobs',
} as const;

export type BringInFailure =
  | 'no_session'
  /** The owner has no primary Agent yet (no Agent, or none picked as primary). */
  | 'no_agent'
  /** The bring-in is not open for this account (capability not available, no primary Agent, a 404). */
  | 'not_open'
  /** Nothing to bring: no line survived the rules, or the server found no writable item. */
  | 'nothing'
  /** The scan refused the archive. */
  | 'rejected'
  /** The scan did not finish in time; the job stays on the web's page to continue. */
  | 'scan_timeout'
  | 'rate_limited'
  /** Written, but the receipt did not verify every item: the web page shows what happened. */
  | 'needs_web'
  | 'unavailable'
  | 'unreadable';

export class BringInError extends Error {
  constructor(readonly failure: BringInFailure, readonly code?: string) {
    super(`memory bring-in: ${failure}${code ? ` (${code})` : ''}`);
    this.name = 'BringInError';
  }
}

export interface BringInPreviewItem {
  planItemId: string;
  /** One line, at most 240 characters (the server's preview). */
  text: string;
  truncated: boolean;
  /** The same text is already among this paste's items. */
  duplicate: boolean;
}

export interface BringInDraft {
  jobId: string;
  stateVersion: number;
  agentAccountId: string;
  authorizationEvidenceRef: string;
  planId: string;
  planInputDigest: string;
  /** Every plan item; ones the owner did not tick are sent as `reject`. */
  planItemIds: string[];
  /** Memories the owner can tick, in the server's order. */
  memories: BringInPreviewItem[];
  /** Items recognised but not writable yet (they are neither written nor failed). */
  unavailable: number;
  /** From splitting the paste on the phone. */
  pasted: Omit<PastedMemories, 'items'> & { kept: number };
}

export interface BringInWritten {
  /** Items the receipt verified as written. */
  written: number;
  jobId: string;
}

export interface MemoryBringInDeps {
  http: HttpTransportV1;
  /** Binary POST for the archive. Must not throw for non-2xx. */
  upload: (input: { path: string; headers: Record<string, string>; bytes: Uint8Array }) => Promise<HttpResponseV1>;
  baseUrl: string;
  token: () => string | null | undefined;
  newKey: () => string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** How long to wait for the scan. */
  scanWaitMs?: number;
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
function failureOf(status: number): BringInFailure {
  if (status === 401 || status === 403) return 'no_session';
  if (status === 404 || status === 503) return 'not_open';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}
function job(value: unknown): { jobId: string; state: string; stateVersion: number } {
  const root = isRecord(value) && isRecord(value.job) ? value.job : value;
  if (!isRecord(root) || typeof root.jobId !== 'string' || typeof root.state !== 'string' || typeof root.stateVersion !== 'number') {
    throw new BringInError('unreadable', 'job');
  }
  return { jobId: root.jobId, state: root.state, stateVersion: root.stateVersion };
}

/** An archive ready to upload (a zip), and how the phone split it when it came from text. */
export interface BringInArchiveInput {
  archive: Uint8Array;
  counts: (Omit<PastedMemories, 'items'> & { kept: number }) | null;
}

/** T-20 (C-119): the owner has Agents but none picked as primary; the memory needs one. */
export interface BringInPrimaryChoice {
  /** The owner's active Agents, oldest first. */
  agents: { agentAccountId: string; name: string }[];
  /** What the selection must carry: the server's last selection epoch, version 0 (nothing selected now). */
  fence: { expectedSelectionEpoch: string; expectedVersion: number };
}

export interface MemoryBringInClient {
  /** Only when no primary Agent is picked yet: the Agents to pick from. `null` when one is already picked. */
  primaryChoices(): Promise<BringInPrimaryChoice | null>;
  /** Picks the primary Agent (the owner's tap), as the web's picker does. Writes nothing to any Agent's memory. */
  choosePrimary(choice: BringInPrimaryChoice, agentAccountId: string): Promise<void>;
  /** Everything up to the preview. Nothing is written to the Agent. */
  prepare(text: string): Promise<BringInDraft>;
  /**
   * O-16 #6 (1.5.4): the same steps for an archive built from a file picked on the phone (memoryBringInFile.ts).
   * `counts` is the line split when the file was text; `null` for an export archive sent as it is.
   */
  prepareArchive(input: BringInArchiveInput): Promise<BringInDraft>;
  /** Writes the ticked memories, then reads the receipt. */
  write(draft: BringInDraft, accepted: readonly string[]): Promise<BringInWritten>;
}

export function createMemoryBringInClient(deps: MemoryBringInDeps): MemoryBringInClient {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? Date.now;
  const scanWaitMs = deps.scanWaitMs ?? 120_000;
  const auth = (): Record<string, string> => {
    const token = deps.token();
    if (!token) throw new BringInError('no_session');
    return { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' };
  };
  const call = async (
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    options: { body?: unknown; headers?: Record<string, string>; expected?: readonly number[]; schema?: string } = {},
  ): Promise<unknown> => {
    const headers = { ...auth(), 'Accept-Schema-Version': options.schema ?? AGENT_PORTABILITY_SCHEMA_VERSION, ...(options.headers ?? {}) };
    let response: HttpResponseV1;
    try {
      response = await deps.http.request({ method, path: `${base}${path}`, headers, ...(method === 'GET' ? {} : { body: options.body ?? {} }) });
    } catch {
      throw new BringInError('unavailable');
    }
    const expected = options.expected ?? [200, 201];
    if (!expected.includes(response.status)) throw new BringInError(failureOf(response.status), codeOf(response.body));
    return dataOf(response.body);
  };
  const key = (action: string) => ({ 'Idempotency-Key': `phone-bring:${action}:${deps.newKey()}`.slice(0, 160), 'X-Request-Id': `phone-bring:${deps.newKey()}`.slice(0, 80) });
  const jobPath = (jobId: string, rest = '') => `${BRING_IN_PATHS.jobs}/${encodeURIComponent(jobId)}${rest}`;

  const client: Omit<MemoryBringInClient, 'write'> = {
    async primaryChoices() {
      const primary = String(PRIMARY_AGENT_SELECTION_SCHEMA_VERSION);
      const resolution = await call('GET', BRING_IN_PATHS.primaryAgent, { schema: primary });
      if (!isRecord(resolution) || resolution.status !== 'missing') return null;
      const epoch = resolution.lastSelectionEpoch;
      if (typeof epoch !== 'string' || !/^(0|[1-9][0-9]*)$/.test(epoch)) throw new BringInError('unreadable', 'primary_resolution');
      const listed = await call('GET', BRING_IN_PATHS.agents, { schema: primary });
      const rows = Array.isArray(listed) ? listed : isRecord(listed) && Array.isArray(listed.items) ? listed.items : [];
      const agents = rows
        .filter(isRecord)
        .filter((row) => row.status === 'active' && typeof row.id === 'string' && row.id.length > 0)
        .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
        .map((row) => ({ agentAccountId: row.id as string, name: typeof row.name === 'string' ? row.name.trim() : '' }));
      return { agents, fence: { expectedSelectionEpoch: epoch, expectedVersion: 0 } };
    },

    async choosePrimary(choice, agentAccountId) {
      if (!choice.agents.some((agent) => agent.agentAccountId === agentAccountId)) throw new BringInError('unreadable', 'primary_choice');
      const selection = await call('PUT', BRING_IN_PATHS.primaryAgent, {
        schema: String(PRIMARY_AGENT_SELECTION_SCHEMA_VERSION),
        body: {
          agentAccountId,
          ...choice.fence,
          idempotencyKey: `primary-agent:user:${deps.newKey()}`.slice(0, 160),
          reasonCode: 'user_selected_primary_agent',
        },
      });
      if (!isRecord(selection) || selection.status !== 'active' || selection.agentAccountId !== agentAccountId) throw new BringInError('unreadable', 'primary_selection');
    },

    async prepare(text) {
      const pasted = packPastedMemories(text);
      if (pasted.items.length === 0) throw new BringInError('nothing', 'no_lines');
      const { items: _pastedItems, ...counts } = pasted;
      return prepareFrom({ archive: bringInArchive(pasted.items), counts: { ...counts, kept: pasted.items.length } });
    },

    prepareArchive(input) {
      return prepareFrom(input);
    },
  };

  async function prepareFrom(input: BringInArchiveInput): Promise<BringInDraft> {
      if (input.archive.length === 0) throw new BringInError('nothing', 'empty_archive');
      const continuity = String(WEB_FIRST_AI_CONTINUITY_SCHEMA_VERSION);

      // 1. Which Agent, and is bring-in open.
      const journey = await call('GET', BRING_IN_PATHS.journey, { schema: continuity });
      const agent = isRecord(journey) && isRecord(journey.agent) ? journey.agent : null;
      const capability = isRecord(journey) && isRecord(journey.capabilities) ? journey.capabilities.bring_import_generic_archive : null;
      const agentAccountId = agent && agent.state === 'available' && isRecord(agent.data) && typeof agent.data.agentAccountId === 'string' ? agent.data.agentAccountId : null;
      if (!agentAccountId) throw new BringInError(agent && agent.state === 'not_configured' ? 'no_agent' : 'not_open', 'no_primary_agent');
      if (!isRecord(capability) || capability.state !== 'available') throw new BringInError('not_open', 'capability_unavailable');

      // 2. The owner's write authorization for this import.
      await call('GET', BRING_IN_PATHS.consent, { schema: continuity });
      const grant = await call('POST', BRING_IN_PATHS.grants, { schema: continuity, headers: key('grant') });
      const authorizationEvidenceRef = isRecord(grant) && typeof grant.authorizationEvidenceRef === 'string' ? grant.authorizationEvidenceRef : null;
      if (!authorizationEvidenceRef || (isRecord(grant) && grant.agentAccountId !== agentAccountId)) throw new BringInError('unreadable', 'grant');

      // 3. Create, upload, scan.
      let current = job(
        await call('POST', BRING_IN_PATHS.jobs, {
          headers: key('create'),
          body: { schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION, sourceType: 'generic_archive', itemType: 'preference', targetAgentAccountId: agentAccountId, authorizationEvidenceRef },
        }),
      );
      const archive = input.archive;
      let uploaded: HttpResponseV1;
      try {
        uploaded = await deps.upload({
          path: `${base}${jobPath(current.jobId, '/archive')}`,
          headers: {
            ...auth(),
            'Accept-Schema-Version': AGENT_PORTABILITY_SCHEMA_VERSION,
            ...key('upload'),
            'Content-Type': 'application/octet-stream',
            'X-Archive-Media-Type': 'application/zip',
            'X-Import-Job-Version': String(current.stateVersion),
          },
          bytes: archive,
        });
      } catch {
        throw new BringInError('unavailable', 'upload');
      }
      if (uploaded.status < 200 || uploaded.status >= 300) throw new BringInError(failureOf(uploaded.status), codeOf(uploaded.body));
      const staged = dataOf(uploaded.body);
      current = job(staged);
      const artifactId = isRecord(staged) && isRecord(staged.archiveRef) && typeof staged.archiveRef.id === 'string' ? staged.archiveRef.id : null;
      if (!artifactId) throw new BringInError('unreadable', 'archive_ref');
      await call('POST', jobPath(current.jobId, `/archives/${encodeURIComponent(artifactId)}/scan`), {
        headers: { ...key('scan'), 'X-Import-Job-Version': String(current.stateVersion) },
        expected: [202],
      });
      const deadline = now() + scanWaitMs;
      for (;;) {
        const status = await call('GET', jobPath(current.jobId, `/archives/${encodeURIComponent(artifactId)}/scan`));
        current = job(status);
        const scan = isRecord(status) && isRecord(status.scan) ? status.scan : null;
        if (scan && !(scan.status === 'passed' && scan.decision === 'allow')) throw new BringInError('rejected', typeof scan.reasonCode === 'string' ? scan.reasonCode : undefined);
        if (scan && current.state === 'normalized') break;
        if (now() >= deadline) throw new BringInError('scan_timeout');
        await sleep(1_000);
      }

      // 4. Read out the items, then the preview.
      await call('POST', jobPath(current.jobId, `/archives/${encodeURIComponent(artifactId)}/capture`), {
        headers: key('capture'),
        body: { schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION, expectedJobVersion: current.stateVersion },
      });
      current = job(await call('GET', jobPath(current.jobId)));
      const preview = await call('POST', jobPath(current.jobId, '/preview'), {
        headers: key('preview'),
        body: { schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION, expectedJobVersion: current.stateVersion, targetAgentAccountId: agentAccountId, authorizationEvidenceRef },
      });
      if (!isRecord(preview)) throw new BringInError('unreadable', 'preview');
      if (preview.reasonCode === 'preference_import_no_supported_items') throw new BringInError('nothing', 'no_supported_items');
      const plan = isRecord(preview.plan) ? preview.plan : null;
      const target = isRecord(preview.target) ? preview.target : null;
      if (preview.outcome !== 'preview' || !plan || !Array.isArray(plan.items) || typeof plan.planId !== 'string' || !isRecord(plan.inputDigest) || typeof plan.inputDigest.value !== 'string') {
        throw new BringInError('rejected', typeof preview.reasonCode === 'string' ? preview.reasonCode : 'preview_rejected');
      }
      if (!target || target.agentAccountId !== agentAccountId) throw new BringInError('unreadable', 'preview_target');
      const planItemIds = plan.items.filter(isRecord).map((item) => item.planItemId).filter((id): id is string => typeof id === 'string');
      const memories = (Array.isArray(preview.memoryPreviews) ? preview.memoryPreviews : []).filter(isRecord).flatMap((row) =>
        typeof row.planItemId === 'string' && planItemIds.includes(row.planItemId) && typeof row.factPreview === 'string'
          ? [{ planItemId: row.planItemId, text: row.factPreview, truncated: row.factTruncated === true, duplicate: typeof row.duplicateOfCaptureItemId === 'string' }]
          : [],
      );
      if (memories.length === 0) throw new BringInError('nothing', 'no_memory_items');
      const counts = input.counts ?? { lines: memories.length, skippedSecrets: 0, clipped: 0, overLimit: 0, kept: memories.length };
      return {
        jobId: current.jobId,
        stateVersion: current.stateVersion,
        agentAccountId,
        authorizationEvidenceRef,
        planId: plan.planId,
        planInputDigest: plan.inputDigest.value,
        planItemIds,
        memories,
        unavailable: Array.isArray(preview.unavailableItems) ? preview.unavailableItems.length : 0,
        pasted: counts,
      };
  }

  return {
    ...client,
    async write(draft, accepted) {
      const chosen = new Set(accepted.filter((id) => draft.memories.some((memory) => memory.planItemId === id)));
      if (chosen.size === 0) throw new BringInError('nothing', 'nothing_ticked');
      const decision = await call('POST', jobPath(draft.jobId, '/decision'), {
        body: {
          schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION,
          planId: draft.planId,
          planInputDigest: draft.planInputDigest,
          decisions: draft.planItemIds.map((planItemId) => ({ planItemId, action: chosen.has(planItemId) ? 'accept' : 'reject' })),
        },
      });
      const decisionId = isRecord(decision) && isRecord(decision.decision) && typeof decision.decision.decisionId === 'string' ? decision.decision.decisionId : null;
      if (!decisionId) throw new BringInError('unreadable', 'decision');
      const current = job(await call('GET', jobPath(draft.jobId)));
      const committed = await call('POST', jobPath(draft.jobId, '/commit'), {
        headers: key('commit'),
        body: {
          schemaVersion: AGENT_PORTABILITY_SCHEMA_VERSION,
          expectedJobVersion: current.stateVersion,
          targetAgentAccountId: draft.agentAccountId,
          authorizationEvidenceRef: draft.authorizationEvidenceRef,
          decisionId,
        },
        expected: [200, 201, 202],
      });
      if (!isRecord(committed) || committed.terminalState !== 'committed') throw new BringInError('needs_web', isRecord(committed) && typeof committed.terminalState === 'string' ? committed.terminalState : 'commit');
      const receipt = await call('GET', jobPath(draft.jobId, '/receipt'));
      const readBack = isRecord(receipt) && Array.isArray(receipt.authoritativeReadBack) ? receipt.authoritativeReadBack.filter(isRecord) : [];
      const document = isRecord(receipt) && isRecord(receipt.receipt) ? receipt.receipt : null;
      const verified = readBack.filter((row) => row.readBackStatus === 'verified' && typeof row.planItemId === 'string' && chosen.has(row.planItemId));
      if (!isRecord(receipt) || receipt.terminalState !== 'committed' || !document || document.state !== 'committed' || verified.length !== chosen.size || readBack.length !== chosen.size) {
        throw new BringInError('needs_web', 'receipt');
      }
      return { written: verified.length, jobId: draft.jobId };
    },
  };
}

// ── Words ────────────────────────────────────────────────────────────────────────

export type BringInWords = { zh: string; en: string };

export const BRING_IN_FAILURE_COPY: Readonly<Record<BringInFailure, BringInWords>> = {
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
  no_agent: { zh: '你还没有主 Agent，记忆没有地方放。先建一个 Agent（或者在网页上选好主 Agent），再来带入。', en: 'You have no primary Agent yet, so there is nowhere to put the memory. Create an Agent (or pick your primary Agent on the web) first.' },
  not_open: { zh: '这个账号现在还不能在手机上带入记忆，可以到网页上试试。', en: 'Bringing memory in on the phone is not open for this account yet. Try it on the web.' },
  nothing: { zh: '没有能带进来的内容：每一行是一条记忆，空行和 # 开头的行不算，像密钥的行会被丢掉。', en: 'Nothing to bring in: one memory per line; blank lines and lines starting with # are skipped, and lines that look like secrets are dropped.' },
  rejected: { zh: '安全检查没有通过，这次什么都没写。', en: 'The safety check did not pass. Nothing was written.' },
  scan_timeout: { zh: '安全检查还没做完。稍后到网页「带入与备份」里接着做。', en: 'The safety check has not finished. Continue later on the web page Bring in & backup.' },
  rate_limited: { zh: '点得太快了，请等一分钟再试。', en: 'Too fast. Wait a minute and try again.' },
  needs_web: { zh: '写入的结果没能逐条核对。请到网页「带入与备份」里看这一次的回执。', en: 'The result could not be checked item by item. See this import’s receipt on the web page Bring in & backup.' },
  unavailable: { zh: '现在连不上，请稍后再试。', en: 'Cannot reach the server right now. Try again later.' },
  unreadable: { zh: '服务器的回答读不出来，这次没有写入。', en: 'The server’s answer could not be read. Nothing was written.' },
};

export function bringInPastedWords(draft: Pick<BringInDraft, 'pasted' | 'unavailable'>): BringInWords {
  const parts: BringInWords[] = [{ zh: `读到 ${draft.pasted.kept} 条`, en: `${draft.pasted.kept} read` }];
  if (draft.pasted.skippedSecrets > 0) parts.push({ zh: `${draft.pasted.skippedSecrets} 条像密钥，已丢掉`, en: `${draft.pasted.skippedSecrets} looked like secrets and were dropped` });
  if (draft.pasted.overLimit > 0) parts.push({ zh: `超过 200 条的 ${draft.pasted.overLimit} 条没带上`, en: `${draft.pasted.overLimit} past the first 200 were left out` });
  if (draft.pasted.clipped > 0) parts.push({ zh: `${draft.pasted.clipped} 条太长，只留了前 2000 字`, en: `${draft.pasted.clipped} were cut to 2000 characters` });
  if (draft.unavailable > 0) parts.push({ zh: `${draft.unavailable} 条现在还写不进去`, en: `${draft.unavailable} cannot be written yet` });
  return { zh: `${parts.map((part) => part.zh).join('，')}。`, en: `${parts.map((part) => part.en).join(', ')}.` };
}

/** T-20 (C-119): picking the primary Agent on the card, when the owner has Agents but none picked yet. */
export const BRING_IN_PRIMARY_COPY = {
  heading: { zh: '记忆放进哪个 Agent？', en: 'Which Agent gets the memory?' },
  body: {
    zh: '带进来的记忆写进你的主 Agent。你还没选过主 Agent，从下面选一个；以后可以在网页上换。',
    en: 'Memory you bring in goes into your primary Agent. You have not picked one yet: pick one below. You can change it on the web later.',
  },
  choose: (name: string): BringInWords => (name ? { zh: `放进「${name}」`, en: `Use ${name}` } : { zh: '放进这个 Agent（没起名字）', en: 'Use this Agent (no name)' }),
} as const;

export const BRING_IN_UNDO_COPY: BringInWords = {
  zh: '写进去的记忆可以到网页「带入与备份」里按这一次的回执撤回。手机上不能撤回。',
  en: 'You can undo this import by its receipt on the web page Bring in & backup. Undo is not on the phone.',
};
