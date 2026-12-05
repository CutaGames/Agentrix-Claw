/**
 * fix8 F-4 (P2 12-05): after going back, the first tap sometimes does nothing (iOS 3 of 5 on 我的; Android once after the
 * system back on a page opened from a link and once on 通知's ✕). Nothing in the JS code was found to eat it (fix7: no global
 * layer, no capture responder, no custom stack animation). What is left is the native transition (react-native-screens 4.16
 * on the new architecture) or the responder state. This file lets coord compare on the simulator without a code change:
 * restart Metro with one of these set, run the same taps, and read the log. With none set, nothing changes.
 *
 * - EXPO_PUBLIC_NAV_F4_ANIMATION=none | fade: the 需要你 / 分身 / 我的 stacks and the 通知 sheet use that transition;
 * - EXPO_PUBLIC_NAV_F4_FREEZE=1: the same stacks freeze pages that are not on screen (`freezeOnBlur`);
 * - EXPO_PUBLIC_NAV_F4_TOUCH_LOG=1: every touch that reaches JS is logged as `[nav-f4] …` (start / end / cancel, and
 *   whether the responder system was asked), so a lost tap shows as "never reached JS" or "reached JS, no responder".
 * Never set in a formal build.
 */

export type NavF4Animation = 'none' | 'fade';

export interface NavF4Probe {
  animation: NavF4Animation | null;
  freezeOnBlur: boolean;
  touchLog: boolean;
}

export function readNavF4Probe(env: { animation?: string; freeze?: string; touchLog?: string }): NavF4Probe {
  const animation = env.animation === 'none' || env.animation === 'fade' ? env.animation : null;
  return { animation, freezeOnBlur: env.freeze === '1', touchLog: env.touchLog === '1' };
}

// Read as literal member expressions so the Expo build inlines them.
export const NAV_F4_PROBE: NavF4Probe = readNavF4Probe({
  animation: process.env.EXPO_PUBLIC_NAV_F4_ANIMATION,
  freeze: process.env.EXPO_PUBLIC_NAV_F4_FREEZE,
  touchLog: process.env.EXPO_PUBLIC_NAV_F4_TOUCH_LOG,
});

/** The stack options the probe adds; `{}` when it is off, so a spread of it changes nothing. */
export function navF4StackOverrides(probe: NavF4Probe = NAV_F4_PROBE): { animation?: NavF4Animation; freezeOnBlur?: true } {
  return {
    ...(probe.animation ? { animation: probe.animation } : {}),
    ...(probe.freezeOnBlur ? { freezeOnBlur: true as const } : {}),
  };
}

type TouchEventLike = { nativeEvent?: { pageX?: number; pageY?: number; timestamp?: number } };

/** One log line per touch phase: rounded position and time only (no text, no ids). */
export function navF4TouchLine(phase: string, event: TouchEventLike): string {
  const n = event.nativeEvent ?? {};
  const at = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : '?');
  return `[nav-f4] ${phase} x=${at(n.pageX)} y=${at(n.pageY)} t=${at(n.timestamp)}`;
}

/** Props for the root View when the touch log is on: logs and never takes the responder. */
export function navF4TouchLogProps(log: (line: string) => void = console.log) {
  return {
    onTouchStart: (e: TouchEventLike) => log(navF4TouchLine('touch-start', e)),
    onTouchEnd: (e: TouchEventLike) => log(navF4TouchLine('touch-end', e)),
    onTouchCancel: (e: TouchEventLike) => log(navF4TouchLine('touch-cancel', e)),
    onStartShouldSetResponderCapture: (e: TouchEventLike) => {
      log(navF4TouchLine('responder-asked', e));
      return false;
    },
  };
}
