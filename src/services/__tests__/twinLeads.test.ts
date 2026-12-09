/**
 * M-15 (C-27, 11-22): a Visitor's contact reached the owner's notifications, but nothing on the phone led to it. The phone
 * now reads the same list as the Web twin home (W-22) and answers it the same way: a page under 分身, a line under
 * 「待复核」 on the twin home, and one card per contact not handled yet in 需要你 → 待我处理.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { digitalTwinLocalDayV1, digitalTwinUtcDayV1 } from '../../../shared/types/digital-twin-everyone';
import {
  decideTwinLead,
  fetchTwinLeads,
  normalizeTwinLead,
  twinLeadDecisionCopy,
  twinLeadDecisionPath,
  twinLeadMetaLine,
  twinLeadShortLine,
  twinLeadsLine,
  twinLeadsPath,
  type MobileTwinLead,
} from '../twinLeads';
import { buildMattersPending } from '../mattersPending';

const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const BASE = 'https://api.example.test/api';
const NOW = '2026-11-22T08:00:00.000Z';
const base = { baseUrl: BASE, token: 'tok', now: () => NOW };
const LEAD_A = '0b6f2c1e-1111-4a2b-8c3d-000000000001';
const LEAD_B = '0b6f2c1e-2222-4a2b-8c3d-000000000002';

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

function record(id: string, overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    record: 'interim_seed_lead',
    notAGrant: true,
    leadRef: { kind: 'lead', id },
    contact: { channel: 'email', value: 'visitor@example.test' },
    message: '想问开专用发票的事',
    state: 'new',
    retention: { expiresAt: '2027-02-20T08:21:00.000Z' },
    createdAt: '2026-11-22T08:21:00.000Z',
    updatedAt: '2026-11-22T08:21:00.000Z',
    ...overrides,
  };
}

const envelope = (value: unknown) => ({ success: true, data: { status: 'applied', value } });
const list = (...leads: unknown[]) => envelope({ schemaVersion: 1, leads, generatedAt: NOW });

const lead = (overrides: Partial<MobileTwinLead> = {}): MobileTwinLead => ({
  id: LEAD_A,
  state: 'new',
  channel: 'email',
  contact: 'visitor@example.test',
  message: '想问开专用发票的事',
  createdAt: '2026-11-22T08:21:00.000Z',
  leftOn: '2026-11-22',
  deletedOn: '2027-02-20',
  ...overrides,
});

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

describe('reading the contacts', () => {
  it('keeps what the list shows and drops deleted or malformed records', () => {
    expect(normalizeTwinLead(record(LEAD_A))).toEqual(lead());
    expect(normalizeTwinLead(record(LEAD_A, { state: 'deleted', contact: { channel: 'email', value: '[deleted]' } }))).toBeNull();
    expect(normalizeTwinLead(record(LEAD_A, { state: 'archived' }))).toBeNull();
    expect(normalizeTwinLead(record('../x'))).toBeNull();
    expect(normalizeTwinLead(record(LEAD_A, { contact: { channel: 'email', value: '  ' } }))).toBeNull();
    expect(normalizeTwinLead(record(LEAD_A, { contact: { channel: 'fax', value: '123' }, message: undefined }))).toMatchObject({ channel: 'other', message: '' });
  });

  it('finding 5: 留于 and 自动删除 are days on this phone’s calendar, not UTC days', () => {
    const early = record(LEAD_A, { createdAt: new Date(2026, 10, 22, 0, 30).toISOString(), retention: { expiresAt: new Date(2027, 1, 20, 23, 30).toISOString() } });
    expect(normalizeTwinLead(early)).toMatchObject({ leftOn: '2026-11-22', deletedOn: '2027-02-20' });
    expect(normalizeTwinLead(record(LEAD_A, { createdAt: 'not a time', retention: {} }))).toMatchObject({ leftOn: '', deletedOn: '' });
  });

  it('GETs the owner list with the bearer token, newest first', async () => {
    const older = record(LEAD_A, { createdAt: '2026-11-21T08:00:00.000Z' });
    const newer = record(LEAD_B, { createdAt: '2026-11-22T09:00:00.000Z' });
    const t = transport({ [`GET ${twinLeadsPath(AGENT)}`]: { status: 200, body: list(older, newer, record('0b6f2c1e-3333-4a2b-8c3d-000000000003', { state: 'deleted' })) } });
    const state = await fetchTwinLeads(AGENT, { ...base, transport: t });
    expect(t.calls[0]).toMatchObject({ method: 'GET', path: `${BASE}/v1/agents/${AGENT}/twin/leads` });
    expect(t.calls[0].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Agentrix-Surface': 'mobile' });
    expect(state.kind).toBe('ready');
    if (state.kind === 'ready') expect(state.data.leads.map((item) => item.id)).toEqual([LEAD_B, LEAD_A]);
  });

  it('says why when it cannot read', async () => {
    const run = (route: Route) => fetchTwinLeads(AGENT, { ...base, transport: transport({ [`GET ${twinLeadsPath(AGENT)}`]: route }) });
    await expect(run({ status: 401, body: {} })).resolves.toMatchObject({ kind: 'unauthorized' });
    await expect(run({ status: 503, body: { code: 'digital_twin_capability_unavailable', capability: 'offer_lead', reasonCode: 'flag_off' } })).resolves.toMatchObject({ kind: 'unavailable' });
    await expect(run('throw')).resolves.toMatchObject({ kind: 'error', retryable: true });
    await expect(run({ status: 200, body: envelope({ schemaVersion: 1 }) })).resolves.toMatchObject({ kind: 'error', reason: 'lead_list_malformed' });
    await expect(fetchTwinLeads('not an id', base)).resolves.toMatchObject({ kind: 'unavailable', reason: 'agent_account_required' });
    await expect(fetchTwinLeads(AGENT, { baseUrl: BASE, token: '', transport: transport({}) })).resolves.toMatchObject({ kind: 'unauthorized' });
  });
});

describe('answering a contact', () => {
  const decisionKey = `POST ${twinLeadDecisionPath(AGENT, LEAD_A)}`;
  const decide = (route: Route, answer: 'accept' | 'reject' = 'accept') => {
    const t = transport({ [decisionKey]: route });
    return { t, outcome: decideTwinLead(AGENT, LEAD_A, answer, { ...base, transport: t }) };
  };

  it('POSTs exactly the action, the same request as the Web home', async () => {
    const { t, outcome } = decide({ status: 200, body: envelope(record(LEAD_A, { state: 'rejected' })) }, 'reject');
    await expect(outcome).resolves.toEqual({ kind: 'done' });
    expect(t.calls[0]).toMatchObject({ method: 'POST', path: `${BASE}/v1/agents/${AGENT}/twin/leads/${LEAD_A}/decision`, body: { schemaVersion: 1, action: 'reject' } });
  });

  it('tells an answer given elsewhere, a contact that is gone, and a failure apart', async () => {
    await expect(decide({ status: 409, body: { code: 'digital_twin_version_conflict' } }).outcome).resolves.toEqual({ kind: 'stale', reason: 'already_answered' });
    await expect(decide({ status: 404, body: {} }).outcome).resolves.toEqual({ kind: 'stale', reason: 'gone' });
    await expect(decide({ status: 200, body: { success: true, data: { status: 'rejected', reasonCode: 'invalid_request' } } }).outcome).resolves.toEqual({ kind: 'stale', reason: 'gone' });
    await expect(decide({ status: 500, body: {} }).outcome).resolves.toEqual({ kind: 'failed', reason: 'http_500', retryable: true });
    await expect(decide('throw').outcome).resolves.toEqual({ kind: 'failed', reason: 'network', retryable: true });
  });

  it('sends nothing for another action, a bad id or without a token', async () => {
    const t = transport({});
    await expect(decideTwinLead(AGENT, LEAD_A, 'delete' as never, { ...base, transport: t })).resolves.toEqual({ kind: 'blocked', reason: 'lead_ref_invalid' });
    await expect(decideTwinLead(AGENT, '../x', 'accept', { ...base, transport: t })).resolves.toEqual({ kind: 'blocked', reason: 'lead_ref_invalid' });
    await expect(decideTwinLead(AGENT, LEAD_A, 'accept', { baseUrl: BASE, token: '', transport: t })).resolves.toEqual({ kind: 'blocked', reason: 'authentication_required' });
    expect(t.calls).toHaveLength(0);
  });

  it('says what happened in the Web home words', () => {
    expect(twinLeadDecisionCopy({ kind: 'done' }, 'accept')).toEqual({ tone: 'ok', text: { zh: '已接受。用这条联系方式回复对方就行。', en: 'Accepted. Reply to them through this contact.' } });
    expect(twinLeadDecisionCopy({ kind: 'done' }, 'reject').text.zh).toBe('已标为不接受。');
    expect(twinLeadDecisionCopy({ kind: 'stale', reason: 'already_answered' }, 'accept')).toMatchObject({ tone: 'problem' });
    expect(twinLeadDecisionCopy({ kind: 'failed', reason: 'network', retryable: true }, 'accept').text.zh).toContain('连不上服务器');
  });
});

describe('the lines the phone shows', () => {
  it('counts like the Web home line', () => {
    expect(twinLeadsLine([lead()]).zh).toBe('别人给你留了 1 条联系方式，1 条还没处理。');
    expect(twinLeadsLine([lead({ state: 'accepted' }), lead({ id: LEAD_B, state: 'rejected' })])).toEqual({ zh: '别人给你留了 2 条联系方式。', en: 'People left you 2 contacts.' });
  });

  it('puts state, channel and dates above each contact, and only channel and day on the card', () => {
    expect(twinLeadMetaLine(lead()).zh).toBe('还没处理 · 邮箱 · 留于 2026-11-22，2027-02-20 自动删除');
    expect(twinLeadShortLine(lead({ channel: 'wechat' }))).toEqual({ zh: '微信 · 留于 2026-11-22', en: 'WeChat · left 2026-11-22' });
  });
});

describe('需要你 → 待我处理', () => {
  it('lists each contact not handled yet, without the contact itself, ahead of the questions', () => {
    const items = buildMattersPending({
      twinQuestions: [{ reviewRef: 'rv1', question: '周末开门吗', askedAt: '2026-11-22T09:00:00.000Z' } as never],
      twinLeads: [lead(), lead({ id: LEAD_B, state: 'accepted' })],
      now: Date.parse(NOW),
    });
    expect(items.map((item) => item.key)).toEqual([`twin_lead:${LEAD_A}`, 'twin_question:rv1']);
    expect(items[0]).toMatchObject({ kind: 'twin_lead', title: '想问开专用发票的事', detail: null });
    expect(JSON.stringify(items)).not.toContain('visitor@example.test');
  });

  it('the card opens the page; a failed read says so', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(matters).toContain('twinLeads: twinLeads.leads,');
    expect(matters).toContain("navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinLeads', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false } })");
    expect(matters).toMatch(/testID=\{`matters-twin-lead-\$\{item\.id\}`\}/);
    expect(matters).toContain('testID="matters-pending-leads-error"');
  });
});

describe('the page and the twin home line', () => {
  const page = read('src/screens/four-zone/TwinLeadsScreen.tsx');
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');

  it('is registered under 分身', () => {
    const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    expect(nav).toContain("import { TwinLeadsScreen } from '../../screens/four-zone/TwinLeadsScreen';");
    expect(nav).toContain('  TwinLeads: { back?: TwinBackTo } | undefined;');
    expect(nav).toContain('<TwinStack.Screen name="TwinLeads" component={TwinLeadsScreen}');
  });

  it('answers only the contacts not handled yet, and the contact can be copied', () => {
    expect(page).toMatch(/\{lead\.state === 'new' \? \(\n\s+<View style=\{styles\.row\}>/);
    expect(page).toContain("onPress={() => void answer(lead, 'accept')}");
    expect(page).toContain("onPress={() => void answer(lead, 'reject')}");
    expect(page).toMatch(/<Text style=\{styles\.cardTitle\} selectable testID=\{`twin-leads-contact-\$\{lead\.id\}`\}>/);
  });

  it('says how an answer went on the contact it was about, as the Web does (C-29 ⑤)', () => {
    expect(page).toContain('setNotice({ leadId: lead.id, ...twinLeadDecisionCopy(outcome, choice) });');
    expect(page).toMatch(/\{notice\?\.leadId === lead\.id \? \(\n\s+<Text style=\{notice\.tone === 'ok' \? styles\.ok : styles\.problem\} accessibilityLiveRegion="polite"/);
    expect(page.indexOf('notice?.leadId === lead.id')).toBeGreaterThan(page.indexOf('{leads.map((lead) => ('));
    expect(page.match(/twin-leads-notice-/g)).toHaveLength(1);
  });

  it('the twin home shows the line under 「待复核」 only when someone left a contact, and it opens the page', () => {
    const review = home.indexOf('testID="twin-home-review"');
    const leads = home.indexOf('testID="twin-home-leads"');
    expect(review).toBeGreaterThan(0);
    expect(leads).toBeGreaterThan(review);
    expect(home).toMatch(/\{twinLeads\.leads\.length > 0 \? \(\n\s+<TouchableOpacity\n\s+style=\{styles\.row\}\n\s+onPress=\{\(\) => navigation\.navigate\('TwinLeads'\)\}/);
    expect(home).toContain("void queryClient.invalidateQueries({ queryKey: ['four-zone', 'twin-leads'] }, { cancelRefetch: false });");
  });
});

describe('finding 5, W-21: the card and a contact are dated by the reader’s own calendar everywhere', () => {
  it('the shared rule gives the local day, keeps a plain date and says nothing for what it cannot read', () => {
    for (const [hour, minute] of [[0, 30], [7, 47], [23, 30]]) {
      expect(digitalTwinLocalDayV1(new Date(2026, 10, 22, hour, minute).toISOString())).toBe('2026-11-22');
    }
    expect(digitalTwinLocalDayV1('2026-11-22')).toBe('2026-11-22');
    expect(digitalTwinLocalDayV1('2026-02-30')).toBe('');
    expect(digitalTwinLocalDayV1('not a time')).toBe('');
    expect(digitalTwinLocalDayV1(undefined)).toBe('');
  });

  it('W-29: the UTC day a server and a browser both draw before the page is mounted reads times and dates the same way', () => {
    expect(digitalTwinUtcDayV1('2026-11-21T20:00:00.000Z')).toBe('2026-11-21');
    expect(digitalTwinUtcDayV1('2026-11-22T07:47:00+08:00')).toBe('2026-11-21');
    expect(digitalTwinUtcDayV1('2026-11-22')).toBe('2026-11-22');
    expect(digitalTwinUtcDayV1('2026-02-30')).toBe('');
    expect(digitalTwinUtcDayV1('not a time')).toBe('');
    expect(digitalTwinUtcDayV1(undefined)).toBe('');
  });

  it('the visitor’s card page and both Web contact lists use it instead of the first ten characters of the UTC time', () => {
    const card = read('frontend/components/digital-twin/PublicTwinSection.tsx');
    expect(card).toContain('const updatedOn = mounted ? digitalTwinLocalDayV1(projection.projectedAt) : digitalTwinUtcDayV1(projection.projectedAt);');
    expect(card).toContain('expires: digitalTwinLocalDayV1(result.data.value.retentionExpiresAt)');
    expect(card).not.toMatch(/(projectedAt|retentionExpiresAt)\.slice\(0, 10\)/);
    for (const file of ['frontend/components/digital-twin/TwinEveryoneHome.tsx', 'frontend/components/digital-twin/TwinWorkspace.tsx']) {
      const source = read(file);
      expect(source).toContain('${digitalTwinLocalDayV1(lead.createdAt)}');
      expect(source).toContain('${digitalTwinLocalDayV1(lead.retention.expiresAt)}');
      expect(source).not.toMatch(/lead\.(createdAt|retention\.expiresAt)\.slice\(0, 10\)/);
    }
  });
});
