/**
 * E362 B4「给分享的人回音」on the phone: under 「分享我的 Plopi」 the owner sees what the shared card brought in the last
 * 7 days (opens, people who asked, sign-ups), only when the server returns those numbers for the owner's own card.
 * Read as source where it is React Native: mobile jest renders no React Native.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { DEVELOPER_WORD_PATTERN_V1 } from '../../../shared/types/developer-words';
import type { TwinCardEchoV1 } from '../../../shared/types/twin-card-echo';
import {
  TWIN_CARD_ECHO_CAPABILITY,
  TWIN_CARD_ECHO_QUERY_KEY,
  TWIN_CARD_ECHO_WORDS,
  fetchTwinCardEcho,
  twinCardEchoLines,
} from '../twinCardEcho';

const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';
const BASE = 'https://api.example.test/api';
const base = { baseUrl: BASE, token: 'tok', now: () => '2026-12-10T10:00:00.000Z' };
const ECHO: TwinCardEchoV1 = { agentAccountId: AGENT, windowDays: 7, opens: 12, askers: 5, signups: 2 };

function transport(status: number, body: unknown, fail = false): HttpTransportV1 & { calls: HttpRequestV1[] } {
  const calls: HttpRequestV1[] = [];
  return {
    calls,
    async request(request: HttpRequestV1): Promise<HttpResponseV1> {
      calls.push(request);
      if (fail) throw new Error('offline');
      return { status, headers: {}, body };
    },
  };
}

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('fetchTwinCardEcho', () => {
  it("reads the owner's own numbers with the owner's sign-in, one GET to the contract's path", async () => {
    const t = transport(200, { success: true, data: { ...ECHO, visitors: ['v-1'] } });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: t })).resolves.toEqual({ kind: 'ready', data: ECHO, capturedAt: '2026-12-10T10:00:00.000Z' });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]).toMatchObject({ method: 'GET', path: `${BASE}/v1/growth/twin-card-echo?agentAccountId=${AGENT}` });
    expect(t.calls[0].headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Agentrix-Surface': 'mobile' });
    expect(t.calls[0].body).toBeUndefined();
  });

  it('sign-ups that are not counted come back as null', async () => {
    const t = transport(200, { success: true, data: { ...ECHO, signups: null } });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: t })).resolves.toMatchObject({ kind: 'ready', data: { ...ECHO, signups: null } });
  });

  it('404 (switched off, or not this account’s card) is a capability that is not there; other failures are failures', async () => {
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(404, { message: 'Cannot GET' }) })).resolves.toEqual({
      kind: 'unavailable',
      capability: TWIN_CARD_ECHO_CAPABILITY,
      reason: 'not_found',
    });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(401, {}) })).resolves.toMatchObject({ kind: 'unauthorized' });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(403, {}) })).resolves.toMatchObject({ kind: 'forbidden' });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(500, {}) })).resolves.toMatchObject({ kind: 'error', retryable: true });
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(200, {}, true) })).resolves.toMatchObject({ kind: 'error', retryable: true, reason: 'network' });
  });

  it('a reply the contract refuses, or one about another card, is not shown', async () => {
    for (const data of [{ ...ECHO, opens: -1 }, { ...ECHO, windowDays: 30 }, { ...ECHO, agentAccountId: '11111111-2222-4333-8444-555555555555' }, null]) {
      await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(200, { success: true, data }) })).resolves.toMatchObject({ kind: 'error', reason: 'twin_card_echo_malformed' });
    }
    await expect(fetchTwinCardEcho(AGENT, { ...base, transport: transport(200, { success: false, data: ECHO }) })).resolves.toMatchObject({ kind: 'error' });
  });

  it('without a sign-in or an account id nothing is sent', async () => {
    const t = transport(200, { success: true, data: ECHO });
    await expect(fetchTwinCardEcho(AGENT, { ...base, token: '', transport: t })).resolves.toMatchObject({ kind: 'unauthorized' });
    await expect(fetchTwinCardEcho('AGT-1759280400000-ab12', { ...base, transport: t })).resolves.toMatchObject({ kind: 'unavailable', reason: 'agent_account_required' });
    await expect(fetchTwinCardEcho('x/../y', { ...base, transport: t })).resolves.toMatchObject({ kind: 'unavailable', reason: 'agent_account_required' });
    expect(t.calls).toEqual([]);
  });
});

describe('the words', () => {
  it('three lines, numbers only; no sign-up line while sign-ups are not counted', () => {
    expect(twinCardEchoLines(ECHO)).toEqual([
      { id: 'opens', zh: '名片被打开 12 次', en: 'Card opened 12 times' },
      { id: 'askers', zh: '5 个人问过你的 Plopi', en: '5 people asked your Plopi' },
      { id: 'signups', zh: '2 个人经你的名片注册', en: '2 people signed up through your card' },
    ]);
    expect(twinCardEchoLines({ ...ECHO, opens: 1, askers: 1, signups: null })).toEqual([
      { id: 'opens', zh: '名片被打开 1 次', en: 'Card opened 1 time' },
      { id: 'askers', zh: '1 个人问过你的 Plopi', en: '1 person asked your Plopi' },
    ]);
    expect(TWIN_CARD_ECHO_WORDS).toEqual({
      title: { zh: '近 7 天', en: 'Last 7 days' },
      note: { zh: '只有你看得到这些数，看不到是谁。', en: 'Only you can see these numbers, and never who.' },
    });
  });

  it('the Chinese has no English word but the name Plopi, no developer word, no reward or money talk', () => {
    const zh = [...twinCardEchoLines(ECHO).map((line) => line.zh), TWIN_CARD_ECHO_WORDS.title.zh, TWIN_CARD_ECHO_WORDS.note.zh];
    for (const text of zh) {
      expect(text.replace(/Plopi/g, '')).not.toMatch(/[A-Za-z]/);
      expect(text).not.toMatch(DEVELOPER_WORD_PATTERN_V1);
      expect(text).not.toMatch(/邀请有奖|奖励|返现|返钱|佣金|红包|收入|钱/);
    }
  });
});

describe('on the 分身 page', () => {
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const echo = read('src/screens/four-zone/TwinShareEcho.tsx');
  const hasTwin = home.slice(home.indexOf('if (hasTwin) {'), home.indexOf('// Still finding out whether a twin exists'));
  const everyone = home.slice(home.indexOf("if (everyoneHome && everyoneHome.status !== 'unavailable') {"), home.indexOf('// No twin yet (T7 r1'));

  it('right under 「分享我的 Plopi」 and inside the same condition, so it is there only while the card can be shared', () => {
    const share = hasTwin.indexOf('testID="twin-home-share"');
    const block = hasTwin.indexOf('<TwinShareEcho agentAccountId={agentAccountId} />');
    expect(block).toBeGreaterThan(share);
    expect(block).toBeLessThan(hasTwin.indexOf(') : null}', share));
    expect(block).toBeLessThan(hasTwin.indexOf('testID="twin-home-just-made"'));
    const oneTap = everyone.indexOf('<TwinShareEcho agentAccountId={everyoneTwin.agentAccountId} />');
    expect(oneTap).toBeGreaterThan(everyone.indexOf('testID="twin-everyone-share"'));
    expect(oneTap).toBeLessThan(everyone.indexOf(') : null}', everyone.indexOf('testID="twin-everyone-share"')));
    expect(home.match(/<TwinShareEcho /g)).toHaveLength(2);
  });

  it('read again when the tab comes into view, when the app comes back, and on a pull', () => {
    expect([...TWIN_CARD_ECHO_QUERY_KEY]).toEqual(['four-zone', 'twin-card-echo']);
    expect(home).toContain('void queryClient.invalidateQueries({ queryKey: TWIN_CARD_ECHO_QUERY_KEY }, { cancelRefetch: false });');
    expect(home).toContain('queryClient.invalidateQueries({ queryKey: TWIN_CARD_ECHO_QUERY_KEY }),');
    expect(echo).toContain('queryKey: [...TWIN_CARD_ECHO_QUERY_KEY, agentAccountId],');
  });

  it('draws nothing until the server has returned the numbers: no spinner, no error line, no button', () => {
    expect(echo).toContain("const echo = query.data?.kind === 'ready' ? query.data.data : null;");
    expect(echo).toContain('if (!echo) return null;');
    expect(echo).not.toMatch(/ActivityIndicator|TouchableOpacity|onPress|Linking/);
    expect(echo).toContain('testID="twin-share-echo"');
  });
});
