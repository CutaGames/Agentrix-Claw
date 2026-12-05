/**
 * fix7 F-1 (C-121): on iOS, after 「撤销」 on a Pass under 「你发出去的通行证」, the share link below still read
 * 「有效 · 收回链接」, even after leaving the passport page and coming back.
 *
 * The server was right: revoking only the Pass already closes the link for visitors (410 share_revoked) and its share
 * list says revoked (backend agent-pass.adapters.spec). The phone did not read again: revoking a Pass only refreshed the
 * Passes card, and the app-wide five-minute staleTime kept the old share list when the page opened again.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { QueryClient } from '@tanstack/react-query';

const apiFetch = jest.fn() as jest.MockedFunction<(path: string, options?: RequestInit) => Promise<any>>;
jest.mock('../api', () => ({
  apiFetch: (p: string, options?: RequestInit) => apiFetch(p, options),
  getApiConfig: () => ({ baseUrl: 'https://api.example.test/api', token: 't' }),
}));

import {
  AGENT_PASSES_QUERY_KEY,
  listPassportShares,
  passportSharesQueryKey,
  planPassportShareTightening,
  readPassesAndSharesAgain,
} from '../passportShares';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const AGENT = '75e5c531-4c1e-4d6a-9b0a-3f2e1d0c9b8a';

describe('after a Pass or a link changes, both lists read again', () => {
  it('marks the Passes list and every share list stale, and nothing else', async () => {
    const client = new QueryClient();
    const keys = [[...AGENT_PASSES_QUERY_KEY], passportSharesQueryKey(AGENT), passportSharesQueryKey('other-agent'), ['four-zone', 'income', AGENT]];
    for (const key of keys) client.setQueryData(key, { seen: true });
    await readPassesAndSharesAgain(client);
    expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, true, false]);
    client.clear();
  });

  it('a link the server reports revoked (its Pass was revoked) shows as revoked and offers no tightening', async () => {
    apiFetch.mockResolvedValueOnce({
      success: true,
      data: {
        items: [{
          shareId: 'shr_1', audience: 'public', fields: ['persona'], label: null, status: 'revoked', createdAt: '2026-12-03T00:00:00Z',
          expiresAt: '2026-12-10T00:00:00Z', revokedAt: '2026-12-03T05:00:00Z', accessCount: 0, firstAccessedAt: null, lastAccessedAt: null, viewerAgentRef: null,
        }],
      },
    });
    const [share] = await listPassportShares(AGENT, Date.parse('2026-12-03T06:00:00Z'));
    expect(share.status).toBe('revoked');
    expect(planPassportShareTightening(share, { kind: 'shorten_to_7d' })).toEqual({ ok: false, reason: 'not_active' });
    expect(planPassportShareTightening(share, { kind: 'hide_field', field: 'persona' })).toEqual({ ok: false, reason: 'not_active' });
  });

  it('the cards are wired that way: revoke and create on the Passes card, revoke on the share list, and both read on every open', () => {
    const card = read('src/components/AgentPassCard.tsx');
    const revoke = card.slice(card.indexOf('const revoke = async'), card.indexOf('return (', card.indexOf('const revoke = async')));
    expect(revoke).toContain('await readPassesAndSharesAgain(queryClient);');
    const create = card.slice(card.indexOf('const createIssue = async'), card.indexOf('const choicesLocked'));
    expect(create).toContain('await readPassesAndSharesAgain(queryClient);');
    expect(card).toContain("queryFn: () => mobileAgentPassClient().list(), retry: 0, refetchOnMount: 'always'");

    const screen = read('src/screens/four-zone/TwinPassportScreen.tsx');
    const sharesQuery = screen.slice(screen.indexOf('const shares = useQuery({'), screen.indexOf('const revoke = useMutation'));
    expect(sharesQuery).toContain("refetchOnMount: 'always'");
    const revokeLink = screen.slice(screen.indexOf('const revoke = useMutation'), screen.indexOf('const tighten = useMutation'));
    expect(revokeLink).toContain('onSettled: () => void readPassesAndSharesAgain(queryClient)');
    // 「收回」 is only offered on a link the server still calls active.
    expect(screen).toMatch(/\{share\.status === 'active' \? \(\s*<TouchableOpacity\s*style=\{styles\.revokeButton\}/);
  });
});
