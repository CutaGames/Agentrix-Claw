/**
 * C-121 F1 item 5 (inventory 3.2 item 7): the booking_new push lands on 预约 with a button to the web bookings page of the
 * signed-in owner's own Agent, not on 「这部分还没有上线到手机」.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { MOBILE_PUSH_DESTINATIONS } from '../../services/mobilePush';
import { ZONE_OWN_AGENT_PAGE_WORDS, getZoneOwnAgentWebUrl, getZoneWebUrl } from '../../services/webHandoff';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

describe('booking_new lands on the web bookings page', () => {
  it('the push goes to twin/bookings, and that tab opens /agents/<own id>/twin/bookings, a page the web has', () => {
    expect(MOBILE_PUSH_DESTINATIONS.booking_new).toMatchObject({ zone: 'twin', tab: 'bookings' });
    expect(getZoneOwnAgentWebUrl('twin', 'bookings', 'agent-1', 'https://www.agentrix.top/')).toBe('https://www.agentrix.top/agents/agent-1/twin/bookings');
    expect(fs.existsSync(path.join(__dirname, '../../..', 'frontend/pages/agents/[agentId]/twin/bookings.tsx'))).toBe(true);
    // Web's /go/ link has no route for it, so the phone does not use /go/ here.
    expect(getZoneWebUrl('twin', 'bookings')).toBeNull();
  });

  it('no own Agent or an unsafe id: no button (the plain notice stays); other tabs are unchanged', () => {
    expect(getZoneOwnAgentWebUrl('twin', 'bookings', '', 'https://www.agentrix.top')).toBeNull();
    expect(getZoneOwnAgentWebUrl('twin', 'bookings', null)).toBeNull();
    expect(getZoneOwnAgentWebUrl('twin', 'bookings', '../x/y')).toBeNull();
    expect(getZoneOwnAgentWebUrl('twin', 'services', 'agent-1')).toBeNull();
    expect(getZoneOwnAgentWebUrl('companion', 'activity', 'agent-1')).toBeNull();
    expect(getZoneOwnAgentWebUrl('twin', 'constructor', 'agent-1')).toBeNull();
  });

  it('says where bookings are instead of 「还没有上线到手机」, in Chinese, and takes the Agent id from the sign-in', () => {
    const words = ZONE_OWN_AGENT_PAGE_WORDS.twin.bookings;
    expect(words.zh).toContain('网页的「预约」页');
    expect(words.zh).not.toMatch(/[A-Za-z]/);
    const screen = read('src/screens/four-zone/ZoneUnavailableScreen.tsx');
    expect(screen).toContain('useAuthStore((state) => state.activeInstance)');
    expect(screen).toContain('getZoneOwnAgentWebUrl(zone, tab, agentAccountId)');
    expect(screen).toContain('testID="zone-web-page-note"');
    expect(screen).not.toMatch(/route\.params\?\.agent/);
  });
});
