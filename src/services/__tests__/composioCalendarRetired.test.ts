/**
 * O-18 (E335, m154 fix 4): the calendar is connected only through Connector Beta. 我的 → 连接 no longer offers Composio's
 * Google Calendar; a connection made before stays while it is live, so it can still be disconnected. The shared contract
 * is not changed here (the web side changes it).
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { COMPOSIO_CONNECT_TOOLKITS_V0 } from '../../../shared/types/composio-connect';
import { RETIRED_CALENDAR_LINE, mobileComposioConnectOffered, mobileComposioRows } from '../composioConnect';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('Google Calendar through Composio', () => {
  it('is not offered when there is no connection to it', () => {
    expect(mobileComposioRows(() => undefined)).toEqual(COMPOSIO_CONNECT_TOOLKITS_V0.filter((toolkit) => toolkit !== 'googlecalendar'));
    expect(mobileComposioRows(() => undefined)).toContain('gmail');
  });

  it('nor after the old one was disconnected or failed', () => {
    for (const status of ['revoked', 'failed']) {
      expect(mobileComposioRows((toolkit) => (toolkit === 'googlecalendar' ? status : undefined))).not.toContain('googlecalendar');
    }
  });

  it('a live older connection stays on the page so it can be disconnected', () => {
    for (const status of ['active', 'pending', 'needs_reconnect']) {
      expect(mobileComposioRows((toolkit) => (toolkit === 'googlecalendar' ? status : undefined))).toContain('googlecalendar');
    }
  });

  it('it never gets a connect or reconnect button; other apps do', () => {
    expect(mobileComposioConnectOffered('googlecalendar')).toBe(false);
    expect(mobileComposioConnectOffered('gmail')).toBe(true);
    expect(mobileComposioConnectOffered('notion')).toBe(true);
    expect(mobileComposioConnectOffered('github')).toBe(true);
    expect(RETIRED_CALENDAR_LINE.zh).toContain('还能在这里断开');
  });

  it('the screen uses the filtered rows and keeps the disconnect button for live rows', () => {
    const screen = read('src/screens/four-zone/MyConnectionsScreen.tsx');
    expect(screen).toContain('mobileComposioRows((toolkit) => latest.get(toolkit)?.status).map((toolkit) => {');
    expect(screen).toContain('const canConnect = mobileComposioConnectOffered(toolkit) && data.configured');
    expect(screen).toContain("{item && (status === 'active' || status === 'pending' || status === 'needs_reconnect') ? (");
    expect(screen).not.toContain('COMPOSIO_CONNECT_TOOLKITS_V0.map(');
  });
});
