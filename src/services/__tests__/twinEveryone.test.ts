/**
 * 人人都有分身 v1 on the phone (E116): read the one-tap home, make the twin in one tap, and fall
 * back to the old start card whenever the server has no everyone flow.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { createTwinEveryone, fetchTwinEveryoneHome, getTwinEveryoneWebUrl, readTwinEveryoneHome } from '../twinEveryone';

const BASE = 'https://api.example.test/api';
const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const base = { baseUrl: BASE, token: 'tok' };

type Route = { status: number; body: unknown } | 'throw';
function transport(routes: Record<string, Route>): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      const route = routes[`${request.method} ${request.path.replace(BASE, '')}`];
      if (!route) return { status: 599, headers: {}, body: undefined };
      if (route === 'throw') throw new Error('offline');
      return { status: route.status, headers: {}, body: route.body };
    },
  };
}

const readyHome = {
  schemaVersion: 1,
  status: 'ready',
  twin: {
    agentAccountId: AGENT,
    profileState: 'ready_private',
    stopped: false,
    displayName: '小周',
    intro: '',
    knowledge: { points: 0, level: 0, hasIntro: false, answeredQuestions: 0, notes: 0, linkedImports: 0 },
    nextQuestion: null,
    answers: [],
    notes: [],
    boundaries: [],
    pendingQuestions: [],
    publicCard: { state: 'private', displayName: null, shareRoute: null, visitorAnswersLast24h: 0, visitorDailyCap: 30, canPublish: true },
    proSettingsRoute: `/agents/${AGENT}/twin?view=pro`,
  },
};

describe('twinEveryone', () => {
  it('reads the home and treats a missing or switched-off flow as absent', async () => {
    const t = transport({ 'GET /v1/me/twin': { status: 200, body: { success: true, data: { schemaVersion: 1, status: 'no_twin', agentAccountId: null } } } });
    expect(await fetchTwinEveryoneHome({ ...base, transport: t })).toEqual({ kind: 'ready', home: { schemaVersion: 1, status: 'no_twin', agentAccountId: null } });
    expect(t.calls[0].headers?.Authorization).toBe('Bearer tok');
    expect(readTwinEveryoneHome(404, undefined)).toEqual({ kind: 'absent' });
    expect(readTwinEveryoneHome(503, { code: 'digital_twin_capability_unavailable' })).toEqual({ kind: 'absent' });
    expect(readTwinEveryoneHome(200, { success: true, data: { schemaVersion: 1, status: 'unavailable', reasonCode: 'flag_off' } })).toEqual({ kind: 'absent' });
    expect(readTwinEveryoneHome(200, { success: true, data: { schemaVersion: 1, status: 'ready' } }).kind).toBe('error');
    expect(await fetchTwinEveryoneHome({ baseUrl: BASE, token: '', transport: t })).toEqual({ kind: 'unauthorized' });
  });

  it('L9.2 G1/G6a: a licensed agent\'s home carries a `regulated` block; the phone reads it and a malformed one is a contract error; no block is the home it always was', () => {
    const regulated = {
      ceaIdentity: { nameOnRegister: 'TAN AH KOW', registrationNumber: 'R012345A', agencyName: 'Lion Realty Pte Ltd', agencyLicenseNumber: 'L3008899K', registeredPhone: '+65 6123 4567', checkedOn: '2026-11-04' },
      agencyReviewDigest: 'a'.repeat(64),
      agencyReviewedOn: '2026-11-04',
      frozen: true,
    };
    const withBlock = readTwinEveryoneHome(200, { success: true, data: { ...readyHome, twin: { ...readyHome.twin, regulated, publicCard: { ...readyHome.twin.publicCard, canPublish: false, blockedBy: 'twin_everyone:agency_review_missing' } } } });
    expect(withBlock.kind).toBe('ready');
    if (withBlock.kind === 'ready') {
      expect(withBlock.home.twin?.regulated?.frozen).toBe(true);
      expect(withBlock.home.twin?.publicCard.blockedBy).toBe('twin_everyone:agency_review_missing');
    }
    const notYet = readTwinEveryoneHome(200, { success: true, data: { ...readyHome, twin: { ...readyHome.twin, regulated: { ...regulated, ceaIdentity: null, agencyReviewedOn: null, frozen: false } } } });
    expect(notYet.kind).toBe('ready');
    for (const bad of [{ ...regulated, agencyReviewDigest: 'abcd1234' }, { ...regulated, frozen: 'yes' }, { ...regulated, agencyReviewedOn: '04/11/2026' }, 'x']) {
      expect(readTwinEveryoneHome(200, { success: true, data: { ...readyHome, twin: { ...readyHome.twin, regulated: bad } } }).kind).toBe('error');
    }
    const plain = readTwinEveryoneHome(200, { success: true, data: readyHome });
    expect(plain.kind).toBe('ready');
    if (plain.kind === 'ready') expect(Object.keys(plain.home.twin ?? {})).not.toContain('regulated');
  });
  it('makes the twin in one tap for the linked Agent, with an Idempotency-Key', async () => {
    const t = transport({ 'POST /v1/me/twin': { status: 200, body: { success: true, data: { status: 'applied', value: readyHome, operationRef: { kind: 'operation', id: 'op' } } } } });
    const result = await createTwinEveryone(AGENT, 'key-1', { ...base, transport: t });
    expect(result.kind).toBe('ready');
    expect(t.calls[0].body).toEqual({ schemaVersion: 1, agentAccountId: AGENT });
    expect(t.calls[0].headers?.['Idempotency-Key']).toBe('key-1');
  });

  it('leaves the choice of Agent to the owner and never sends an unsafe id', async () => {
    const t = transport({
      'POST /v1/me/twin': { status: 200, body: { success: true, data: { status: 'rejected', reasonCode: 'invalid_request', retryable: false, blockedBy: 'twin_everyone:agent_choice_required' } } },
    });
    expect(await createTwinEveryone('../etc', 'key-2', { ...base, transport: t })).toEqual({ kind: 'choice_required' });
    expect(t.calls[0].body).toEqual({ schemaVersion: 1 });
    expect(await createTwinEveryone(null, 'key-3', { ...base, transport: transport({ 'POST /v1/me/twin': 'throw' }) })).toEqual({ kind: 'error', reason: 'network' });
  });

  it('opens the Web home for everything else: the four-zone 分身名片 page through the shared zone link (O-09)', () => {
    expect(getTwinEveryoneWebUrl('https://www.agentrix.top/')).toBe('https://www.agentrix.top/go/twin/card');
  });

  it('O-09: the page exists on the web and shows the same one-tap home the old /console/twin did', () => {
    const root = path.resolve(__dirname, '..', '..', '..');
    const web = (rel: string) => fs.readFileSync(path.join(root, 'frontend', rel), 'utf8');
    // /go/<zone>/<tab> is a page, and twin/card goes to /agents/<home Agent>/twin
    expect(fs.existsSync(path.join(root, 'frontend', 'pages', 'go', '[...path].tsx'))).toBe(true);
    expect(web('lib/navigation/nav-catalog.ts')).toContain('card: { suffix: "/twin" },');
    expect(web('pages/agents/[agentId]/twin/index.tsx')).toContain('return <TwinWorkspace />;');
    expect(web('components/digital-twin/TwinWorkspace.tsx')).toContain('<TwinEveryoneHome agentAccountId={context.agent.id} />');
    expect(web('pages/console/twin.tsx')).toContain('TwinEveryoneHome');
  });

  it('O-09: no phone page links the old /console/twin; the /console links left have no four-zone page on the web yet', () => {
    const root = path.resolve(__dirname, '..', '..', '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!['__tests__', '__mocks__'].includes(entry.name)) walk(p);
        } else if (/\.(ts|tsx)$/.test(entry.name)) files.push(p);
      }
    };
    walk(path.join(root, 'src'));
    const links = new Set<string>();
    for (const file of files) {
      const code = fs.readFileSync(file, 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      for (const match of code.matchAll(/[`'"](?:https:\/\/agentrix\.top)?\/console\/([a-z/-]+)/g)) links.add(match[1].replace(/\/$/, ''));
    }
    // 我的东西 (machine economy, moves with it, O-09) and the invite code on the old profile page.
    expect([...links].sort()).toEqual(['assets', 'assets/listings', 'settings/profile']);
    for (const page of ['pages/console/assets/[assetRef].tsx', 'pages/console/assets/listings/[listingRef].tsx', 'pages/console/settings/profile.tsx']) {
      expect([page, fs.existsSync(path.join(root, 'frontend', page))]).toEqual([page, true]);
    }
    expect(fs.existsSync(path.join(root, 'frontend', 'pages', 'agents', '[agentId]', 'assets'))).toBe(false);
  });
});
