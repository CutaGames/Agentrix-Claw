/**
 * fix8 F-4: the comparison switches for "the first tap after going back does nothing". Off (nothing set) they change
 * nothing; each value only does what its name says; the touch log never takes the responder and logs no text.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { navF4StackOverrides, navF4TouchLine, navF4TouchLogProps, readNavF4Probe, NAV_F4_PROBE } from '../navF4Probe';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', file), 'utf8').replace(/\r\n/g, '\n');

describe('navF4Probe', () => {
  it('is off unless set, and off adds nothing to a stack', () => {
    const off = readNavF4Probe({});
    expect(off).toEqual({ animation: null, freezeOnBlur: false, touchLog: false });
    expect(navF4StackOverrides(off)).toEqual({});
    // The test environment sets none of them, so the app sees the same.
    expect(NAV_F4_PROBE).toEqual(off);
    expect(navF4StackOverrides()).toEqual({});
  });

  it('takes only the listed values', () => {
    expect(navF4StackOverrides(readNavF4Probe({ animation: 'none' }))).toEqual({ animation: 'none' });
    expect(navF4StackOverrides(readNavF4Probe({ animation: 'fade', freeze: '1' }))).toEqual({ animation: 'fade', freezeOnBlur: true });
    for (const animation of ['', 'slide', 'NONE', '1']) expect(readNavF4Probe({ animation }).animation).toBeNull();
    for (const value of ['', 'true', '0']) {
      expect(readNavF4Probe({ freeze: value }).freezeOnBlur).toBe(false);
      expect(readNavF4Probe({ touchLog: value }).touchLog).toBe(false);
    }
    expect(readNavF4Probe({ touchLog: '1' }).touchLog).toBe(true);
  });

  it('the touch log logs position and time only and never takes the responder', () => {
    const lines: string[] = [];
    const props = navF4TouchLogProps((line) => lines.push(line));
    const event = { nativeEvent: { pageX: 120.4, pageY: 300.6, timestamp: 1000.2 } };
    props.onTouchStart(event);
    expect(props.onStartShouldSetResponderCapture(event)).toBe(false);
    props.onTouchEnd(event);
    props.onTouchCancel({});
    expect(lines).toEqual([
      '[nav-f4] touch-start x=120 y=301 t=1000',
      '[nav-f4] responder-asked x=120 y=301 t=1000',
      '[nav-f4] touch-end x=120 y=301 t=1000',
      '[nav-f4] touch-cancel x=? y=? t=?',
    ]);
    expect(navF4TouchLine('touch-start', { nativeEvent: { pageX: Number.NaN } })).toBe('[nav-f4] touch-start x=? y=? t=?');
    const log = jest.fn();
    navF4TouchLogProps(log as never).onTouchStart(event);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('is wired into the 需要你 / 分身 / 我的 stacks, the 通知 sheet and (only when on) the app root', () => {
    expect(read('src/navigation/four-zone/FourZoneTabNavigator.tsx')).toMatch(/headerBackButtonDisplayMode: 'minimal',\n\s+\/\/ fix8 F-4[^\n]*\n\s+\.\.\.navF4StackOverrides\(\),\n\s+\} as const;/);
    expect(read('src/navigation/MeStackNavigator.tsx')).toMatch(/color: colors\.textPrimary \}\),\n\s+\/\/ fix8 F-4[^\n]*\n\s+\.\.\.navF4StackOverrides\(\),\n\s+\}\)\}/);
    expect(read('src/navigation/RootNavigator.tsx')).toContain("component={InboxScreen}\n              options={{ presentation: 'modal', animation: 'slide_from_bottom', ...navF4StackOverrides() }}");
    const app = read('App.tsx');
    expect(app).toContain('{NAV_F4_PROBE.touchLog ? (');
    expect(app).toMatch(/\) : \(\n\s+<AppNavigator \/>\n\s+\)\}/);
  });

  it('no build sets them, and the film build refuses them (review L4)', () => {
    const workflow = read('.github/workflows/build-apk.yml');
    // No job env entry sets them; they appear only in the release-film guard (its print line and refuse loop).
    expect(workflow).not.toMatch(/^\s*EXPO_PUBLIC_NAV_F4_[A-Z_]+:/m);
    expect(workflow).toMatch(/for v in [A-Z0-9_ ]* NAV_F4_ANIMATION NAV_F4_FREEZE NAV_F4_TOUCH_LOG; do/);
    expect(read('ops/ios-release/release-film-env.mjs')).not.toContain('EXPO_PUBLIC_NAV_F4_');
  });
});
