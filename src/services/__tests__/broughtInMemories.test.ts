/**
 * 记忆中心「带进来的」 (T-20 收尾, release-1203 gaps #1): the list is the owner's own approved context for their primary
 * Agent (checked against the journey), each row knows the bring that wrote it from the owner's own receipts, and removing
 * one is the receipt-bound undo with a fresh grant and the job version read right before. Off, the page is unchanged.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import type { HttpRequestV1, HttpResponseV1 } from '../../../shared/client/transport';
import {
  BROUGHT_IN_COPY,
  BROUGHT_IN_PATHS,
  BroughtInError,
  batchesFromReceipts,
  broughtInItemOf,
  broughtInMemoriesEnabled,
  createBroughtInClient,
} from '../broughtInMemories';
import { setImportedForPlatformModels } from '../contextRouting';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');
const BASE = 'https://stg.example/api';
const OWNER = { audience: 'user', principalRef: 'sha256:aaaaaaaaaaaa' };
const AGENT = { agentAccountId: 'acc-1', soulCoreId: 'sc-1', selectionRef: 's', selectionEpoch: '1', resolvedFrom: 'primary_agent_selection_v1' };
const available = (id: string) => ({ capabilityId: id, state: 'available' });
const JOURNEY = {
  environment: 'staging',
  owner: OWNER,
  agent: { state: 'available', data: AGENT },
  capabilities: { continue_approved_context: available('continue_approved_context'), bring_import_generic_archive: available('bring_import_generic_archive') },
};
const memoryRow = (id: string, fact: string, createdAt = '2026-12-02T08:00:00.000Z') => ({
  canonicalId: id,
  preferenceKey: `memory.${id}`,
  payloadProfile: 'agent_memory_fact_payload_v1',
  classification: 'imported',
  payload: { fact, sensitivity: 'private', retention: 'durable', confidence: 1 },
  currentVersion: '1',
  sourceItemRef: `ap-capture:${id}`,
  sourceItemDigest: 'd',
  createdAt,
  updatedAt: createdAt,
});
const projection = (items: unknown[], overrides: Record<string, unknown> = {}) => ({
  environment: 'staging',
  owner: OWNER,
  agent: { state: 'available', data: AGENT },
  context: { state: 'available', data: { items, truncated: false, mutability: 'revoke_via_compensation' } },
  ...overrides,
});
const receipt = (receiptId: string, canonicalIds: string[], issuedAt = '2026-12-02T08:01:00.000Z') => ({
  terminalState: 'committed',
  receipt: { receiptId, state: 'committed', issuedAt },
  authoritativeReadBack: canonicalIds.map((canonicalId, index) => ({ planItemId: `p${index}`, canonicalId, readBackStatus: 'verified' })),
});

type Route = (request: HttpRequestV1) => HttpResponseV1 | undefined;
function server(routes: Record<string, Route | HttpResponseV1>) {
  const calls: HttpRequestV1[] = [];
  const http = {
    request: jest.fn(async (request: HttpRequestV1) => {
      calls.push(request);
      const key = `${request.method} ${request.path.replace(BASE, '')}`;
      const route = routes[key];
      const answer = typeof route === 'function' ? route(request) : route;
      return answer ?? { status: 404, headers: {}, body: { code: 'not_found' } };
    }),
  };
  let n = 0;
  const client = createBroughtInClient({ http, baseUrl: BASE, token: () => 'tok', newKey: () => `k${++n}` });
  return { client, calls };
}
const ok = (data: unknown): HttpResponseV1 => ({ status: 200, headers: {}, body: { success: true, data } });

const LIST_ROUTES = (items: unknown[], extra: Record<string, Route | HttpResponseV1> = {}) => ({
  [`GET ${BROUGHT_IN_PATHS.journey}`]: ok(JOURNEY),
  [`GET ${BROUGHT_IN_PATHS.approvedContext}`]: ok(projection(items)),
  [`GET ${BROUGHT_IN_PATHS.tasks}`]: ok({
    tasks: [
      { kind: 'import', nextAction: 'compensate', jobRef: 'job-1', receiptRef: 'rcpt-1' },
      { kind: 'import', nextAction: 'none', jobRef: 'job-2', receiptRef: 'rcpt-2' },
    ],
  }),
  'GET /v1/agent-portability/import-jobs/job-1/receipt': ok(receipt('rcpt-1', ['m1', 'm2'])),
  ...extra,
});

describe('the switch', () => {
  it('is on only for "1"', () => {
    expect(broughtInMemoriesEnabled('1')).toBe(true);
    for (const value of [undefined, '', '0', 'true', 1]) expect(broughtInMemoriesEnabled(value)).toBe(false);
  });

  it('negative: off, the memory center is as it was (no tab, no list, no request); 带入与备份 keeps the old words', () => {
    const screen = read('src/screens/agent/MemoryManagementScreen.tsx');
    expect(screen).toMatch(/\{MEMORY_BROUGHT_IN_ENABLED && \(\s*<TouchableOpacity[^>]*onPress=\{\(\) => setTab\('brought'\)\} testID="memory-tab-brought-in">/);
    expect(screen).toContain("{tab === 'brought' && MEMORY_BROUGHT_IN_ENABLED && <BroughtInMemoriesTab />}");
    expect(screen).toContain("MEMORY_BROUGHT_IN_ENABLED && route?.params?.tab === 'brought' ? 'brought' : 'knowledge'");
    expect(screen.match(/<BroughtInMemoriesTab \/>/g)).toHaveLength(1);
    // Review #9: a later navigate with { tab: 'brought' } switches too, only while the switch is on.
    expect(screen).toMatch(/useEffect\(\(\) => \{\s*if \(MEMORY_BROUGHT_IN_ENABLED && requestedTab === 'brought'\) setTab\('brought'\);\s*\}, \[requestedTab\]\);/);
    const importScreen = read('src/screens/four-zone/MyImportScreen.tsx');
    expect(importScreen).toContain("navigation.navigate('MemoryManagement', MEMORY_BROUGHT_IN_ENABLED ? { tab: 'brought' } : undefined)");
    expect(importScreen).toContain('记忆中心里是你手动加的偏好和知识库。在这里带进来的内容，到网页「带入与备份」里看、看回执、撤回。');
    // Staging trial builds only.
    // fix8 (12-05, owner-decisions 10): the film build carries it too.
    expect(read('.github/workflows/build-apk.yml')).toContain("EXPO_PUBLIC_MEMORY_BROUGHT_IN: ${{ (startsWith(github.ref_name, 'build/mobile-four-zone-staging-') || startsWith(github.ref_name, 'build/mobile-release-film-')) && '1' || '' }}");
  });
});

describe('listing', () => {
  it('lists the owner’s brought-in items, newest first, each with the bring that wrote it', async () => {
    const { client, calls } = server(LIST_ROUTES([memoryRow('m1', '我喝咖啡不加糖', '2026-12-01T08:00:00.000Z'), memoryRow('m2', 'I drink tea', '2026-12-02T08:00:00.000Z'), memoryRow('m3', 'older')])); 
    const list = await client.list();
    expect(list.status).toBe('ready');
    if (list.status !== 'ready') return;
    expect(list.agentAccountId).toBe('acc-1');
    expect(list.items.map((item) => item.canonicalId)).toEqual(['m2', 'm3', 'm1']);
    expect(list.items.find((item) => item.canonicalId === 'm1')).toMatchObject({ kind: 'memory', text: '我喝咖啡不加糖', batch: { jobId: 'job-1', receiptId: 'rcpt-1', itemCount: 2 } });
    // m3 was written by no receipt this owner can undo: shown, but not removable here.
    expect(list.items.find((item) => item.canonicalId === 'm3')?.batch).toBeNull();
    expect(list.removable).toBe(true);
    // Only the compensable task's receipt is read; nothing names an owner or an Agent in the request.
    expect(calls.map((call) => call.path.replace(BASE, ''))).toEqual([
      BROUGHT_IN_PATHS.journey,
      BROUGHT_IN_PATHS.approvedContext,
      BROUGHT_IN_PATHS.tasks,
      '/v1/agent-portability/import-jobs/job-1/receipt',
    ]);
    for (const call of calls) {
      expect(call.method).toBe('GET');
      expect(call.path).not.toMatch(/owner|userId|acc-1/);
      expect(call.headers?.Authorization).toBe('Bearer tok');
    }
  });

  it('negative: an answer for another owner, another Agent or another environment shows nothing', async () => {
    for (const overrides of [
      { owner: { audience: 'user', principalRef: 'sha256:bbbbbbbbbbbb' } },
      { agent: { state: 'available', data: { ...AGENT, agentAccountId: 'acc-someone-else' } } },
      { environment: 'production' },
      { agent: { state: 'not_configured' } },
    ]) {
      const { client, calls } = server({
        ...LIST_ROUTES([memoryRow('m1', 'x')]),
        [`GET ${BROUGHT_IN_PATHS.approvedContext}`]: ok(projection([memoryRow('m1', 'x')], overrides)),
      });
      expect(await client.list()).toEqual({ status: 'unreadable' });
      // Nothing about receipts is read for a list it will not show.
      expect(calls.some((call) => call.path.includes('/receipt'))).toBe(false);
    }
  });

  it('negative: owner or environment missing on both sides is not a match (review #3)', async () => {
    const noRef = { audience: 'user' };
    for (const [journey, answer] of [
      [{ ...JOURNEY, owner: noRef }, projection([memoryRow('m1', 'x')], { owner: noRef })],
      [{ ...JOURNEY, owner: { ...OWNER, principalRef: '' } }, projection([memoryRow('m1', 'x')], { owner: { ...OWNER, principalRef: '' } })],
      [{ ...JOURNEY, environment: undefined }, projection([memoryRow('m1', 'x')], { environment: undefined })],
    ] as const) {
      const { client, calls } = server({
        ...LIST_ROUTES([memoryRow('m1', 'x')]),
        [`GET ${BROUGHT_IN_PATHS.journey}`]: ok(journey),
        [`GET ${BROUGHT_IN_PATHS.approvedContext}`]: ok(answer),
      });
      expect(await client.list()).toEqual({ status: 'unreadable' });
      expect(calls.some((call) => call.path.includes('/receipt'))).toBe(false);
    }
  });

  it('negative: a receipt that is not the one the owner’s feed points at maps nothing', async () => {
    const { client } = server(LIST_ROUTES([memoryRow('m1', 'x')], { 'GET /v1/agent-portability/import-jobs/job-1/receipt': ok(receipt('rcpt-other', ['m1'])) }));
    const list = await client.list();
    expect(list.status === 'ready' && list.items[0].batch).toBe(null);
    expect(list.status === 'ready' && list.batchesUnreadable).toBe(true);
  });

  it('the server switch off or no Agent: closed / no_agent, never an empty list that looks real', async () => {
    expect(await server({}).client.list()).toEqual({ status: 'closed' });
    expect(await server({ [`GET ${BROUGHT_IN_PATHS.journey}`]: { status: 503, headers: {}, body: {} } }).client.list()).toEqual({ status: 'closed' });
    expect(await server({ [`GET ${BROUGHT_IN_PATHS.journey}`]: ok({ ...JOURNEY, agent: { state: 'not_configured' } }) }).client.list()).toEqual({ status: 'no_agent' });
    await expect(server({ [`GET ${BROUGHT_IN_PATHS.journey}`]: { status: 401, headers: {}, body: {} } }).client.list()).rejects.toMatchObject({ failure: 'no_session' });
  });

  it('a read-only projection lists without remove and reads no receipt', async () => {
    const { client, calls } = server({
      ...LIST_ROUTES([memoryRow('m1', 'x')]),
      [`GET ${BROUGHT_IN_PATHS.approvedContext}`]: ok({ ...projection([]), context: { state: 'available', data: { items: [memoryRow('m1', 'x')], truncated: false, mutability: 'read_only' } } }),
    });
    const list = await client.list();
    expect(list).toMatchObject({ status: 'ready', removable: false });
    expect(calls.some((call) => call.path.includes('experience-tasks'))).toBe(false);
  });
});

describe('rows and receipts', () => {
  it('reads every known kind, and refuses a profile it does not know', () => {
    expect(broughtInItemOf({ ...memoryRow('p', ''), payloadProfile: 'agent_preference_payload_v1', preferenceKey: 'tone', payload: { value: 'calm' } })).toMatchObject({ kind: 'preference', text: 'tone：calm' });
    expect(broughtInItemOf({ ...memoryRow('g', ''), payloadProfile: 'agent_persona_fact_payload_v1', payload: { factKind: 'goal', instructions: 'Run 5k', filename: 'goals.md' } })).toMatchObject({ kind: 'goal', text: 'Run 5k', sourceName: 'goals.md' });
    expect(broughtInItemOf({ ...memoryRow('c', ''), payloadProfile: 'agent_conversation_excerpt_payload_v1', payload: { excerpt: 'user: hi', title: 'Trip' } })).toMatchObject({ kind: 'conversation', sourceName: 'Trip' });
    expect(broughtInItemOf({ ...memoryRow('x', 'y'), payloadProfile: 'agent_unknown_payload_v9' })).toBeNull();
    expect(broughtInItemOf(memoryRow('long', 'a'.repeat(250)))).toMatchObject({ truncated: true });
  });

  it('only verified rows of committed receipts count; a later bring of the same row wins', () => {
    const map = batchesFromReceipts([
      { jobId: 'late', receipt: receipt('r-late', ['a'], '2026-12-03T00:00:00.000Z') },
      { jobId: 'early', receipt: receipt('r-early', ['a', 'b'], '2026-12-01T00:00:00.000Z') },
      { jobId: 'rolled', receipt: { ...receipt('r-rolled', ['c']), terminalState: 'rejected' } },
      { jobId: 'unverified', receipt: { ...receipt('r-u', []), authoritativeReadBack: [{ planItemId: 'p', canonicalId: 'd', readBackStatus: 'missing' }] } },
    ]);
    expect(map.get('a')?.receiptId).toBe('r-late');
    expect(map.get('b')).toMatchObject({ receiptId: 'r-early', itemCount: 2 });
    expect(map.has('c')).toBe(false);
    expect(map.has('d')).toBe(false);
  });
});

describe('removing one', () => {
  const batch = { jobId: 'job-1', receiptId: 'rcpt-1', itemCount: 2, broughtAt: null };
  const REMOVE_ROUTES = (compensate: HttpResponseV1, grantAgent = 'acc-1') => ({
    [`GET ${BROUGHT_IN_PATHS.consent}`]: ok({}),
    [`POST ${BROUGHT_IN_PATHS.grants}`]: ok({ authorizationEvidenceRef: 'grant-ref', agentAccountId: grantAgent }),
    'GET /v1/agent-portability/import-jobs/job-1': ok({ job: { jobId: 'job-1', stateVersion: 7 } }),
    'POST /v1/agent-portability/import-jobs/job-1/receipts/rcpt-1/compensate': compensate,
  });
  const proven = ok({ jobRef: 'job-1', receiptRef: 'rcpt-1', outcome: 'removal_proven', removalProven: true, readBack: { compensatedCount: 2 } });

  it('asks a fresh grant, reads the job version, then runs the receipt-bound undo with both', async () => {
    const { client, calls } = server(REMOVE_ROUTES(proven));
    expect(await client.remove('acc-1', batch)).toEqual({ removed: 2 });
    const undo = calls[calls.length - 1];
    expect(undo.method).toBe('POST');
    expect(undo.body).toEqual({ schemaVersion: expect.any(String), confirm: true, receiptRef: 'rcpt-1', expectedJobVersion: 7, targetAgentAccountId: 'acc-1', authorizationEvidenceRef: 'grant-ref' });
    expect(undo.headers?.['Idempotency-Key']?.length).toBeLessThanOrEqual(120);
  });

  it('negative: a bring that is not this owner’s (404) or changed (409) is not removed, and says so', async () => {
    await expect(server(REMOVE_ROUTES({ status: 404, headers: {}, body: { code: 'import_receipt_not_found' } })).client.remove('acc-1', batch)).rejects.toMatchObject({ failure: 'not_found' });
    await expect(server(REMOVE_ROUTES({ status: 409, headers: {}, body: {} })).client.remove('acc-1', batch)).rejects.toMatchObject({ failure: 'changed' });
  });

  it('negative: a grant for another Agent stops before any undo', async () => {
    const { client, calls } = server(REMOVE_ROUTES(proven, 'acc-other'));
    await expect(client.remove('acc-1', batch)).rejects.toBeInstanceOf(BroughtInError);
    expect(calls.some((call) => call.path.includes('/compensate'))).toBe(false);
  });

  it('negative: an undo the read-back cannot prove is never reported as removed', async () => {
    const unproven = ok({ jobRef: 'job-1', receiptRef: 'rcpt-1', outcome: 'removal_unproven', removalProven: false, reasonCode: 'x' });
    await expect(server(REMOVE_ROUTES(unproven)).client.remove('acc-1', batch)).rejects.toMatchObject({ failure: 'unproven' });
    const other = ok({ jobRef: 'job-1', receiptRef: 'rcpt-9', outcome: 'removal_proven', removalProven: true });
    await expect(server(REMOVE_ROUTES(other)).client.remove('acc-1', batch)).rejects.toMatchObject({ failure: 'unreadable' });
  });

  it('the confirm says how many others go with it', () => {
    expect(BROUGHT_IN_COPY.confirmBody(batch).zh).toContain('另外 1 条也会一起删掉');
    expect(BROUGHT_IN_COPY.confirmBody({ ...batch, itemCount: 1 }).zh).not.toContain('另外');
  });
});

describe('the platform models switch on this page', () => {
  it('turns "imported" off as well as on, keeping the other categories', async () => {
    const echo = jest.fn(async (_path: string, options?: { body?: string }) => JSON.parse(options?.body ?? '{}'));
    const base = { schemaVersion: 1, privateToPlatform: false, brainMode: 'auto' } as const;
    expect(await setImportedForPlatformModels({ ...base, poolOptInCategories: ['calendar', 'imported'] }, false, echo as never)).toMatchObject({ status: 'open', importedAllowed: false });
    expect(JSON.parse((echo.mock.calls[0][1] as { body: string }).body).poolOptInCategories).toEqual(['calendar']);
  });

  it('the tab only changes it on the owner’s tap, and its queries are per signed-in user', () => {
    const tab = read('src/screens/agent/BroughtInMemoriesTab.tsx');
    // Only from toggleRouting: closing right away, opening after the confirm (review #4).
    expect(tab.match(/setRouting\.mutate\(/g)).toHaveLength(2);
    expect(tab).toContain('onPress={() => toggleRouting(open.settings, !open.importedAllowed)}');
    expect(tab).toMatch(/if \(!allowed\) \{\s*setRouting\.mutate\(\{ current, allowed \}\);\s*return;\s*\}\s*Alert\.alert\(t\(BRING_IN_POOL_COPY\.heading\), t\(BRING_IN_POOL_COPY\.body\), \[[\s\S]{0,120}onPress: \(\) => setRouting\.mutate\(\{ current, allowed \}\)/);
    // Spinning buttons have a Chinese screen-reader name (iOS would read 「In progress」).
    expect(tab).toContain('accessibilityLabel={t(removing ? BROUGHT_IN_COPY.working : BROUGHT_IN_COPY.remove)}');
    expect(tab).toContain('t(setRouting.isPending ? BROUGHT_IN_COPY.working');
    expect(tab).toContain("queryKey: ['context-routing', userId]");
    expect(tab).toContain("const listKey = ['brought-in-memories', userId] as const;");
    expect(tab.match(/remove\.mutate\(/g)).toHaveLength(1);
    expect(tab).toMatch(/Alert\.alert\(t\(BROUGHT_IN_COPY\.confirmTitle\), t\(BROUGHT_IN_COPY\.confirmBody\(batch\)\)/);
  });

  it('words are Chinese in Chinese and English in English', () => {
    for (const value of Object.values(BROUGHT_IN_COPY)) {
      if (typeof value === 'function') continue;
      expect(value.zh).toMatch(/[\u3400-\u9fff]/);
      expect(value.en).not.toMatch(/[\u3400-\u9fff]/);
    }
  });
});
