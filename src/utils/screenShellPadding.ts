/**
 * How far a page without a navigation header stays away from the top and bottom of the display (mobile audit M-01).
 * Android draws edge to edge (`android/gradle.properties`: `edgeToEdgeEnabled=true`), so such a page starts under the
 * status bar unless it pads itself.
 *   - 'tab': the first page of a tab. The tab bar is below it, so only the top.
 *   - 'full': a page that covers the whole display. Top and bottom.
 *   - 'sheet': a page opened with `presentation: 'modal'`. On iOS that is a sheet which already starts below the
 *     status bar; on Android it covers the whole display.
 */
export type ScreenShellKind = 'tab' | 'full' | 'sheet';

export interface ScreenInsetsLike {
  top?: number | null;
  bottom?: number | null;
}

const inset = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

export function screenShellPadding(
  kind: ScreenShellKind,
  platform: string,
  insets: ScreenInsetsLike | null | undefined,
): { paddingTop: number; paddingBottom: number } {
  const top = inset(insets?.top);
  const bottom = inset(insets?.bottom);
  if (kind === 'tab') return { paddingTop: top, paddingBottom: 0 };
  if (kind === 'sheet' && platform === 'ios') return { paddingTop: 0, paddingBottom: bottom };
  return { paddingTop: top, paddingBottom: bottom };
}
