/**
 * C-85 #3 ① (iOS, F): 权限与急停 → 授权历史 said the English 「grant」 and the UTC time (local 13:21 showed as 05:21).
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { authorizationAuditText, authorizationAuditTime } from '../authorizationAuditText';
const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8').replace(/\r\n/g, '\n');
const CAPS = { autoEarnEnabled: { en: 'Auto earn (accept)', zh: '自主接活' } };
const row = (action: 'grant' | 'modify' | 'revoke' | 'decision', extra: Record<string, unknown> = {}) => ({
  action,
  dimension: 'permission',
  capKey: null,
  decisionResult: null,
  ...extra,
});
describe('what a row says', () => {
  it('a grant when the Agent was created is not the word 「grant」', () => {
    expect(authorizationAuditText(row('grant') as never, CAPS)).toEqual({
      zh: '创建时授予了初始权限',
      en: 'Initial permissions given when it was created',
    });
    expect(authorizationAuditText(row('grant', { dimension: 'limit' }) as never, CAPS).zh).toBe('创建时设好了支付限额');
  });
  it('a change says which part changed', () => {
    for (const [dimension, zh] of [
      ['tier', '切换了权限档'],
      ['limit', '修改了支付限额'],
      ['permission', '修改了能力开关'],
      ['model', '修改了模型设置'],
      ['voice', '修改了音色设置'],
      ['something-new', '修改了授权'],
    ] as const) {
      expect(authorizationAuditText(row('modify', { dimension }) as never, CAPS).zh).toBe(zh);
    }
  });
  it('turning an ability off and a decision name the ability in the page words, not its key', () => {
    expect(authorizationAuditText(row('revoke', { capKey: 'autoEarnEnabled' }) as never, CAPS)).toEqual({
      zh: '收回了「自主接活」',
      en: 'Turned off “Auto earn (accept)”',
    });
    expect(authorizationAuditText(row('decision', { capKey: 'autoEarnEnabled', decisionResult: 'allow' }) as never, CAPS).zh).toBe('放行了「自主接活」');
    expect(authorizationAuditText(row('decision', { capKey: 'autoEarnEnabled', decisionResult: 'deny' }) as never, CAPS).en).toBe('Refused “Auto earn (accept)”');
    // An ability this build has no words for is not shown as its key.
    const unknown = authorizationAuditText(row('revoke', { capKey: 'fooBarEnabled' }) as never, CAPS);
    expect(unknown).toEqual({ zh: '收回了「一项能力」', en: 'Turned off “an ability”' });
    expect(authorizationAuditText(row('decision', { decisionResult: 'deny' }) as never, CAPS).zh).toBe('拒绝了一次操作');
  });
  it('no row, in either language, carries a raw server word', () => {
    for (const action of ['grant', 'modify', 'revoke', 'decision'] as const) {
      for (const result of [null, 'allow', 'deny']) {
        const text = authorizationAuditText(row(action, { capKey: 'autoEarnEnabled', decisionResult: result }) as never, CAPS);
        expect(text.zh).not.toMatch(/[a-z]{3,}/i);
        expect(text.en).not.toMatch(/\b(grant|modify|revoke|decision|allow|deny|permission|autoEarnEnabled)\b/);
      }
    }
  });
});
describe('the time', () => {
  afterEach(() => jest.restoreAllMocks());
  it('is the phone\'s local time, not UTC (05:21 UTC is 13:21 in UTC+8)', () => {
    const ahead = 8 * 3600 * 1000;
    const shifted = (read: (date: Date) => number) =>
      function (this: Date) {
        return read(new Date(this.getTime() + ahead));
      };
    jest.spyOn(Date.prototype, 'getFullYear').mockImplementation(shifted((d) => d.getUTCFullYear()));
    jest.spyOn(Date.prototype, 'getMonth').mockImplementation(shifted((d) => d.getUTCMonth()));
    jest.spyOn(Date.prototype, 'getDate').mockImplementation(shifted((d) => d.getUTCDate()));
    jest.spyOn(Date.prototype, 'getHours').mockImplementation(shifted((d) => d.getUTCHours()));
    jest.spyOn(Date.prototype, 'getMinutes').mockImplementation(shifted((d) => d.getUTCMinutes()));
    expect(authorizationAuditTime('2026-11-30T05:21:00.000Z')).toBe('2026-11-30 13:21');
    // It crosses midnight too.
    expect(authorizationAuditTime('2026-11-30T18:05:00.000Z')).toBe('2026-12-01 02:05');
  });
  it('a date that cannot be read is empty, not 「Invalid Date」', () => {
    expect(authorizationAuditTime('not a date')).toBe('');
  });
  it('the page uses these two and no longer prints the raw action or a UTC time', () => {
    const page = read('src/screens/me/SovereigntyControlPlaneScreen.tsx');
    expect(page).toContain('{t(authorizationAuditText(a, CAP_LABELS))}');
    expect(page).toContain('{authorizationAuditTime(a.createdAt)}');
    expect(page).not.toContain('toISOString');
    expect(page).not.toContain('{a.action}');
  });
});
