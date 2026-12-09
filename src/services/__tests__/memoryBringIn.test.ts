/**
 * F-13 (lane-friends FR-39, IOS-7 #2, T-20): bringing memory in on the phone, pasted text only. The rules are the web's
 * (frontend/lib/workbench/official-export-pack.ts) and the server flow is the web's (frontend/lib/api/preference-import.api.ts).
 * FR-39 also ran this client against staging (account D): preview, then two of three written and verified by the receipt.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { verifyDigest } from '../../../shared/types/trust-loop-primitives';
import {
  BRING_IN_FAILURE_COPY,
  BRING_IN_PRIMARY_COPY,
  BRING_IN_SECRET_TEXT,
  BringInError,
  bringInArchive,
  bringInPastedWords,
  crc32,
  createMemoryBringInClient,
  packPastedMemories,
  storedZip,
  utf8,
} from '../memoryBringIn';

import {
  BRING_IN_FILE_COPY,
  BRING_IN_FILE_EXTENSIONS,
  BRING_IN_FILE_LIMITS,
  BringInFileError,
  bringInFileArchive,
  bringInFileKind,
  bringInPrepareFailure,
  pickBringInFile,
  zipEntryNames,
} from '../memoryBringInFile';
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

/** Reads back a stored zip the way a reader does: end record → central directory → local headers. */
function unzip(bytes: Uint8Array): { name: string; data: string; crcOk: boolean; method: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = Buffer.from(bytes.slice(at + 46, at + 46 + nameLength)).toString('utf8');
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(start, start + size);
    out.push({ name, data: Buffer.from(data).toString('utf8'), crcOk: crc32(data) === crc, method });
    at += 46 + nameLength;
  }
  return out;
}

describe('splitting pasted text, as the web does', () => {
  it('the secret pattern is the web one, character by character', () => {
    const web = read('frontend/lib/workbench/official-export-pack.ts');
    const source = web.match(/const SECRET_TEXT =\n\s+(\/.+\/i);/);
    expect(source?.[1]).toBe(BRING_IN_SECRET_TEXT.toString());
    expect(web).toContain('const MAX_ITEMS = 200;');
    expect(web).toContain('const MAX_VALUE = 2_000;');
    expect(web).toContain("assistant: 'user.assistant-text',");
  });

  it('one memory per line; blank and # lines skipped; whitespace collapsed; a secret line dropped whole', () => {
    const packed = packPastedMemories('# 从 ChatGPT 抄的\n  我不吃   香菜。 \n\nBearer abc.def\n周末一般上午有空。\r\napi_key = x1');
    expect(packed.items.map((item) => (item.payload as { content: string }).content)).toEqual(['我不吃 香菜。', '周末一般上午有空。']);
    expect(packed).toMatchObject({ lines: 4, skippedSecrets: 2, clipped: 0, overLimit: 0 });
    const [first] = packed.items;
    expect(first).toMatchObject({ itemType: 'memory', sourceRef: { namespace: 'user.assistant-text', objectType: 'memory', id: 'memory-0001' }, sensitivity: 'owner', lossiness: 'lossless' });
    // The digest is the shared one, over the payload.
    expect(verifyDigest(first.payload, first.sourceDigest)).toBe(true);
  });

  it('clips to 2000 characters and keeps at most 200 items', () => {
    const long = 'x'.repeat(2100);
    const many = [long, ...Array.from({ length: 205 }, (_, i) => `第 ${i + 1} 条`)].join('\n');
    const packed = packPastedMemories(many);
    expect(packed.items).toHaveLength(200);
    expect((packed.items[0].payload as { content: string }).content).toHaveLength(2000);
    expect(packed).toMatchObject({ lines: 206, clipped: 1, overLimit: 6 });
    expect(bringInPastedWords({ pasted: { lines: 206, skippedSecrets: 1, clipped: 1, overLimit: 6, kept: 200 }, unavailable: 2 }).zh).toBe(
      '读到 200 条，1 条像密钥，已丢掉，超过 200 条的 6 条没带上，1 条太长，只留了前 2000 字，2 条现在还写不进去。',
    );
  });
});

describe('the archive', () => {
  it('is a stored zip a reader can open, with items.json (generic archive v2) inside and a right CRC', () => {
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
    const archive = bringInArchive(packPastedMemories('我喜欢靠窗的位置。').items);
    const [entry, ...rest] = unzip(archive);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ name: 'items.json', crcOk: true, method: 0 });
    const doc = JSON.parse(entry.data);
    expect(doc.schemaVersion).toBe('agentrix.generic-archive-items/2');
    expect(doc.items[0].payload).toEqual({ content: '我喜欢靠窗的位置。' });
    expect(unzip(storedZip([{ name: 'a.txt', bytes: utf8('a') }, { name: '说明.md', bytes: utf8('𝄞') }])).map((e) => [e.name, e.data, e.crcOk])).toEqual([
      ['a.txt', 'a', true],
      ['说明.md', '𝄞', true],
    ]);
  });
});

// ── The server flow, against a fake server that answers like staging did ───────

const AGENT = 'agent-acct-1';
const JOB = 'import_1';
const ARCHIVE = 'archive_1';
type Req = { method: string; path: string; headers?: Record<string, string>; body?: unknown };

