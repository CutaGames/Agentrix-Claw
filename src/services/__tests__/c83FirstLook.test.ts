/**
 * C-83 #5 (a new account's first look, iOS and Android): ① 权限与急停 finds the Agent the app uses, ② the card exchange
 * says plainly when the other person has no name, ③ the card QR page can be left, ④ 需要你 lists first steps, ⑥ 连接
 * with none reads as none, ⑦ the cold 扫描与生成 bar keeps 关闭 apart from the title and offline 需要你 says one line.
 * Screens are read as source (React Native).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { sovereigntyAccountId } from '../sovereigntyAccount';
import { COMPOSIO_CONNECT_FAILURE_COPY, composioListFailureWords } from '../composioConnect';
import { needsYouLoadProblems, needsYouStarterSteps } from '../needsYouStarter';
import { CARD_EXCHANGE_NO_NAME_COPY_V1 } from '../../../shared/types/card-exchange';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('① 权限与急停 finds the Agent', () => {
  it('the route id first, then the Agent the app uses, then the server answer', () => {
    expect(sovereigntyAccountId('route', 'server', { agentAccountId: 'active' })).toBe('route');
    // QA-15 ② (12-01): the Agent the app is using now comes before the overview's answer (that call can make a new Agent).
    expect(sovereigntyAccountId(undefined, 'server', { agentAccountId: 'active' })).toBe('active');
    expect(sovereigntyAccountId(undefined, 'server', null)).toBe('server');
    expect(sovereigntyAccountId(undefined, undefined, { agentAccountId: 'active' })).toBe('active');
    expect(sovereigntyAccountId(undefined, null, { metadata: { agentAccountId: 'meta' } })).toBe('meta');
    expect(sovereigntyAccountId(undefined, '  ', null)).toBeUndefined();
  });

  it('the page uses it, and no longer says 主宠 agent 账户', () => {
    const screen = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
    expect(screen).toContain('sovereigntyAccountId(paramId, resolveQuery.data, activeInstance)');
    expect(screen).not.toContain('未找到主宠 agent 账户');
  });
});

describe('② card exchange with no name', () => {
  it('says the other person set no name, on the phone and on the web', () => {
    expect(CARD_EXCHANGE_NO_NAME_COPY_V1.zh).toContain('对方没有设名字');
    for (const file of ['src/components/CardExchangePanel.tsx', 'frontend/components/relationships/CardExchange.tsx']) {
      const code = read(file);
      expect(code).toContain('t(CARD_EXCHANGE_NO_NAME_COPY_V1)');
      expect(code).not.toContain('（没留名字）');
    }
  });
});

describe('③ the card QR page can be left', () => {
  it('has its own 关闭 that goes back', () => {
    const screen = read('src/screens/four-zone/TwinQrScreen.tsx');
    expect(screen).toContain('testID="twin-qr-close"');
    expect(screen).toContain("navigation.canGoBack() ? navigation.goBack() : navigation.navigate('TwinHome')");
  });
});

describe('④ first steps on an empty 需要你', () => {
  it('lists only the steps whose read says they are not done', () => {
    expect(needsYouStarterSteps({ twinStatus: 'no_twin', hasComputer: false, bookPeople: 0 })).toEqual(['twin', 'computer', 'friend']);
    expect(needsYouStarterSteps({ twinStatus: 'needs_agent_choice', hasComputer: true, bookPeople: 2 })).toEqual(['twin']);
    expect(needsYouStarterSteps({ twinStatus: 'ready', hasComputer: true, bookPeople: 1 })).toEqual([]);
    expect(needsYouStarterSteps({ twinStatus: null, hasComputer: null, bookPeople: null })).toEqual([]);
    expect(needsYouStarterSteps({ twinStatus: 'unavailable', hasComputer: null, bookPeople: 0 })).toEqual(['friend']);
  });

  it('the page shows the card only while the list is empty and online', () => {
    const screen = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(screen).toContain('testID="matters-starter"');
    expect(screen).toMatch(/!offline && items\.length === 0 && !spendRef && !introLanding && starterSteps\.length > 0/);
  });
});

describe('⑥ 连接 with no connections', () => {
  it('a 404 on the list reads as none yet, other failures keep their words', () => {
    expect(composioListFailureWords('not_found').zh).toContain('还没有连接任何应用');
    expect(composioListFailureWords('not_found').zh).not.toContain('找不到这个连接');
    expect(composioListFailureWords('busy')).toBe(COMPOSIO_CONNECT_FAILURE_COPY.busy);
  });
});

describe('⑦ the scan bar and offline 需要你', () => {
  it('the cold-start 关闭 keeps a gap before the title', () => {
    const nav = read('src/navigation/RootNavigator.tsx');
    const scan = nav.slice(nav.indexOf('name="Scan"'), nav.indexOf('name="ZoneUnavailable"'));
    expect(scan).toContain('style={{ marginRight: 20 }}');
  });

  it('offline, any failed reads are one line; online each says its own', () => {
    const none = { desktop: false, review: false, leads: false, plans: false, asks: false, twin: false };
    const all = { desktop: true, review: true, leads: true, plans: true, asks: true, twin: true };
    expect(needsYouLoadProblems(all, true)).toEqual(['offline']);
    expect(needsYouLoadProblems(all, false)).toHaveLength(6);
    expect(needsYouLoadProblems({ ...none, plans: true }, false)).toEqual(['plans']);
    expect(needsYouLoadProblems(none, true)).toEqual([]);
  });
});
