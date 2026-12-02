/**
 * C-105 #8 (lane-friends FR-21): on iOS, after A signed out and G signed in on the same phone, 「约谁」 still listed A's
 * friends until the app was restarted. Every server answer is in the one query cache (kept 5 minutes) under keys that do
 * not name the account, and signing out left it, the tab counts and the API client's token in place.
 *
 * Now leaving an account (signing out, or signing in as another account) forgets the query cache, the tab counts, the
 * local notice list and the Agent picked on screen; 退出登录 also takes the token out of the API client; and signing in
 * as another account never keeps the previous account's active Agent.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

// The real auth store loads the API client, which reads the platform lazily (see sessionGuard.test.ts).
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { accountKeyOf, conversationMirror, forgetPreviousAccount, watchAccountChanges, type AccountSnapshot } from '../accountSwitch';
import { clearConversation, consumePendingPrefill, getConversationSnapshot, publishConversation, setPendingPrefill } from '../conversationStore';
import { __resetMobilePushStateForTests, flushPendingMobilePush, handleMobilePushResponse } from '../mobilePush';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const FRIENDS_KEY = ['twin-huddle', 'friends'];
const A = { id: 'user-a', agentrixId: 'ax-a', roles: ['user'] };
const G = { id: 'user-g', agentrixId: 'ax-g', roles: ['user'] };

describe('who is signed in', () => {
  it('is the account id, a guest, or nobody', () => {
    expect(accountKeyOf({ user: { id: 'u1' }, isGuest: false })).toBe('user:u1');
    expect(accountKeyOf({ user: null, isGuest: true })).toBe('guest');
    expect(accountKeyOf({ user: null, isGuest: false })).toBeNull();
    expect(accountKeyOf({ user: { id: '' }, isGuest: false })).toBeNull();
  });

  it('forgets each time the signed-in account is left, never for the same account or from nobody', () => {
    const store = create<AccountSnapshot & { nickname?: string }>(() => ({ user: { id: 'a' }, isGuest: false }));
    const forget = jest.fn();
    const stop = watchAccountChanges(store, forget);
    store.setState({ nickname: 'A2' });
    store.setState({ user: { id: 'a' } });
    expect(forget).not.toHaveBeenCalled();
    store.setState({ user: { id: 'g' } });
    expect(forget).toHaveBeenCalledTimes(1);
    store.setState({ user: null });
    expect(forget).toHaveBeenCalledTimes(2);
    store.setState({ isGuest: true });
    expect(forget).toHaveBeenCalledTimes(2);
    store.setState({ user: { id: 'x' }, isGuest: false });
    expect(forget).toHaveBeenCalledTimes(3);
    stop();
    store.setState({ user: null });
    expect(forget).toHaveBeenCalledTimes(3);
  });

  it('forgetting empties the query cache, the tab counts and the local notices, and the Agent picked; keeps the push token', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(FRIENDS_KEY, [{ friendRef: 'rel:a1', label: 'QATwinB' }]);
    const notifications = create(() => ({ notifications: [{ id: 'n1' }] as unknown[], unreadCount: 3, approvalCount: 2, pushToken: 'push-1' }));
    const clearSelection = jest.fn();
    const conversation = { clear: jest.fn(), dropPrefill: jest.fn() };
    forgetPreviousAccount({ queryClient, notifications, agentSelection: { getState: () => ({ clearSelection }) }, conversation });
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(notifications.getState()).toEqual({ notifications: [], unreadCount: 0, approvalCount: 0, pushToken: 'push-1' });
    expect(clearSelection).toHaveBeenCalledTimes(1);
    expect(conversation.clear).toHaveBeenCalledTimes(1);
    expect(conversation.dropPrefill).toHaveBeenCalledTimes(1);
  });

  it('F-11 ①: the real conversation mirror is emptied, and a draft the bubble handed over is dropped', () => {
    const queryClient = new QueryClient();
    const notifications = create(() => ({ notifications: [] as unknown[], unreadCount: 0, approvalCount: 0 }));
    publishConversation({ sessionId: 's-a', agentName: 'A 的助手', messages: [{ id: 'm1', role: 'user', content: 'A 说的话', createdAt: 1 }], routing: 'cloud', busy: false });
    setPendingPrefill({ text: 'A 还没发出去的话', autoSend: true });
    forgetPreviousAccount({ queryClient, notifications, agentSelection: { getState: () => ({ clearSelection: () => undefined }) }, conversation: conversationMirror({ clearConversation, setPendingPrefill }) });
    expect(getConversationSnapshot()).toMatchObject({ sessionId: null, agentName: null, messages: [] });
    expect(consumePendingPrefill()).toBeNull();
  });
});

describe('wired to the real auth store', () => {
  function phone() {
    let app: any;
    jest.isolateModules(() => {
      app = {
        api: require('../api'),
        auth: require('../../stores/authStore'),
        notices: require('../../stores/notificationStore'),
        agents: require('../../stores/mobileAgentSelectionStore'),
      };
    });
    const queryClient = new QueryClient();
    app.api.setApiConfig({ baseUrl: 'https://api.example/api' });
    watchAccountChanges(app.auth.useAuthStore, () =>
      forgetPreviousAccount({
        queryClient,
        notifications: app.notices.useNotificationStore,
        agentSelection: app.agents.useMobileAgentSelectionStore,
        conversation: { clear: () => undefined, dropPrefill: () => undefined },
      }),
    );
    /** What A's pages left behind: A's friend list, A's tab counts, A's Agent picked. */
    const useAsA = () => {
      queryClient.setQueryData(FRIENDS_KEY, [{ friendRef: 'rel:a1', label: 'QATwinB' }]);
      app.notices.useNotificationStore.getState().setUnreadCount(4);
      app.notices.useNotificationStore.getState().setApprovalCount(1);
      app.agents.useMobileAgentSelectionStore.getState().selectAgent('agent-of-a');
    };
    const left = () => ({
      friends: queryClient.getQueryData(FRIENDS_KEY),
      queries: queryClient.getQueryCache().getAll().length,
      unread: app.notices.useNotificationStore.getState().unreadCount,
      approvals: app.notices.useNotificationStore.getState().approvalCount,
      agent: app.agents.useMobileAgentSelectionStore.getState().selectedAgentId,
    });
    return { app, queryClient, useAsA, left };
  }
  const nothing = { friends: undefined, queries: 0, unread: 0, approvals: 0, agent: undefined };

  it('退出登录 then G signs in: nothing of A is left, and the API client no longer holds A\'s token', async () => {
    const { app, useAsA, left } = phone();
    await app.auth.useAuthStore.getState().setAuth(A, 'tok-a');
    useAsA();
    await app.auth.useAuthStore.getState().clearAuth();
    expect(left()).toEqual(nothing);
    expect(app.api.getApiConfig().token).toBeUndefined();
    await app.auth.useAuthStore.getState().setAuth(G, 'tok-g');
    expect(left()).toEqual(nothing);
    expect(app.api.getApiConfig().token).toBe('tok-g');
  });

  it('signing in as G without signing out first forgets A too', async () => {
    const { app, useAsA, left } = phone();
    await app.auth.useAuthStore.getState().setAuth(A, 'tok-a');
    useAsA();
    await app.auth.useAuthStore.getState().setAuth(G, 'tok-g');
    expect(left()).toEqual(nothing);
  });

  it("G, who has no Agent yet, never gets A's Agent as the active one; A signing in again without the list keeps A's", async () => {
    const { app } = phone();
    const agentOfA = { id: 'inst-a', name: 'A 的助手', instanceUrl: 'https://x', status: 'active', deployType: 'cloud' };
    await app.auth.useAuthStore.getState().setAuth({ ...A, openClawInstances: [agentOfA] }, 'tok-a');
    expect(app.auth.useAuthStore.getState().activeInstance?.id).toBe('inst-a');
    await app.auth.useAuthStore.getState().setAuth(A, 'tok-a2');
    expect(app.auth.useAuthStore.getState().activeInstance?.id).toBe('inst-a');
    await app.auth.useAuthStore.getState().setAuth(G, 'tok-g');
    expect(app.auth.useAuthStore.getState().activeInstance).toBeNull();
  });

  it('the same account signing in again, or changing its nickname, keeps what is on screen', async () => {
    const { app, useAsA, left } = phone();
    await app.auth.useAuthStore.getState().setAuth(A, 'tok-a');
    useAsA();
    await app.auth.useAuthStore.getState().setAuth(A, 'tok-a2');
    app.auth.useAuthStore.getState().updateUser({ nickname: 'A 的新名字' });
    expect(left()).toMatchObject({ queries: 1, unread: 4, approvals: 1, agent: 'agent-of-a' });
  });

  it('a guest who then signs in, and the server ending the sign-in, forget too', async () => {
    const { app, useAsA, left } = phone();
    app.auth.useAuthStore.getState().setGuest('guest-tok');
    useAsA();
    await app.auth.useAuthStore.getState().setAuth(G, 'tok-g');
    expect(left()).toEqual(nothing);
    useAsA();
    expect(await app.auth.endExpiredSession('tok-g')).toBe(true);
    expect(left()).toEqual(nothing);
  });
});