function server(overrides: Partial<Record<string, (req: Req) => { status: number; body: unknown }>> = {}) {
  const seen: Req[] = [];
  let version = 1;
  let scanReads = 0;
  const ok = (data: unknown, status = 200) => ({ status, body: { success: true, data } });
  const job = (state: string) => ({ jobId: JOB, state, stateVersion: version });
  const routes: Record<string, (req: Req) => { status: number; body: unknown }> = {
    'GET /v1/continuity/journey': () => ok({ agent: { state: 'available', data: { agentAccountId: AGENT } }, capabilities: { bring_import_generic_archive: { state: 'available' } } }),
    'GET /v1/continuity/import-authority/consent': () => ok({ display: {} }),
    'POST /v1/continuity/import-authority/grants': () => ok({ status: 'issued', authorizationEvidenceRef: 'evidence-1', agentAccountId: AGENT }, 201),
    'POST /v1/agent-portability/import-jobs': () => ok({ job: job('created') }, 201),
    [`POST /v1/agent-portability/import-jobs/${JOB}/archives/${ARCHIVE}/scan`]: () => ok({ queued: true }, 202),
    [`GET /v1/agent-portability/import-jobs/${JOB}/archives/${ARCHIVE}/scan`]: () => {
      scanReads += 1;
      if (scanReads < 2) return ok({ job: job('scanning'), scan: null });
      version = 4;
      return ok({ job: job('normalized'), scan: { status: 'passed', decision: 'allow', reasonCode: 'clean' } });
    },
    [`POST /v1/agent-portability/import-jobs/${JOB}/archives/${ARCHIVE}/capture`]: () => {
      version = 5;
      return ok({ captured: true }, 201);
    },
    [`GET /v1/agent-portability/import-jobs/${JOB}`]: () => ok({ job: job(version >= 6 ? 'decided' : 'previewable') }),
    [`POST /v1/agent-portability/import-jobs/${JOB}/preview`]: () =>
      ok(
        {
          outcome: 'preview',
          plan: { planId: 'plan-1', inputDigest: { value: 'digest-1' }, items: [{ planItemId: 'p1' }, { planItemId: 'p2' }, { planItemId: 'p3' }] },
          memoryPreviews: [
            { planItemId: 'p1', factPreview: '我不吃香菜。', factTruncated: false, duplicateOfCaptureItemId: null },
            { planItemId: 'p2', factPreview: '我喜欢靠窗的位置。', factTruncated: false, duplicateOfCaptureItemId: null },
            { planItemId: 'p3', factPreview: '我喜欢靠窗的位置。', factTruncated: true, duplicateOfCaptureItemId: 'c2' },
            { planItemId: 'not-in-plan', factPreview: 'x' },
          ],
          target: { agentAccountId: AGENT },
          unavailableItems: [{ captureItemId: 'c9' }],
        },
        201,
      ),
    [`POST /v1/agent-portability/import-jobs/${JOB}/decision`]: () => {
      version = 6;
      return ok({ decision: { decisionId: 'decision-1' } }, 201);
    },
    [`POST /v1/agent-portability/import-jobs/${JOB}/commit`]: () => ok({ terminalState: 'committed', receiptState: 'committed' }, 201),
    [`GET /v1/agent-portability/import-jobs/${JOB}/receipt`]: () =>
      ok({ terminalState: 'committed', receipt: { state: 'committed' }, authoritativeReadBack: [{ planItemId: 'p1', readBackStatus: 'verified' }, { planItemId: 'p2', readBackStatus: 'verified' }] }),
    ...overrides,
  };
  const answer = (req: Req) => {
    seen.push(req);
    const key = `${req.method} ${req.path.replace('https://api.example/api', '')}`;
    const route = routes[key];
    return route ? route(req) : { status: 404, body: { code: 'no_route' } };
  };
  const http = { request: jest.fn(async (req: Req) => ({ ...answer(req), headers: {} })) };
  const upload = jest.fn(async (req: { path: string; headers: Record<string, string>; bytes: Uint8Array }) => {
    seen.push({ method: 'POST', path: req.path, headers: req.headers, body: req.bytes });
    version = 2;
    return { status: 201, headers: {}, body: { success: true, data: { job: job('staged'), archiveRef: { kind: 'staging_artifact', id: ARCHIVE } } } };
  });
  let n = 0;
  let clock = 0;
  const api = createMemoryBringInClient({
    http: http as never,
    upload,
    baseUrl: 'https://api.example/api/',
    token: () => 'tok',
    newKey: () => `k${(n += 1)}`,
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
    scanWaitMs: 5_000,
  });
  return { api, seen, upload };
}
const short = (req: Req) => `${req.method} ${req.path.replace('https://api.example/api', '').replace(/import_1|archive_1/g, ':id')}`;

