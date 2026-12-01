/**
 * C-18: the no-connection line under the status bar ran from edge to edge, over the first run's 跳过 at the top right
 * (f08, the release build too), and in a preview build on staging the STAGING mark sat on top of it (N-2). The line now
 * keeps clear of the corners and starts below the mark when the mark shows.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { stagingBadgeTop } from '../stagingSwitch';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('where the no-connection line sits', () => {
  const banner = read('src/components/SessionNoticeBanner.tsx');
  const badge = read('src/components/StagingBadge.tsx');
  const scaffold = read('src/components/onboarding/StepScaffold.tsx');

  it('leaves the corners to the page: more than the first run puts under its 跳过', () => {
    const side = Number(/wrap: \{ position: 'absolute', left: (\d+), right: (\d+),/.exec(banner)?.[2]);
    const barSide = Number(/topBar: \{[^}]*paddingHorizontal: (\d+),/.exec(scaffold)?.[1]);
    const skipWidth = Number(/skipButton: \{[^}]*minWidth: (\d+),/.exec(scaffold)?.[1]);
    expect(banner).toContain("wrap: { position: 'absolute', left: 64, right: 64,");
    expect(side).toBeGreaterThanOrEqual(barSide + skipWidth);
  });

  it('starts below the STAGING mark when the mark shows, and where it did otherwise', () => {
    expect(banner).toContain("import { STAGING_SELECTION } from '../config/stagingMode';");
    expect(banner).toContain('const LINE_TOP = STAGING_SELECTION.active ? 24 : 6;');
    expect(banner).toContain('style={[styles.wrap, { top: insets.top + LINE_TOP }]}');
    expect(badge).toContain('if (!STAGING_SELECTION.active) return null;');
    // C-80 #4 ②: on iOS the mark moves to the trailing corner; its height under the status bar is the same.
    // C-85 #2: on an iPhone with a notch or island it moves up into the status bar's bottom band (stagingBadgeTop), so on
    // iOS it ends above the line too; elsewhere it is where it was.
    expect(badge).toContain("style={[styles.wrap, stagingBadgePlacement(Platform.OS) === 'end' && styles.wrapEnd, { top: place.top }]}");
    expect(stagingBadgeTop('android', 30)).toEqual({ top: 32, small: false });
    const badgeFont = Number(/fontSize: (\d+),/.exec(badge)?.[1]);
    const badgePad = Number(/paddingVertical: (\d+),/.exec(badge)?.[1]);
    expect(2 + Math.ceil(badgeFont * 1.4) + 2 * badgePad).toBeLessThanOrEqual(24);
  });

  it('still never takes a touch', () => {
    expect(banner).toContain('pointerEvents="none"');
  });
});
