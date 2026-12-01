/**
 * C-31 M-21: 需要你 → 「去看」 → 留言页 → back landed on the 分身 home (p86); 「去补一句」 → 复核页 → back landed on that
 * 留言页, the 分身 page open last. Pages opened from 通知 (M-14, M-18) did the same. Now back goes where the page was
 * opened from and the page leaves the 分身 stack.
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import * as React from 'react';

type Callback = (options: { data: { action: { type: string } } }) => void;
const mockPage: { params: unknown; prevent: { on: boolean; callback: Callback } | null; calls: string[] } = {
  params: undefined,
  prevent: null,
  calls: [],
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: (name: string) => mockPage.calls.push(`navigate ${name}`),
    dispatch: (action: { type: string }) => mockPage.calls.push(`dispatch ${action.type}`),
  }),
  useRoute: () => ({ params: mockPage.params }),
  usePreventRemove: (on: boolean, callback: Callback) => {
    mockPage.prevent = { on, callback };
  },
}));

import { TwinPageBack } from '../four-zone/TwinPageBack';
import {
  isBackAction,
  rootNavigationState,
  shownFourZoneTab,
  TWIN_BACK_TO_NEEDS_YOU,
  twinBackFromNotices,
  twinBackRoutes,
  twinBackTo,
} from '../four-zone/twinBackTo';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const rootState = (tab: number, top?: string) => ({
  index: top ? 1 : 0,
  routes: [
    { name: 'Main', state: { index: tab, routes: [{ name: 'Companion' }, { name: 'Matters' }, { name: 'Twin' }, { name: 'My' }] } },
    ...(top ? [{ name: top }] : []),
  ],
});

/** Renders the wrapper for a page with these params, then leaves the page with an action of this type. */
function leave(params: unknown, type: string): string[] {
  mockPage.params = params;
  mockPage.calls = [];
  TwinPageBack({ children: React.createElement('Page') });
  const prevent = mockPage.prevent;
  if (prevent?.on) prevent.callback({ data: { action: { type } } });
  return mockPage.calls;
}

describe('back on a 分身 page opened from another tab (M-21)', () => {
  beforeEach(() => {
    mockPage.calls = [];
  });

  it('from 需要你: back goes to 需要你, then the page leaves the 分身 stack', () => {
    expect(leave({ back: TWIN_BACK_TO_NEEDS_YOU }, 'POP')).toEqual(['navigate Matters', 'dispatch POP']);
    // The Android back key.
    expect(leave({ id: 'h-1', back: TWIN_BACK_TO_NEEDS_YOU }, 'GO_BACK')).toEqual(['navigate Matters', 'dispatch GO_BACK']);
  });

  it('from the 通知 sheet: back goes to the tab that was under it and opens 通知 again', () => {
    expect(leave({ id: 'a-1', back: { tab: 'Matters', inbox: true } }, 'POP')).toEqual(['navigate Matters', 'navigate Inbox', 'dispatch POP']);
  });

  it('the page replaced, or the 分身 tab tapped again, goes ahead as before', () => {
    expect(leave({ back: TWIN_BACK_TO_NEEDS_YOU }, 'REPLACE')).toEqual(['dispatch REPLACE']);
    expect(leave({ back: TWIN_BACK_TO_NEEDS_YOU }, 'POP_TO_TOP')).toEqual(['dispatch POP_TO_TOP']);
  });

  it('a page opened inside the 分身 tab is left alone', () => {
    expect(leave(undefined, 'POP')).toEqual([]);
    expect(mockPage.prevent?.on).toBe(false);
    expect(leave({ id: 'h-1' }, 'POP')).toEqual([]);
  });
});

describe('reading `back`', () => {
  it('takes a tab of the four-zone tabs, and 通知 only when it says so', () => {
    expect(twinBackTo({ back: { tab: 'Matters' } })).toEqual({ tab: 'Matters' });
    expect(twinBackTo({ id: 'h-1', back: { tab: 'My', inbox: true } })).toEqual({ tab: 'My', inbox: true });
    expect(twinBackTo({ back: { tab: 'Matters', inbox: 'yes' } })).toEqual({ tab: 'Matters' });
    for (const params of [undefined, null, 'Matters', {}, { back: 'Matters' }, { back: { tab: 'Nowhere' } }, { back: { tab: 3 } }]) {
      expect(twinBackTo(params)).toBeNull();
    }
  });

  it('opens the tab, then 通知 over it', () => {
    expect(twinBackRoutes(TWIN_BACK_TO_NEEDS_YOU)).toEqual(['Matters']);
    expect(twinBackRoutes({ tab: 'Twin', inbox: true })).toEqual(['Twin', 'Inbox']);
  });

  it('counts the arrow, the back key and the swipe as back, and nothing else', () => {
    expect(isBackAction({ type: 'GO_BACK' })).toBe(true);
    expect(isBackAction({ type: 'POP' })).toBe(true);
    for (const type of ['POP_TO_TOP', 'POP_TO', 'REPLACE', 'RESET', 'NAVIGATE', 'PUSH']) expect(isBackAction({ type })).toBe(false);
  });
});