describe('the app wires it up', () => {
  it('App.tsx watches the auth store with the one query cache, the notices and the Agent picked', () => {
    const app = read('App.tsx');
    expect(app).toContain("import { conversationMirror, forgetPreviousAccount, watchAccountChanges } from './src/services/accountSwitch';");
    expect(app).toContain("import { clearConversation, setPendingPrefill } from './src/services/conversationStore';");
    expect(app).toContain(
      [
        'watchAccountChanges(useAuthStore, () =>',
        '  forgetPreviousAccount({',
        '    queryClient,',
        '    notifications: useNotificationStore,',
        '    agentSelection: useMobileAgentSelectionStore,',
        '    conversation: conversationMirror({ clearConversation, setPendingPrefill }),',
        '  }),',
        ');',
      ].join('\n'),
    );
    expect(app.indexOf('watchAccountChanges(useAuthStore')).toBeGreaterThan(app.indexOf('const queryClient = new QueryClient('));
  });

  it('F-11 ②: crash reports, analytics and purchases follow who is signed in, not only whether someone is', () => {
    const app = read('App.tsx');
    expect(app).toContain('const signedInUserId = useAuthStore((s) => (s.isAuthenticated ? s.user?.id ?? null : null));');
    const effect = app.slice(app.indexOf('    const userId = signedInUserId;'), app.indexOf('}, [signedInUserId, skipStartupIntegrations]);'));
    expect(effect).toContain('setCrashUser(userId);');
    expect(effect).toContain('setAnalyticsUser(userId);');
    expect(effect).toContain('void initIap(userId).then(() => setIapUser(userId));');
    expect(app).not.toContain('}, [isAuthenticated, skipStartupIntegrations]);');
  });

  it('F-11 ③: App.tsx says when nobody is signed in, so a tap then is not kept for the next account', () => {
    expect(read('App.tsx')).toContain('nobodySignedIn: useAuthStore.getState().isInitialized && !useAuthStore.getState().isAuthenticated,');
  });

  it('clearAuth takes the token out of the API client before anything else', () => {
    const store = read('src/stores/authStore.ts');
    expect(store).toMatch(/clearAuth: async \(\) => \{\n(\s+\/\/.*\n)+\s+setApiConfig\(\{ token: undefined \}\);\n\s+try \{/);
  });
});

describe('a push tapped while nobody is signed in (F-11 ③)', () => {
  const navigator = () => ({ isReady: () => true, navigate: jest.fn() });
  const data = { v: 1, type: 'twin_huddle', ref: '0b6f3c1e-2d4a-4f5b-8c9d-1e2f3a4b5c6d' };

  it('after A signed out, a tap on A\'s push is not kept: G signing in next is not taken to it', () => {
    __resetMobilePushStateForTests();
    const nav = navigator();
    expect(handleMobilePushResponse({ notificationId: 'n-a', data, navigator: nav, canNavigate: false, nobodySignedIn: true })).toBeNull();
    expect(flushPendingMobilePush(nav, true)).toBeNull();
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('a cold start (sign-in not restored yet) still keeps the tap and opens it once signed in', () => {
    __resetMobilePushStateForTests();
    const nav = navigator();
    expect(handleMobilePushResponse({ notificationId: 'n-cold', data, navigator: nav, canNavigate: false, nobodySignedIn: false })).not.toBeNull();
    expect(flushPendingMobilePush(nav, true)).not.toBeNull();
    expect(nav.navigate).toHaveBeenCalledTimes(1);
  });
});
