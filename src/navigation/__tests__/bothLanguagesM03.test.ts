/**
 * Mobile audit M-03: pages on the way in that were English only. The sign-in return page also showed developer text
 * ("Invalid response from server") when a sign-in did not finish; My Skills and My Orders said "none yet" when the
 * list could not be read at all.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('sign-in return page', () => {
  const page = read('src/screens/auth/AuthCallbackScreen.tsx');

  it('shows every message in the app language', () => {
    expect(page).not.toMatch(/setMessage\(['"`]/);
    expect(page).not.toMatch(/useState\(['"`]/);
    expect(page).toContain('{t(message)}</Text>');
    for (const zh of ['正在登录…', '登录成功！', '没有收到登录结果，请再试一次。', '登录没有成功，请再试一次。']) {
      expect(page).toContain(`zh: '${zh}'`);
    }
  });

  it('a failed sign-in shows its own words when it has them, never the developer message', () => {
    expect(page).toContain('setMessage(err?.localized ?? FAILED);');
    expect(page).not.toContain('err?.message');
  });
});

describe('My Skills and My Orders', () => {
  const skills = read('src/screens/me/MySkillsScreen.tsx');
  const orders = read('src/screens/me/MyOrdersScreen.tsx');

  it('have no English-only text left', () => {
    for (const page of [skills, orders]) {
      expect(page).toContain("import { useI18n } from '../../stores/i18nStore';");
      expect(page).not.toMatch(/<Text[^>]*>[A-Za-z][^<{]*<\/Text>/);
    }
    expect(skills).toContain("t({ en: 'No skills yet.', zh: '还没有技能。' })");
    expect(orders).toContain("t({ en: 'No orders yet.', zh: '还没有订单。' })");
    expect(orders).toContain("t({ en: 'Order', zh: '订单' })");
    for (const [status, zh] of [['completed', '已完成'], ['pending', '待处理'], ['failed', '失败'], ['processing', '处理中']]) {
      expect(orders).toMatch(new RegExp(`  ${status}: \\{ en: '[A-Z][a-z]+', zh: '${zh}' \\},`));
    }
  });

  it('say so when the list could not be read, instead of "none yet"', () => {
    expect(skills).toMatch(/const \{ data, isLoading, isError, refetch, isRefetching \} = useQuery/);
    expect(skills).toMatch(/\{isError\n\s+\? t\(\{ en: 'Could not load your skills\. Pull down to try again\.', zh: '没读到你的技能，下拉再试一次。' \}\)/);
    expect(orders).toMatch(/const \{ data, isLoading, isError \} = useQuery/);
    expect(orders).toMatch(/\{isError\n\s+\? t\(\{ en: 'Could not load your orders just now\.', zh: '暂时读不到你的订单。' \}\)/);
  });

  it('hand the list component an array whatever the server sends, and show no "$—"', () => {
    expect(skills).toContain('const skills = Array.isArray(list) ? list : [];');
    expect(orders).toContain('const orders = Array.isArray(list) ? list : [];');
    expect(orders).not.toContain("${order.amount || '—'}");
    expect(orders).toContain("{order.amount ? `$${order.amount}` : '—'}");
  });
});
