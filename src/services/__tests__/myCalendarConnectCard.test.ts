/**
 * O-16 / O-18 (1.5.4): the calendar in 我的 → 连接 is Connector Beta's Google Calendar, as one separate card, with the same
 * routes, words and query key as 事项 → 日程; connecting opens the web schedule page; the Google reach note is said first.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { calendarWords } from '../calendarConnect';
import { getZoneWebUrl } from '../webHandoff';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('我的 → 连接: the calendar card', () => {
  const card = read('src/screens/four-zone/MyCalendarConnectCard.tsx');
  const screen = read('src/screens/four-zone/MyConnectionsScreen.tsx');
  const schedule = read('src/screens/four-zone/MattersScheduleScreen.tsx');

  it('is its own file, put into the connections page with one line (and its import)', () => {
    expect(screen).toContain("import { MyCalendarConnectCard } from './MyCalendarConnectCard';");
    expect(screen.match(/<MyCalendarConnectCard \/>/g)).toHaveLength(1);
    expect(screen).not.toMatch(/readCalendarConnection|disconnectCalendar/);
  });

  it('reads and disconnects through Connector Beta under the same key as 事项 → 日程, and reads again on coming back', () => {
    const key = "['four-zone', 'calendar', agentRef ?? '', agentAccountId]";
    expect(card).toContain(`const key = ${key};`);
    expect(schedule).toContain(`const key = ${key};`);
    expect(card).toContain("queryFn: () => readCalendarConnection({ agentId: agentRef ?? '', agentAccountId })");
    expect(card).toContain('useReadAgainOnFocus([key]);');
    // Disconnect asks first and only after the owner taps 断开.
    expect(card.indexOf('disconnect.mutate(connectionId)')).toBeGreaterThan(card.indexOf('Alert.alert('));
    expect(card).not.toMatch(/composio/i);
  });

  it('connect and reauthorize open the web schedule page, with the Google reach note next to them', () => {
    expect(card).toContain("const webUrl = getZoneWebUrl('matters', 'schedule');");
    expect(getZoneWebUrl('matters', 'schedule', 'https://www.agentrix.top')).toBe('https://www.agentrix.top/go/matters/schedule');
    expect(calendarWords({ kind: 'ready', state: 'none', connectionId: null, window: null }).webAction?.zh).toBe('到网页上连接日历');
    expect(calendarWords({ kind: 'ready', state: 'reauth', connectionId: 'c1', window: null }).webAction?.zh).toBe('到网页上重新授权');
    expect(card).toMatch(/\{words\.webAction \? \(\s*<Text style=\{styles\.muted\} testID="my-calendar-connect-google">/);
    expect(card).toContain('手机要能打开 Google 才能连上');
  });

  it('a failed read is never "not connected"; Chinese words carry no English besides the Google name', () => {
    expect(calendarWords({ kind: 'error', retryable: true }).headline.zh).toContain('不能当作没连接');
    for (const zh of card.match(/zh: '[^']*'/g) ?? []) expect(zh.slice(4).replace(/Google/g, '')).not.toMatch(/[A-Za-z]{2,}/);
  });
});
