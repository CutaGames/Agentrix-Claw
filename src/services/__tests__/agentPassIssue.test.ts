/**
 * C-121 F1 item 4 (T-23): new Pass on the phone (a passport share link, preview + digest + step-up), list, explain and
 * revoke. Reverse tests: switch off is as before; only the owner's own Agent path; a failure creates nothing more.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  AGENT_PASS_ISSUE_AUDIENCE_WORDS,
  AGENT_PASS_ISSUE_FIELD_WORDS,
  AGENT_PASS_ISSUE_WORDS,
  agentPassIssueEnabled,
  agentPassIssueRequest,
  createAgentPassIssueClient,
  runAgentPassIssue,
  type AgentPassIssueClient,
} from '../agentPassIssue';
import { createMobileAgentPassClient } from '../agentPass';
import { PASSPORT_SHARE_FIELDS_DEFAULT, validatePassportShareRequest } from '../../../shared/types/agent-passport';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');
const URL = 'https://agentrix.top/share/agent/AGT-1?g=tok';

function fakeFetch(answers: Array<unknown | Error>) {
  const calls: Array<{ path: string; body: unknown }> = [];
  const fetcher = (async (p: string, init?: RequestInit) => {
    calls.push({ path: p, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  }) as never;
  return { calls, fetcher };
}
const httpError = (status: number, code: string) => Object.assign(new Error(code), { status, code });

describe('the switch', () => {
  it('is on only with EXPO_PUBLIC_AGENT_PASS_ISSUE=1 inside an agent pass build', () => {
    expect(agentPassIssueEnabled(true, '1')).toBe(true);
    expect(agentPassIssueEnabled(false, '1')).toBe(false);
    expect(agentPassIssueEnabled(true, undefined)).toBe(false);
    expect(agentPassIssueEnabled(true, 'true')).toBe(false);
    expect(read('src/services/agentPassIssue.ts')).toContain('process.env.EXPO_PUBLIC_AGENT_PASS_ISSUE');
  });

  it('with it off the card is as before: no new-Pass button, no step-up sheet, and the passport helper keeps its words', () => {
    const card = read('src/components/AgentPassCard.tsx');
    expect(card).toContain('const canIssue = AGENT_PASS_ISSUE_ENABLED && !!agentAccountId;');
    for (const piece of ['{canIssue && issue.kind === \'closed\' ? (', '{canIssue && issue.kind !== \'closed\' ? (', '{canIssue ? (\n        <StepUpSheet']) {
      expect(card).toContain(piece);
    }
    const screen = read('src/screens/four-zone/TwinPassportScreen.tsx');
    expect(screen).toContain('手机上只能收紧：收回链接、隐藏某项内容、缩短有效期。新建链接、公开更多字段、延长有效期要在网页上预览并确认。');
    expect(screen).toContain('<AgentPassCard agentAccountId={agentAccountId} />');
  });
});

describe('the request and the words', () => {
  it('asks for the audience’s default fields, an end of 7 or 30 days, no label; the shared validator accepts it', () => {
    for (const audience of ['public', 'partner', 'agent'] as const) {
      for (const expiresIn of ['7d', '30d'] as const) {
        const request = agentPassIssueRequest(audience, expiresIn);
        expect(request.fields).toEqual([...PASSPORT_SHARE_FIELDS_DEFAULT[audience]]);
        expect(request.fields).not.toContain('exactCounts');
        expect(validatePassportShareRequest(request).ok).toBe(true);
      }
    }
  });

  it('says 撤销后对方马上读不到了 before revoking, and every Chinese line is Chinese', () => {
    expect(read('src/components/AgentPassCard.tsx')).toContain('撤销后对方马上读不到了。');
    const zh = [
      ...Object.values(AGENT_PASS_ISSUE_WORDS).map((w) => w.zh),
      ...Object.values(AGENT_PASS_ISSUE_AUDIENCE_WORDS).map((w) => w.zh),
      ...Object.values(AGENT_PASS_ISSUE_FIELD_WORDS).map((w) => w.zh),
    ];
    for (const line of zh) expect(line.replace(/Agent|DID/g, '')).not.toMatch(/[A-Za-z]/);
  });
});

describe('only the owner’s own Agent', () => {
  it('previews and creates under /agent-accounts/<own id>/passport/shares and sends the digest it was shown', async () => {
    const { calls, fetcher } = fakeFetch([{ success: true, data: { visibility: { previewDigest: 'd1' } } }, { success: true, data: { url: URL } }]);
    const client = createAgentPassIssueClient('agent-own-1', fetcher);
    const request = agentPassIssueRequest('public', '7d');
    const preview = await client.preview(request);
    expect(preview.previewDigest).toBe('d1');
    expect(await client.create(request, preview.previewDigest)).toEqual({ url: URL });
    expect(calls.map((c) => c.path)).toEqual(['/agent-accounts/agent-own-1/passport/shares/preview', '/agent-accounts/agent-own-1/passport/shares']);
    expect(calls[1].body).toEqual({ ...request, previewDigest: 'd1' });
    // No owner, user or other account in the body: the server takes the owner from the sign-in.
    expect(Object.keys(calls[1].body as object).sort()).toEqual(['audience', 'expiresIn', 'fields', 'label', 'previewDigest']);
  });

  it('refuses an unsafe Agent id before any request', () => {
    const { calls, fetcher } = fakeFetch([]);
    expect(() => createAgentPassIssueClient('../other/x', fetcher)).toThrow();
    expect(() => createAgentPassIssueClient('', fetcher)).toThrow();
    expect(calls).toHaveLength(0);
  });

  it('someone else’s Pass: the list is what the server returns for the sign-in, and a revoke the server does not find fails closed', async () => {
    const requests: string[] = [];
    const client = createMobileAgentPassClient({
      transport: { request: async (r: { path: string }) => { requests.push(r.path); return { status: 404, headers: {}, body: { code: 'AGENT_PASS_NOT_FOUND' } }; } } as never,
      baseUrl: 'https://api.example.test/api',
      token: () => 't',
    });
    await expect(client.revoke(`pass_${'a'.repeat(32)}`)).rejects.toMatchObject({ failure: 'closed' });
    await expect(client.revoke('pass_of_someone/../x')).rejects.toMatchObject({ failure: 'invalid' });
    expect(requests).toEqual([`https://api.example.test/api/agent-passes/pass_${'a'.repeat(32)}/revoke`]);
  });

  it('C-121 review L3: 对方会看到 lists the server preview’s view.fields, and falls back to the request when it is unreadable', async () => {
    const request = agentPassIssueRequest('public', '7d');
    const { fetcher } = fakeFetch([
      { data: { view: { fields: ['persona', 'not_a_field', 7] }, visibility: { previewDigest: 'd1' } } },
      { data: { view: { fields: 'persona' }, visibility: { previewDigest: 'd2' } } },
      { data: { visibility: { previewDigest: 'd3' } } },
    ]);
    const client = createAgentPassIssueClient('agent-own-1', fetcher);
    expect(await client.preview(request)).toEqual({ previewDigest: 'd1', fields: ['persona'] });
    expect((await client.preview(request)).fields).toEqual(request.fields);
    expect((await client.preview(request)).fields).toEqual(request.fields);
  });

  it('C-121 review L2: confirm sends the request that was previewed, and the choices are locked while previewing or creating', () => {
    const card = read('src/components/AgentPassCard.tsx');
    expect(card).toContain("setIssue({ kind: 'previewed', preview: await createAgentPassIssueClient(agentAccountId!).preview(request), request });");
    expect(card).toContain('onPress={() => void createIssue(issue.preview, issue.request)}');
    expect(card).toMatch(/request,\n\s+previewDigest: preview\.previewDigest,/);
    expect(card).not.toContain('request: agentPassIssueRequest(audience, expiresIn)');
    expect(card).toContain("const choicesLocked = issue.kind === 'previewing' || issue.kind === 'creating';");
    expect(card).toContain('disabled={choicesLocked} onPress={onPress}');
  });

  it('a link that is not https or a preview with no digest is not trusted', async () => {
    const { fetcher } = fakeFetch([{ data: { visibility: {} } }, { data: { url: 'http://evil.test/x' } }]);
    const client = createAgentPassIssueClient('agent-own-1', fetcher);
    await expect(client.preview(agentPassIssueRequest('public', '7d'))).rejects.toMatchObject({ code: 'unreadable' });
    await expect(client.create(agentPassIssueRequest('public', '7d'), 'd1')).rejects.toMatchObject({ code: 'unreadable' });
  });
});

describe('runAgentPassIssue', () => {
  const request = agentPassIssueRequest('agent', '30d');
  const clientOf = (answers: Array<{ url: string } | Error>) => {
    let sent = 0;
    const client: AgentPassIssueClient = {
      preview: async () => ({ previewDigest: 'd1', fields: request.fields }),
      create: async () => {
        sent += 1;
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next as { url: string };
      },
    };
    return { client, sent: () => sent };
  };

  it('makes it at once when the sign-in is recent', async () => {
    const { client, sent } = clientOf([{ url: URL }]);
    let asked = 0;
    expect(await runAgentPassIssue({ client, request, previewDigest: 'd1', confirmStepUp: async () => { asked += 1; return true; } })).toEqual({ kind: 'made', url: URL });
    expect([sent(), asked]).toEqual([1, 0]);
  });

  it('asks to confirm it is you once on STEP_UP_REQUIRED, then sends the same request once more', async () => {
    const { client, sent } = clientOf([httpError(403, 'STEP_UP_REQUIRED'), { url: URL }]);
    expect(await runAgentPassIssue({ client, request, previewDigest: 'd1', confirmStepUp: async () => true })).toEqual({ kind: 'made', url: URL });
    expect(sent()).toBe(2);
  });

  it('fails closed: cancelled step-up sends nothing more, a second step-up is a failure, a digest mismatch asks to preview again', async () => {
    const cancelled = clientOf([httpError(403, 'STEP_UP_REQUIRED')]);
    expect(await runAgentPassIssue({ client: cancelled.client, request, previewDigest: 'd1', confirmStepUp: async () => false })).toEqual({ kind: 'failed', failure: 'cancelled' });
    expect(cancelled.sent()).toBe(1);
    const twice = clientOf([httpError(403, 'STEP_UP_REQUIRED'), httpError(403, 'STEP_UP_REQUIRED')]);
    expect(await runAgentPassIssue({ client: twice.client, request, previewDigest: 'd1', confirmStepUp: async () => true })).toEqual({ kind: 'failed', failure: 'failed' });
    expect(twice.sent()).toBe(2);
    const changed = clientOf([httpError(409, 'VISIBILITY_PREVIEW_MISMATCH')]);
    expect(await runAgentPassIssue({ client: changed.client, request, previewDigest: 'd1', confirmStepUp: async () => true })).toEqual({ kind: 'failed', failure: 'changed' });
    const other = clientOf([httpError(403, 'AGENT_PASS_INVALID')]);
    expect(await runAgentPassIssue({ client: other.client, request, previewDigest: 'd1', confirmStepUp: async () => true })).toEqual({ kind: 'failed', failure: 'failed' });
    expect(other.sent()).toBe(1);
  });
});