describe('the server flow', () => {
  it('prepare runs the web order, signed in, with an Idempotency-Key on every write that needs one, and the latest job version', async () => {
    const { api, seen, upload } = server();
    const draft = await api.prepare('我不吃香菜。\n我喜欢靠窗的位置。\n我喜欢靠窗的位置。');
    expect(seen.map(short)).toEqual([
      'GET /v1/continuity/journey',
      'GET /v1/continuity/import-authority/consent',
      'POST /v1/continuity/import-authority/grants',
      'POST /v1/agent-portability/import-jobs',
      'POST /v1/agent-portability/import-jobs/:id/archive',
      'POST /v1/agent-portability/import-jobs/:id/archives/:id/scan',
      'GET /v1/agent-portability/import-jobs/:id/archives/:id/scan',
      'GET /v1/agent-portability/import-jobs/:id/archives/:id/scan',
      'POST /v1/agent-portability/import-jobs/:id/archives/:id/capture',
      'GET /v1/agent-portability/import-jobs/:id',
      'POST /v1/agent-portability/import-jobs/:id/preview',
    ]);
    for (const req of seen) expect(req.headers?.Authorization).toBe('Bearer tok');
    const writes = ['grants', 'import-jobs', '/archive', '/scan', '/capture', '/preview'];
    for (const part of writes) {
      const req = seen.find((each) => each.method === 'POST' && each.path.endsWith(part));
      expect([part, req?.headers?.['Idempotency-Key']]).toEqual([part, expect.stringMatching(/^phone-bring:\w+:k\d+$/)]);
    }
    expect(seen[0].headers?.['Accept-Schema-Version']).toBe('1');
    expect(seen[3].body).toEqual({ schemaVersion: '1.0', sourceType: 'generic_archive', itemType: 'preference', targetAgentAccountId: AGENT, authorizationEvidenceRef: 'evidence-1' });
    const uploaded = upload.mock.calls[0][0];
    expect(uploaded.headers).toMatchObject({ 'Content-Type': 'application/octet-stream', 'X-Archive-Media-Type': 'application/zip', 'X-Import-Job-Version': '1' });
    expect(JSON.parse(unzip(uploaded.bytes)[0].data).items).toHaveLength(3);
    expect(seen[5].headers?.['X-Import-Job-Version']).toBe('2');
    expect(seen[8].body).toEqual({ schemaVersion: '1.0', expectedJobVersion: 4 });
    expect(seen[10].body).toEqual({ schemaVersion: '1.0', expectedJobVersion: 5, targetAgentAccountId: AGENT, authorizationEvidenceRef: 'evidence-1' });
    expect(draft).toMatchObject({ jobId: JOB, planId: 'plan-1', planInputDigest: 'digest-1', planItemIds: ['p1', 'p2', 'p3'], unavailable: 1, pasted: { kept: 3, skippedSecrets: 0 } });
    // Only memories that are in the plan; a duplicate is marked.
    expect(draft.memories).toEqual([
      { planItemId: 'p1', text: '我不吃香菜。', truncated: false, duplicate: false },
      { planItemId: 'p2', text: '我喜欢靠窗的位置。', truncated: false, duplicate: false },
      { planItemId: 'p3', text: '我喜欢靠窗的位置。', truncated: true, duplicate: true },
    ]);
  });

  it('write sends accept for the ticked ones and reject for the rest, commits with the job version after the decision, and checks the receipt', async () => {
    const { api, seen } = server();
    const draft = await api.prepare('我不吃香菜。\n我喜欢靠窗的位置。');
    seen.length = 0;
    await expect(api.write(draft, ['p1', 'p2', 'not-a-memory'])).resolves.toEqual({ written: 2, jobId: JOB });
    expect(seen.map(short)).toEqual([
      'POST /v1/agent-portability/import-jobs/:id/decision',
      'GET /v1/agent-portability/import-jobs/:id',
      'POST /v1/agent-portability/import-jobs/:id/commit',
      'GET /v1/agent-portability/import-jobs/:id/receipt',
    ]);
    expect(seen[0].body).toEqual({
      schemaVersion: '1.0',
      planId: 'plan-1',
      planInputDigest: 'digest-1',
      decisions: [
        { planItemId: 'p1', action: 'accept' },
        { planItemId: 'p2', action: 'accept' },
        { planItemId: 'p3', action: 'reject' },
      ],
    });
    expect(seen[0].headers?.['Idempotency-Key']).toBeUndefined();
    expect(seen[2].body).toEqual({ schemaVersion: '1.0', expectedJobVersion: 6, targetAgentAccountId: AGENT, authorizationEvidenceRef: 'evidence-1', decisionId: 'decision-1' });
    expect(seen[2].headers?.['Idempotency-Key']).toMatch(/^phone-bring:commit:/);
  });

  it('nothing ticked writes nothing; a receipt that does not verify every ticked item is never called written', async () => {
    const { api, seen } = server();
    const draft = await api.prepare('我不吃香菜。');
    const before = seen.length;
    await expect(api.write(draft, [])).rejects.toEqual(new BringInError('nothing', 'nothing_ticked'));
    expect(seen.length).toBe(before);
    const partial = server({
      [`GET /v1/agent-portability/import-jobs/${JOB}/receipt`]: () => ({ status: 200, body: { data: { terminalState: 'committed', receipt: { state: 'committed' }, authoritativeReadBack: [{ planItemId: 'p1', readBackStatus: 'verified' }, { planItemId: 'p2', readBackStatus: 'pending' }] } } }),
    });
    const partialDraft = await partial.api.prepare('a\nb');
    await expect(partial.api.write(partialDraft, ['p1', 'p2'])).rejects.toEqual(new BringInError('needs_web', 'receipt'));
    const manual = server({ [`POST /v1/agent-portability/import-jobs/${JOB}/commit`]: () => ({ status: 202, body: { data: { terminalState: 'manual_resolution' } } }) });
    const manualDraft = await manual.api.prepare('a');
    await expect(manual.api.write(manualDraft, ['p1'])).rejects.toEqual(new BringInError('needs_web', 'manual_resolution'));
  });

  it('says why it could not: no lines, no primary Agent, not open, scan refused or slow, signed out, rate limited', async () => {
    await expect(server().api.prepare('# only a comment\n\n')).rejects.toEqual(new BringInError('nothing', 'no_lines'));
    const noAgent = server({ 'GET /v1/continuity/journey': () => ({ status: 200, body: { data: { agent: { state: 'not_configured' }, capabilities: { bring_import_generic_archive: { state: 'available' } } } } }) });
    await expect(noAgent.api.prepare('a')).rejects.toEqual(new BringInError('no_agent', 'no_primary_agent'));
    const closed = server({ 'GET /v1/continuity/journey': () => ({ status: 200, body: { data: { agent: { state: 'available', data: { agentAccountId: AGENT } }, capabilities: { bring_import_generic_archive: { state: 'blocked' } } } } }) });
    await expect(closed.api.prepare('a')).rejects.toEqual(new BringInError('not_open', 'capability_unavailable'));
    await expect(server({ 'GET /v1/continuity/journey': () => ({ status: 503, body: { code: 'continuity_journey_capability_unavailable' } }) }).api.prepare('a')).rejects.toEqual(
      new BringInError('not_open', 'continuity_journey_capability_unavailable'),
    );
    const refused = server({ [`GET /v1/agent-portability/import-jobs/${JOB}/archives/${ARCHIVE}/scan`]: () => ({ status: 200, body: { data: { job: { jobId: JOB, state: 'rejected', stateVersion: 3 }, scan: { status: 'blocked', decision: 'reject', reasonCode: 'archive_format_unsupported' } } } }) });
    await expect(refused.api.prepare('a')).rejects.toEqual(new BringInError('rejected', 'archive_format_unsupported'));
    const slow = server({ [`GET /v1/agent-portability/import-jobs/${JOB}/archives/${ARCHIVE}/scan`]: () => ({ status: 200, body: { data: { job: { jobId: JOB, state: 'scanning', stateVersion: 3 }, scan: null } } }) });
    await expect(slow.api.prepare('a')).rejects.toEqual(new BringInError('scan_timeout'));
    await expect(server({ 'POST /v1/continuity/import-authority/grants': () => ({ status: 429, body: {} }) }).api.prepare('a')).rejects.toEqual(new BringInError('rate_limited'));
    const signedOut = createMemoryBringInClient({ http: { request: jest.fn() } as never, upload: jest.fn() as never, baseUrl: 'x', token: () => null, newKey: () => 'k' });
    await expect(signedOut.prepare('a')).rejects.toEqual(new BringInError('no_session'));
    for (const failure of Object.keys(BRING_IN_FAILURE_COPY) as (keyof typeof BRING_IN_FAILURE_COPY)[]) {
      expect(BRING_IN_FAILURE_COPY[failure].zh).toMatch(/[\u4e00-\u9fff]/);
      expect(BRING_IN_FAILURE_COPY[failure].en).not.toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe('picking the primary Agent on the phone (T-20, C-119: an account with Agents but none picked was told it had none)', () => {
  const missing = () => ({ status: 200, body: { success: true, data: { schemaVersion: 1, status: 'missing', ownerId: 'owner-1', lastSelectionEpoch: '3' } } });
  const agents = () => ({
    status: 200,
    body: {
      data: [
        { id: 'agent-new', name: 'Aira', status: 'active', createdAt: '2026-12-01T11:27:00.000Z' },
        { id: 'agent-old', name: ' 小灵 ', status: 'active', createdAt: '2026-11-01T00:00:00.000Z' },
        { id: 'agent-gone', name: '旧的', status: 'archived', createdAt: '2026-10-01T00:00:00.000Z' },
      ],
      pagination: { totalPages: 1 },
    },
  });
  const selected = (agentAccountId: string) => ({ status: 200, body: { success: true, data: { status: 'active', agentAccountId } } });

  it('offers the active Agents oldest first with the server fence; the pick sends the web picker body, signed in', async () => {
    const { api, seen } = server({
      'GET /v1/identity-governance/primary-agent': missing,
      'GET /agent-accounts?page=1&limit=100': agents,
      'PUT /v1/identity-governance/primary-agent': (req) => selected((req.body as { agentAccountId: string }).agentAccountId),
    });
    const choice = await api.primaryChoices();
    expect(choice).toEqual({ agents: [{ agentAccountId: 'agent-old', name: '小灵' }, { agentAccountId: 'agent-new', name: 'Aira' }], fence: { expectedSelectionEpoch: '3', expectedVersion: 0 } });
    await api.choosePrimary(choice!, 'agent-old');
    expect(seen.map(short)).toEqual(['GET /v1/identity-governance/primary-agent', 'GET /agent-accounts?page=1&limit=100', 'PUT /v1/identity-governance/primary-agent']);
    const put = seen[2];
    expect(put.body).toEqual({ agentAccountId: 'agent-old', expectedSelectionEpoch: '3', expectedVersion: 0, idempotencyKey: 'primary-agent:user:k1', reasonCode: 'user_selected_primary_agent' });
    expect(put.headers?.Authorization).toBe('Bearer tok');
    expect(put.headers?.['Accept-Schema-Version']).toBe('1');
  });

  it('a primary Agent already picked offers nothing; an Agent not offered, or an answer for another Agent, is refused', async () => {
    const picked = server({ 'GET /v1/identity-governance/primary-agent': () => ({ status: 200, body: { success: true, data: { schemaVersion: 1, status: 'selected', selection: {} } } }) });
    await expect(picked.api.primaryChoices()).resolves.toBeNull();
    const { api, seen } = server({
      'GET /v1/identity-governance/primary-agent': missing,
      'GET /agent-accounts?page=1&limit=100': agents,
      'PUT /v1/identity-governance/primary-agent': () => selected('someone-else'),
    });
    const choice = await api.primaryChoices();
    await expect(api.choosePrimary(choice!, 'agent-gone')).rejects.toEqual(new BringInError('unreadable', 'primary_choice'));
    expect(seen.some((req) => req.method === 'PUT')).toBe(false);
    await expect(api.choosePrimary(choice!, 'agent-new')).rejects.toEqual(new BringInError('unreadable', 'primary_selection'));
  });

  it('the words: the Agent by its name, and a sentence for one without a name', () => {
    expect(BRING_IN_PRIMARY_COPY.choose('小灵')).toEqual({ zh: '放进「小灵」', en: 'Use 小灵' });
    expect(BRING_IN_PRIMARY_COPY.choose('').zh).toBe('放进这个 Agent（没起名字）');
    for (const words of [BRING_IN_PRIMARY_COPY.heading, BRING_IN_PRIMARY_COPY.body, BRING_IN_PRIMARY_COPY.choose('')]) {
      expect(words.zh).toMatch(/[\u4e00-\u9fff]/);
      expect(words.en).not.toMatch(/[\u4e00-\u9fff]/);
    }
  });
});

describe('the card on 带入与备份', () => {
  const card = read('src/screens/four-zone/MyImportPasteCard.tsx');
  const session = read('src/services/memoryBringInSession.ts');

  it('with no primary Agent yet, offers the owner\'s Agents (the query keyed by account) and goes on to the preview after the pick', () => {
    expect(card).toContain("const noPrimary = prepare.isError && failureOf(prepare.error) === 'no_agent';");
    expect(card).toContain("queryKey: ['memory-bring-in', 'primary-choices', userId],");
    expect(card).toContain('queryFn: () => mobileMemoryBringInClient().primaryChoices(),');
    // O-16 #6: after the pick, the same input again (the pasted text, or the picked file's archive).
    expect(card).toContain("onSuccess: () => prepare.mutate(lastInput ?? { kind: 'text', text }),");
    expect(card).toContain('testID={`my-import-paste-primary-${agent.agentAccountId}`}');
  });

  it('previews first, starts with nothing ticked, writes only the ticked ones, and points to the web for undo', () => {
    expect(card).toContain("input.kind === 'text' ? mobileMemoryBringInClient().prepare(input.text) : mobileMemoryBringInClient().prepareArchive(input.archive)");
    expect(card).toContain('setTicked(new Set());');
    expect(card).toContain('onPress={() => write.mutate({ draft, accepted: [...ticked] })}');
    expect(card).toContain('disabled={ticked.size === 0 || busy}');
    expect(card).toContain('accessibilityRole="checkbox"');
    expect(card).toContain('{t(BRING_IN_UNDO_COPY)}');
    expect(card).toContain('const prepareFailure = bringInPrepareFailure(prepare.error, lastInput?.kind ?? null);');
    expect(card).toContain('{t(prepareFailure.words)}');
    expect(card).toContain('t(BRING_IN_FAILURE_COPY[failureOf(write.error)])');
  });

  it('the session uploads raw bytes with the app headers and the same token and API base as the other twin clients', () => {
    expect(session).toContain("await fetch(input.path, { method: 'POST', headers: { ...installHeaders, ...input.headers }, body: input.bytes as unknown as BodyInit });");
    expect(session).toContain('http: mobileV6HttpTransport,');
    expect(session).toContain('token: () => getApiConfig().token || useAuthStore.getState().token,');
  });
});

// ── O-16 #6 (1.5.4): a file picked on the phone ───────────────────────────────────

describe('picking a file on the phone (O-16 #6)', () => {
  const zipBytes = storedZip([{ name: 'notes/coffee.md', bytes: utf8('# Coffee\nI like it black.') }]);
  const reader = (files: Record<string, string | Uint8Array>) => ({
    bytes: jest.fn(async (uri: string) => {
      const value = files[uri];
      if (value === undefined) throw new Error('missing');
      return typeof value === 'string' ? utf8(value) : value;
    }),
    text: jest.fn(async (uri: string) => {
      const value = files[uri];
      if (value === undefined || typeof value !== 'string') throw new Error('missing');
      return value;
    }),
  });
  const picker = (result: unknown) => ({ getDocumentAsync: jest.fn(async () => result) });

  it('opens the system picker for any file, one at a time, copied so it can be read; a pick gives name, size and uri', async () => {
    const module = picker({ canceled: false, assets: [{ name: 'notes.txt', size: 12, uri: 'file:///cache/notes.txt', mimeType: 'text/plain', lastModified: 1 }] });
    await expect(pickBringInFile(() => module)).resolves.toEqual({ status: 'picked', file: { name: 'notes.txt', size: 12, uri: 'file:///cache/notes.txt' } });
    expect(module.getDocumentAsync).toHaveBeenCalledWith({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    // the module's default export works as well
    await expect(pickBringInFile(() => ({ default: module }))).resolves.toMatchObject({ status: 'picked' });
  });

  it('cancel is not an error and reads nothing', async () => {
    await expect(pickBringInFile(() => picker({ canceled: true, assets: null }))).resolves.toEqual({ status: 'canceled' });
  });

  it('a build without the native module says so instead of crashing; a picker that fails or gives nothing is pick_failed', async () => {
    await expect(
      pickBringInFile(() => {
        throw new Error("Cannot find native module 'ExpoDocumentPicker'");
      }),
    ).rejects.toEqual(new BringInFileError('no_picker'));
    await expect(pickBringInFile(() => ({}))).rejects.toEqual(new BringInFileError('no_picker'));
    await expect(pickBringInFile(() => undefined)).rejects.toEqual(new BringInFileError('no_picker'));
    await expect(pickBringInFile(() => ({ getDocumentAsync: async () => { throw new Error('activity'); } }))).rejects.toEqual(new BringInFileError('pick_failed'));
    await expect(pickBringInFile(() => picker({ canceled: false, assets: [] }))).rejects.toEqual(new BringInFileError('pick_failed'));
    expect(BRING_IN_FILE_COPY.failure.no_picker.zh).toBe('这个版本还不能在手机上选文件，请到网页上选。');
  });

  it('the types are the web picker list, by name; anything else, or a .zip that is not a zip, is the wrong type and reads nothing', async () => {
    const web = read('frontend/components/agent-portability/PreferenceImportBeta.tsx');
    expect(web).toContain('accept=".zip,.json,.txt,.md,application/zip,application/json,text/plain,text/markdown"');
    expect(Object.keys(BRING_IN_FILE_EXTENSIONS).sort()).toEqual(['.json', '.md', '.txt', '.zip']);
    expect(['a.ZIP', 'b.json', 'c.txt', 'd.MD'].map(bringInFileKind)).toEqual(['zip', 'json', 'text', 'text']);
    for (const name of ['photo.jpg', 'export.pdf', 'noextension', 'archive.zip.exe', '.env']) expect(bringInFileKind(name)).toBeNull();
    const files = reader({});
    await expect(bringInFileArchive({ name: 'photo.jpg', size: 10, uri: 'file:///p.jpg' }, files)).rejects.toEqual(new BringInFileError('wrong_type'));
    expect(files.bytes).not.toHaveBeenCalled();
    expect(files.text).not.toHaveBeenCalled();
    await expect(bringInFileArchive({ name: 'fake.zip', size: 4, uri: 'file:///f' }, reader({ 'file:///f': 'text' }))).rejects.toEqual(new BringInFileError('wrong_type'));
  });

  it('too big is refused before reading when the size is known, and after reading when it was not', async () => {
    const files = reader({ 'file:///big.zip': zipBytes });
    await expect(bringInFileArchive({ name: 'big.zip', size: BRING_IN_FILE_LIMITS.zipBytes + 1, uri: 'file:///big.zip' }, files)).rejects.toEqual(new BringInFileError('too_big'));
    await expect(bringInFileArchive({ name: 'big.txt', size: BRING_IN_FILE_LIMITS.textBytes + 1, uri: 'file:///big.txt' }, files)).rejects.toEqual(new BringInFileError('too_big'));
    expect(files.bytes).not.toHaveBeenCalled();
    expect(files.text).not.toHaveBeenCalled();
    const huge = new Uint8Array(BRING_IN_FILE_LIMITS.zipBytes + 1);
    huge.set([0x50, 0x4b, 0x03, 0x04]);
    await expect(bringInFileArchive({ name: 'big.zip', size: null, uri: 'file:///huge' }, reader({ 'file:///huge': huge }))).rejects.toEqual(new BringInFileError('too_big'));
    await expect(bringInFileArchive({ name: 'big.txt', size: null, uri: 'file:///t' }, reader({ 'file:///t': 'x'.repeat(BRING_IN_FILE_LIMITS.textBytes + 1) }))).rejects.toEqual(
      new BringInFileError('too_big'),
    );
    // the server's own ceiling is higher; the phone stops lower and sends bigger files to the web
    expect(BRING_IN_FILE_LIMITS.zipBytes).toBeLessThanOrEqual(128 * 1024 * 1024);
    expect(BRING_IN_FILE_COPY.failure.too_big.zh).toContain('更大的请到网页上选');
  });

  it('a text file is split like pasted text (secrets dropped); a zip goes up as it is; a generic archive JSON goes in as items.json', async () => {
    const text = await bringInFileArchive({ name: 'notes.md', size: 40, uri: 'file:///n' }, reader({ 'file:///n': '# heading\n我不吃香菜。\napi_key = abcdef\n我喜欢靠窗的位置。' }));
    expect(text.counts).toEqual({ lines: 3, skippedSecrets: 1, clipped: 0, overLimit: 0, kept: 2 });
    expect(JSON.parse(unzip(text.archive)[0].data).items.map((item: { payload: { content: string } }) => item.payload.content)).toEqual(['我不吃香菜。', '我喜欢靠窗的位置。']);
    const zip = await bringInFileArchive({ name: 'export.zip', size: zipBytes.length, uri: 'file:///z' }, reader({ 'file:///z': zipBytes }));
    expect(zip).toEqual({ archive: zipBytes, counts: null });
    const generic = JSON.stringify({ schemaVersion: 'agentrix.generic-archive-items/2', items: [{ itemType: 'memory' }] });
    const json = await bringInFileArchive({ name: 'agent.json', size: generic.length, uri: 'file:///j' }, reader({ 'file:///j': generic }));
    expect(unzip(json.archive)).toEqual([{ name: 'items.json', data: generic, crcOk: true, method: 0 }]);
    expect(json.counts).toBeNull();
  });

  it('files only the web reads say so: other JSON exports and rules files; an empty text file has nothing to bring; an unreadable file writes nothing', async () => {
    await expect(bringInFileArchive({ name: 'memories.json', size: 10, uri: 'file:///m' }, reader({ 'file:///m': '[{"content":"x"}]' }))).rejects.toEqual(new BringInFileError('web_only'));
    await expect(bringInFileArchive({ name: 'broken.json', size: 3, uri: 'file:///b' }, reader({ 'file:///b': '{x' }))).rejects.toEqual(new BringInFileError('web_only'));
    const rules = reader({ 'file:///r': 'Always answer in Chinese.' });
    await expect(bringInFileArchive({ name: 'AGENTS.md', size: 10, uri: 'file:///r' }, rules)).rejects.toEqual(new BringInFileError('web_only'));
    expect(rules.text).not.toHaveBeenCalled();
    await expect(bringInFileArchive({ name: 'empty.txt', size: 0, uri: 'file:///e' }, reader({ 'file:///e': '\n# only\n' }))).rejects.toEqual(new BringInError('nothing', 'no_lines'));
    await expect(bringInFileArchive({ name: 'gone.txt', size: 3, uri: 'file:///gone' }, reader({}))).rejects.toEqual(new BringInFileError('unreadable_file'));
    await expect(bringInFileArchive({ name: 'gone.zip', size: 3, uri: 'file:///gone' }, reader({}))).rejects.toEqual(new BringInFileError('unreadable_file'));
  });

  it('debt3b MEDIUM-1: an official ChatGPT / Claude export ZIP is not uploaded and goes to the web; a generic archive or other ZIP goes up as it is', async () => {
    const chatgpt = storedZip([
      { name: 'conversations.json', bytes: utf8('[]') },
      { name: 'user.json', bytes: utf8('{}') },
      { name: 'chat.html', bytes: utf8('<html></html>') },
    ]);
    expect(zipEntryNames(chatgpt)).toEqual(['conversations.json', 'user.json', 'chat.html']);
    const files = reader({ 'file:///c': chatgpt });
    await expect(bringInFileArchive({ name: 'chatgpt-export.zip', size: chatgpt.length, uri: 'file:///c' }, files)).rejects.toEqual(new BringInFileError('web_only'));
    const claude = storedZip([{ name: 'data-2026/conversations.json', bytes: utf8('[]') }, { name: 'data-2026/projects.json', bytes: utf8('[]') }]);
    await expect(bringInFileArchive({ name: 'claude.zip', size: claude.length, uri: 'file:///k' }, reader({ 'file:///k': claude }))).rejects.toEqual(new BringInFileError('web_only'));
    const memories = storedZip([{ name: 'memories.json', bytes: utf8('[]') }]);
    await expect(bringInFileArchive({ name: 'm.zip', size: memories.length, uri: 'file:///m' }, reader({ 'file:///m': memories }))).rejects.toEqual(new BringInFileError('web_only'));
    const rules = storedZip([{ name: 'repo/AGENTS.md', bytes: utf8('Answer in Chinese.') }]);
    await expect(bringInFileArchive({ name: 'r.zip', size: rules.length, uri: 'file:///r' }, reader({ 'file:///r': rules }))).rejects.toEqual(new BringInFileError('web_only'));
    // what the web itself packs (items.json at the top) goes up even next to an export file
    const packed = storedZip([{ name: 'items.json', bytes: utf8('{}') }, { name: 'conversations.json', bytes: utf8('[]') }]);
    await expect(bringInFileArchive({ name: 'agentrix-archive.zip', size: packed.length, uri: 'file:///p' }, reader({ 'file:///p': packed }))).resolves.toEqual({ archive: packed, counts: null });
    // a ZIP of notes the server reads itself, and one whose directory cannot be read, go up as they are
    await expect(bringInFileArchive({ name: 'notes.zip', size: zipBytes.length, uri: 'file:///z' }, reader({ 'file:///z': zipBytes }))).resolves.toEqual({ archive: zipBytes, counts: null });
    const broken = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(zipEntryNames(broken)).toBeNull();
    await expect(bringInFileArchive({ name: 'b.zip', size: broken.length, uri: 'file:///b' }, reader({ 'file:///b': broken }))).resolves.toEqual({ archive: broken, counts: null });
  });

  it('debt3b MEDIUM-1: the server finding nothing in a picked file says to use the web and offers it; pasted text keeps the paste rules', () => {
    for (const code of ['no_supported_items', 'no_memory_items']) {
      expect(bringInPrepareFailure(new BringInError('nothing', code), 'file')).toEqual({ words: BRING_IN_FILE_COPY.failure.web_only, offerWeb: true });
      expect(bringInPrepareFailure(new BringInError('nothing', code), 'text')).toEqual({ words: BRING_IN_FAILURE_COPY.nothing, offerWeb: false });
    }
    expect(bringInPrepareFailure(new BringInError('rejected', 'x'), 'file')).toEqual({ words: BRING_IN_FAILURE_COPY.rejected, offerWeb: false });
    expect(bringInPrepareFailure(new Error('boom'), 'file')).toEqual({ words: BRING_IN_FAILURE_COPY.unavailable, offerWeb: false });
    expect(bringInPrepareFailure(new BringInError('nothing', 'x'), null).offerWeb).toBe(false);
    const card = read('src/screens/four-zone/MyImportPasteCard.tsx');
    expect(card).toContain('{prepareFailure.offerWeb && props.webUrl ? (');
    expect(card).toContain('testID="my-import-file-checked-web"');
  });

  it('debt3b LOW-1: the picked copy is discarded after reading, whether it worked or not', async () => {
    for (const [file, content] of [
      [{ name: 'notes.txt', size: 10, uri: 'file:///ok' }, '我不吃香菜。'],
      [{ name: 'photo.jpg', size: 10, uri: 'file:///ok' }, 'x'],
      [{ name: 'big.txt', size: BRING_IN_FILE_LIMITS.textBytes + 1, uri: 'file:///ok' }, 'x'],
      [{ name: 'gone.txt', size: 3, uri: 'file:///missing' }, 'x'],
    ] as const) {
      const discard = jest.fn(async () => undefined);
      await bringInFileArchive(file, { ...reader({ 'file:///ok': content }), discard }).catch(() => undefined);
      expect(discard).toHaveBeenCalledTimes(1);
      expect(discard).toHaveBeenCalledWith(file.uri);
    }
    // a copy that cannot be removed does not change the answer
    const failing = { ...reader({ 'file:///ok': '我不吃香菜。' }), discard: jest.fn(async () => { throw new Error('busy'); }) };
    await expect(bringInFileArchive({ name: 'notes.txt', size: 10, uri: 'file:///ok' }, failing)).resolves.toMatchObject({ counts: { kept: 1 } });
  });

  it('debt3b LOW-2: an unknown size is asked of the file before reading; text is measured in UTF-8 bytes', async () => {
    const files = { ...reader({ 'file:///big': zipBytes }), size: jest.fn(async () => BRING_IN_FILE_LIMITS.zipBytes + 1) };
    await expect(bringInFileArchive({ name: 'big.zip', size: null, uri: 'file:///big' }, files)).rejects.toEqual(new BringInFileError('too_big'));
    expect(files.size).toHaveBeenCalledWith('file:///big');
    expect(files.bytes).not.toHaveBeenCalled();
    // the picker's size wins; the file is not asked again
    const known = { ...reader({ 'file:///n': '我不吃香菜。' }), size: jest.fn(async () => 1) };
    await bringInFileArchive({ name: 'n.txt', size: 18, uri: 'file:///n' }, known);
    expect(known.size).not.toHaveBeenCalled();
    // Chinese text under the limit in characters but over it in bytes (three bytes a character)
    const chinese = '中'.repeat(Math.floor(BRING_IN_FILE_LIMITS.textBytes / 3) + 1);
    expect(chinese.length).toBeLessThan(BRING_IN_FILE_LIMITS.textBytes);
    await expect(bringInFileArchive({ name: 'zh.txt', size: null, uri: 'file:///zh' }, reader({ 'file:///zh': chinese }))).rejects.toEqual(new BringInFileError('too_big'));
  });

  it('the picked file goes through the same flow: same upload headers, preview first, nothing written before the ticks', async () => {
    const { api, seen, upload } = server();
    const draft = await api.prepareArchive({ archive: zipBytes, counts: null });
    expect(upload.mock.calls[0][0].bytes).toBe(zipBytes);
    expect(upload.mock.calls[0][0].headers).toMatchObject({ 'Content-Type': 'application/octet-stream', 'X-Archive-Media-Type': 'application/zip' });
    expect(seen.map(short).pop()).toBe('POST /v1/agent-portability/import-jobs/:id/preview');
    expect(seen.some((req) => /decision|commit/.test(req.path))).toBe(false);
    expect(draft.pasted).toEqual({ lines: 3, skippedSecrets: 0, clipped: 0, overLimit: 0, kept: 3 });
    expect(draft.memories).toHaveLength(3);
  });

  it('an upload that fails says so and goes no further; an empty archive is not sent', async () => {
    const failing = server();
    failing.upload.mockImplementationOnce(async () => ({ status: 500, headers: {}, body: { code: 'boom' } }) as never);
    await expect(failing.api.prepareArchive({ archive: zipBytes, counts: null })).rejects.toEqual(new BringInError('unavailable', 'boom'));
    expect(failing.upload).toHaveBeenCalledTimes(1);
    expect(failing.seen.map(short).pop()).toBe('POST /v1/agent-portability/import-jobs');
    expect(failing.seen.some((req) => /scan|preview|decision|commit/.test(req.path))).toBe(false);
    const tooBigForServer = server();
    tooBigForServer.upload.mockImplementationOnce(async () => ({ status: 413, headers: {}, body: { code: 'archive_limit_exceeded' } }) as never);
    await expect(tooBigForServer.api.prepareArchive({ archive: zipBytes, counts: null })).rejects.toMatchObject({ failure: 'unavailable', code: 'archive_limit_exceeded' });
    const offline = server();
    offline.upload.mockImplementationOnce(async () => {
      throw new Error('network');
    });
    await expect(offline.api.prepareArchive({ archive: zipBytes, counts: null })).rejects.toEqual(new BringInError('unavailable', 'upload'));
    const empty = server();
    await expect(empty.api.prepareArchive({ archive: new Uint8Array(0), counts: null })).rejects.toEqual(new BringInError('nothing', 'empty_archive'));
    expect(empty.seen).toHaveLength(0);
  });

  it('the picker module is loaded only at the tap, nothing logs the file, and the words are plain Chinese', () => {
    const card = read('src/screens/four-zone/MyImportPasteCard.tsx');
    const session = read('src/services/memoryBringInSession.ts');
    const file = read('src/services/memoryBringInFile.ts');
    // no top-level import of the native module anywhere in the app: only a require inside the tap's function
    for (const source of [card, session, file, read('src/services/memoryBringInFileReader.ts'), read('src/screens/four-zone/MyImportScreen.tsx')]) {
      expect(source).not.toMatch(/import[^;]*from 'expo-document-picker'/);
      expect(source).not.toMatch(/console\.(log|info|warn|error|debug)/);
    }
    expect(session).toContain("return pickBringInFile(() => require('expo-document-picker'));");
    expect(card).toContain('const picked = await pickBringInFileOnPhone();');
    expect(card).toContain("if (picked.status === 'canceled') return null;");
    expect(card).toContain("if (archive) prepare.mutate({ kind: 'file', archive });");
    expect(card).toContain('testID="my-import-file-pick"');
    // the preview and the ticks are the paste card's own: one write button, only after ticking
    expect(card.match(/write\.mutate\(/g)).toHaveLength(1);
    const words = [BRING_IN_FILE_COPY.pick, BRING_IN_FILE_COPY.hint, BRING_IN_FILE_COPY.picking, ...Object.values(BRING_IN_FILE_COPY.failure)];
    for (const copy of words) {
      expect(copy.zh).toMatch(/[\u4e00-\u9fff]/);
      // debt3b LOW-3: no file extensions in the Chinese words; the product names and Agent are the only Latin letters
      expect(copy.zh).not.toMatch(/\.(zip|json|txt|md)\b/);
      expect(copy.zh.replace(/ChatGPT|Claude|Agent/g, '')).not.toMatch(/[A-Za-z]/);
      expect(copy.en).not.toMatch(/[\u4e00-\u9fff]/);
    }
  });
});
