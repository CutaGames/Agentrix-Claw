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
    expect(card).toContain('onSuccess: () => prepare.mutate(text),');
    expect(card).toContain('testID={`my-import-paste-primary-${agent.agentAccountId}`}');
  });

  it('previews first, starts with nothing ticked, writes only the ticked ones, and points to the web for undo', () => {
    expect(card).toContain('mutationFn: (pasted: string) => mobileMemoryBringInClient().prepare(pasted)');
    expect(card).toContain('setTicked(new Set());');
    expect(card).toContain('onPress={() => write.mutate({ draft, accepted: [...ticked] })}');
    expect(card).toContain('disabled={ticked.size === 0 || busy}');
    expect(card).toContain('accessibilityRole="checkbox"');
    expect(card).toContain('{t(BRING_IN_UNDO_COPY)}');
    expect(card).toContain('t(BRING_IN_FAILURE_COPY[failureOf(prepare.error)])');
    expect(card).toContain('t(BRING_IN_FAILURE_COPY[failureOf(write.error)])');
  });

  it('the session uploads raw bytes with the app headers and the same token and API base as the other twin clients', () => {
    expect(session).toContain("await fetch(input.path, { method: 'POST', headers: { ...installHeaders, ...input.headers }, body: input.bytes as unknown as BodyInit });");
    expect(session).toContain('http: mobileV6HttpTransport,');
    expect(session).toContain('token: () => getApiConfig().token || useAuthStore.getState().token,');
  });
});
