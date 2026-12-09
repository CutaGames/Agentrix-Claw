/**
 * O-05 (12-06 inventory, E335): what the phone is when a build or an OTA bundle sets no switch.
 *
 * The four-zone IA (E45) and M0 (the film) are what users have. Before 1.5.3 both were off unless the build set them,
 * so a bundle made without the release-film env (an `eas update` from a laptop, say) would have sent every user back
 * to the old 世界 / 召唤 / 集市 / 我 tabs. Now they are on unless the build says '0' or 'false':
 * .github/workflows/build-apk.yml says '0' for the four-zone IA only on build/mobile-baseline-* fixtures, and for M0
 * on every ref outside the film (four-zone previews, signing checks, baselines), so CI builds come out as before.
 *
 * Callers read `process.env.EXPO_PUBLIC_*` as a literal member expression and pass the value in, so Babel still
 * inlines it at build time.
 */
export function onUnlessSwitchedOff(value: unknown): boolean {
  return !(value === '0' || value === 'false');
}

/**
 * O-29 (1.5.4): every other build switch is off unless the build says exactly '1' ('true', 'yes' and the rest are
 * off). The switch registry (src/config/mobileSwitches.ts) lists every EXPO_PUBLIC_* name and which of the two
 * readings it has; src/services/__tests__/mobileSwitchRegistry.test.ts checks every read in the app code.
 */
export function switchedOn(value: unknown): boolean {
  return value === '1';
}
