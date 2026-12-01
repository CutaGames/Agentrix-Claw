/**
 * C-14 item 4 (three-end board): in the coordination window's guest round on staging, the chat page still drew 500s:
 * the desktop clipboard poll read GET /desktop-sync/state every 15 s and the budget strip read GET /v1/me/quota (plus
 * one retry), both with the guest token, and the server cannot look a guest id up (D-6). A guest holds a token but
 * is not signed in, so both reads now wait for a real account.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('a guest on the chat page reads nothing that needs an account', () => {
  it('a guest holds a token but is not signed in', () => {
    const store = read('src/stores/authStore.ts');
    expect(store).toContain('set({ token, isGuest: true, isAuthenticated: false });');
  });

  it('the desktop clipboard poll starts only for a signed-in account', () => {
    const chat = read('src/screens/agent/AgentChatScreen.tsx');
    const start = chat.indexOf('    if (!token || !signedIn) {\n      setRemoteClipboard(null);\n      return;\n    }\n');
    const end = chat.indexOf('  }, [token, signedIn]);', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const effect = chat.slice(start, end);
    expect(effect).toContain('await fetchLatestDesktopClipboard()');
    expect(effect).toContain('setInterval(pollDesktopClipboard, 15000)');
    expect(chat).not.toContain('    if (!token) {\n      setRemoteClipboard(null);');
    expect(chat.indexOf('const signedIn = useAuthStore((state) => state.isAuthenticated);')).toBeLessThan(start);
  });

  it('the budget strip reads quota and usage only for a signed-in account', () => {
    const bar = read('src/components/summon/LlmBudgetBar.tsx');
    expect(bar).toContain("import { useAuthStore } from '../../stores/authStore';");
    const hook = bar.indexOf('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(hook).toBeGreaterThan(-1);
    const queries = bar.split('useQuery({').slice(1);
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      expect(query.slice(0, query.indexOf('});'))).toContain('enabled: signedIn,');
    }
    expect(hook).toBeLessThan(bar.indexOf('useQuery({'));
  });

  it('the strip keeps every hook above its early returns', () => {
    const bar = read('src/components/summon/LlmBudgetBar.tsx');
    const hook = bar.indexOf('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(hook).toBeLessThan(bar.indexOf('    return null;'));
    expect(hook).toBeLessThan(bar.indexOf('if (!llmBudgetBarVisible('));
  });
});
