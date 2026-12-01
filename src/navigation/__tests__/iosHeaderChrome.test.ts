/**
 * C-80 #4 ② ③ (iOS): the STAGING mark covered the centred title of a pushed screen (「发起商量」, 「设置与隐私」), and the back arrow of
 * 设置与隐私 said 「MyHome」, the route name of the page it was opened from, which has no title. Android shows neither.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { STAGING_BADGE_IOS_SMALL_HEIGHT, stagingBadgePlacement, stagingBadgeTop } from '../../services/stagingSwitch';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8').replace(/\r\n/g, '\n');

describe('the STAGING mark on iOS (C-80 #4 ②)', () => {
  it('goes to the trailing corner on iOS and stays in the middle elsewhere', () => {
    expect(stagingBadgePlacement('ios')).toBe('end');
    expect(stagingBadgePlacement('android')).toBe('center');
    expect(stagingBadgePlacement('web')).toBe('center');
  });
  it('the badge uses it, and only moves the mark sideways', () => {
    const badge = read('components/StagingBadge.tsx');
    expect(badge).toContain("stagingBadgePlacement(Platform.OS) === 'end' && styles.wrapEnd");
    expect(badge).toContain("wrapEnd: { alignItems: 'flex-end', paddingRight: 12 },");
    expect(badge).toContain('const place = stagingBadgeTop(Platform.OS, insets.top);');
    expect(badge).toContain('{ top: place.top }');
  });
});
// C-85 #2 (iOS): on 伙伴 the mark ([310,64–390,81]) covered the top third of the 对话设置 gear ([354,72–390,108]) at the trailing
// edge of the page's own bar. On an iPhone with a notch or island it now sits, small, in the empty band at the bottom of the
// status bar, ending 2 pt above the page.
describe('the STAGING mark clears the bar of every page on a notched iPhone (C-85 #2)', () => {
  it('sits in the status bar band on iOS, and below it otherwise', () => {
    expect(stagingBadgeTop('ios', 62)).toEqual({ top: 46, small: true });
    expect(stagingBadgeTop('ios', 47)).toEqual({ top: 31, small: true });
    expect(46 + STAGING_BADGE_IOS_SMALL_HEIGHT).toBeLessThanOrEqual(62 - 2);
    // An iPhone without a notch has the clock in the middle of a 20 pt bar: the mark stays under it.
    expect(stagingBadgeTop('ios', 20)).toEqual({ top: 22, small: false });
    expect(stagingBadgeTop('android', 24)).toEqual({ top: 26, small: false });
  });
  it('the small mark is 14 pt tall', () => {
    const badge = read('components/StagingBadge.tsx');
    expect(badge).toContain('textSmall: { fontSize: 9, lineHeight: 12, paddingVertical: 1, paddingHorizontal: 8 },');
    expect(badge).toContain('style={[styles.text, place.small && styles.textSmall]}');
    expect(STAGING_BADGE_IOS_SMALL_HEIGHT).toBe(12 + 2);
  });
});

describe('the back arrow shows no route name on iOS (C-80 #4 ③)', () => {
  const stacks = [
    'navigation/MeStackNavigator.tsx',
    'navigation/SummonStackNavigator.tsx',
    'navigation/WorldStackNavigator.tsx',
    'navigation/PlazaStackNavigator.tsx',
    'navigation/four-zone/FourZoneTabNavigator.tsx',
    'navigation/agent-first/AgentFirstTabNavigator.tsx',
  ];
  it.each(stacks)('%s shows the arrow alone', (file) => {
    expect(read(file)).toContain("headerBackButtonDisplayMode: 'minimal',");
  });
});