describe('where 通知 was opened', () => {
  it('reads the tab on screen under the 通知 sheet, or the tab holding the 通知 page', () => {
    expect(shownFourZoneTab(rootState(1, 'Inbox'))).toBe('Matters');
    expect(twinBackFromNotices(rootState(1, 'Inbox'), 'Inbox')).toEqual({ tab: 'Matters', inbox: true });
    expect(twinBackFromNotices(rootState(3), 'NotificationCenter')).toEqual({ tab: 'My' });
  });

  it('leaves `back` out when the tab cannot be told', () => {
    expect(shownFourZoneTab({ routes: [{ name: 'Auth' }] })).toBeNull();
    expect(shownFourZoneTab({ routes: [{ name: 'Main' }] })).toBeNull();
    expect(shownFourZoneTab(undefined)).toBeNull();
    expect(twinBackFromNotices({ routes: [{ name: 'Main' }] }, 'Inbox')).toBeUndefined();
  });

  it('climbs from any screen to the root navigator', () => {
    const root = { getParent: () => undefined, getState: () => rootState(0) };
    const tabs = { getParent: () => root, getState: () => ({ routes: [] }) };
    const page = { getParent: () => tabs, getState: () => ({ routes: [] }) };
    expect(rootNavigationState(page)).toEqual(rootState(0));
  });

  it('right after launch, before any tab was changed, reads the container: only it has the tabs (C-35 ②)', () => {
    // What the root navigator holds on a fresh launch with 通知 open over 需要你: Main without its tabs' state.
    const launched = { index: 1, routes: [{ name: 'Main' }, { name: 'Inbox' }] };
    const root = { getParent: () => undefined, getState: () => launched };
    expect(twinBackFromNotices(rootNavigationState(root), 'Inbox')).toBeUndefined();

    const container = { isReady: () => true, getRootState: () => rootState(1, 'Inbox') };
    expect(twinBackFromNotices(rootNavigationState(root, container), 'Inbox')).toEqual({ tab: 'Matters', inbox: true });
    expect(rootNavigationState(root, { isReady: () => false, getRootState: () => rootState(1, 'Inbox') })).toBe(launched);
  });
});

describe('the pages that carry `back`', () => {
  it('需要你: 「去补一句」, both 「去看」, 「去回答」 (M-30) and the weekly plans, finds, invitations and calls for people (M-43)', () => {
    const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
    // A5: and 「去转介」 on the referral push landing.
    // C-85 #3 ④: two more, from 「先做这几件事」 (交换名片 and 设备).
    expect(matters.match(/back: TWIN_BACK_TO_NEEDS_YOU/g)).toHaveLength(8);
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toContain('<Tab.Screen\n          name="Matters"');
  });

  it('通知: the contacts left and every plan, ask and find notice; the sheet closes rather than tabs opening over it', () => {
    const page = read('src/screens/notifications/NotificationCenterScreen.tsx');
    expect(page).toContain('const back = twinBackFromNotices(rootNavigationState(navigation, navigationRef), route.name);');
    expect(page).toContain("import { navigationRef } from '../../navigation/navigationRef';");
    // M-28: another Agent's request opens 需要你 (M0) or the passport's requests, closing the sheet too.
    // A5-6 (12-01): a referral notice opens 转介 and closes the sheet too, so five.
    expect(page.match(/\{ pop: true \}/g)).toHaveLength(5);
    expect(page).toContain("params: { screen: 'TwinLeads', params: { back }, initial: false }");
    expect(page).toContain("params: { screen: 'TwinPassport', params: { focus: 'requests', back }, initial: false }");
    expect(page).toContain('params: { ...row.opens.params, back }');
    expect(read('src/navigation/RootNavigator.tsx')).toMatch(/name="Inbox"\r?\n\s+component=\{InboxScreen\}/);
  });
});
