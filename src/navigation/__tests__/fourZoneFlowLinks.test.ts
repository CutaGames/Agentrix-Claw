/**
 * DESK-50 (build 560): the two four-zone Maestro flows failed because they no longer matched the App, not because the
 * App was broken. 91 opened `agentrix://twin/visitors` as "a tab not on the phone yet", but M-14 (11-22) made it the
 * 留言 page (and `my/import`, its next step, became a phone page in A6); 90 tapped 其他功能 only when it was on
 * screen, and the 和朋友一起 / 转介 cards now push it below the first screen. These checks run with the phone tests,
 * so the next change of that kind fails here, not in CI.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { fourZoneStateFromPath } from '../four-zone/fourZoneLinking';
import { ZONE_UNAVAILABLE_ROUTE } from '../four-zone/fourZoneRoutes';
import { WEB_SERVED_UNBUILT_TABS } from '../../services/webHandoff';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require('js-yaml') as { loadAll: (text: string) => unknown[] };

const FLOW_DIR = path.resolve(__dirname, '..', '..', '..', '.maestro', 'four-zone');
type Command = Record<string, any>;

function commands(name: string): Command[] {
  const docs = yaml.loadAll(fs.readFileSync(path.join(FLOW_DIR, name), 'utf8'));
  return (docs.find((doc) => Array.isArray(doc)) as Command[]) ?? [];
}

/** The id the step waits for or scrolls to, if it is one of those. */
function awaitedId(command: Command): string | null {
  const id = command.extendedWaitUntil?.visible?.id ?? command.scrollUntilVisible?.element?.id;
  return typeof id === 'string' ? id : null;
}

/** Each zone link the flow opens, with the first id it then waits for. */
function zoneLinks(name: string): Array<{ link: string; expects: string }> {
  const list = commands(name);
  const out: Array<{ link: string; expects: string }> = [];
  list.forEach((command, index) => {
    const link = command.openLink;
    if (typeof link !== 'string' || fourZoneStateFromPath(link) === null) return;
    const next = list.slice(index + 1).map(awaitedId).find((id) => id !== null);
    if (next) out.push({ link, expects: next });
  });
  return out;
}

const NOTICE_IDS = ['zone-unavailable-screen', 'zone-unavailable-open-web'];
const landsOnNotice = (link: string) => {
  const routes = fourZoneStateFromPath(link)?.routes ?? [];
  return routes[routes.length - 1]?.name === ZONE_UNAVAILABLE_ROUTE;
};

describe('four-zone Maestro flows match where the App sends each zone link (DESK-50)', () => {
  const links = ['90-four-zone-smoke.yaml', '91-four-zone-deep-links.yaml'].flatMap(zoneLinks);

  it('finds the zone links in the flows', () => {
    expect(links.length).toBeGreaterThan(5);
  });

  it('a link the flow expects the "not on the phone yet" notice for is one the App sends there', () => {
    const wrong = links.filter(({ link, expects }) => NOTICE_IDS.includes(expects) && !landsOnNotice(link));
    expect(wrong).toEqual([]);
  });

  it('a link the flow expects a page for is one the App has a page for', () => {
    const wrong = links.filter(({ link, expects }) => !NOTICE_IDS.includes(expects) && expects !== 'zone-link-notice-screen' && landsOnNotice(link));
    expect(wrong).toEqual([]);
  });

  it('a link the flow expects the web button on the notice for is a tab the phone lacks and Web serves', () => {
    const wrong = links
      .filter(({ expects }) => expects === 'zone-unavailable-open-web')
      .filter(({ link }) => {
        const [zone, tab] = link.replace('agentrix://', '').split(/[/?]/);
        return !(WEB_SERVED_UNBUILT_TABS[zone] ?? []).includes(tab);
      });
    expect(wrong).toEqual([]);
  });

  it('91 still checks both notices with tabs that are not built, and opens 留言 and 带入与备份 by their links', () => {
    // O-24 (1.5.4) built twin/bookings (收到的预约), so the notice is checked with twin/services.
    expect(links).toContainEqual({ link: 'agentrix://twin/services', expects: 'zone-unavailable-screen' });
    expect(links).toContainEqual({ link: 'agentrix://my/trust', expects: 'zone-unavailable-open-web' });
    expect(links).toContainEqual({ link: 'agentrix://twin/visitors', expects: 'twin-leads' });
    expect(links).toContainEqual({ link: 'agentrix://my/import', expects: 'my-import-screen' });
  });
});

describe('90 opens 其他功能 even when it is below the first screen (DESK-50)', () => {
  const list = commands('90-four-zone-smoke.yaml');
  const conditional = list.findIndex((command) => command.runFlow?.when?.visible?.id === 'twin-home-more');

  it('scrolls to the toggle before the step that taps it only when it is visible', () => {
    expect(conditional).toBeGreaterThan(0);
    const before = list[conditional - 1];
    expect(before.scrollUntilVisible?.element?.id).toBe('twin-home-more');
    expect(before.scrollUntilVisible?.optional).toBe(true);
  });

  it('then scrolls to 公开状态 instead of asserting it is on screen (it opens below the toggle)', () => {
    const after = list.slice(conditional + 1).find((command) => JSON.stringify(command).includes('"twin-open-status"'));
    expect(after?.scrollUntilVisible?.element?.id).toBe('twin-open-status');
    expect(after?.scrollUntilVisible?.optional).toBeUndefined();
  });
});
