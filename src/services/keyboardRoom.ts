/**
 * Where a page ends and how far it scrolls while the keyboard is open (hooks/useKeyboardRoom). Every place is measured
 * from the top of the screen, in dp.
 */

/** Kept above the field being typed in: its top never scrolls out of the page to show what is under it. */
const FIELD_TOP_MARGIN = 12;

/**
 * How much of the page the open keyboard covers, so the page can end where the keys start. 0 when the keyboard starts
 * under the page (or the window already shrank for it).
 */
export function keyboardRoom(page: { top: number; height: number }, keyboardTop: number): number {
  const covered = Math.round(page.top + page.height - keyboardTop);
  return Number.isFinite(covered) && covered > 0 ? covered : 0;
}

/**
 * Where to scroll so the rows under the field (underField dp of them: the button that saves it) show above the keyboard
 * as well, or null when they already do.
 */
export function keyboardRevealScroll(at: { fieldTop: number; fieldHeight: number; underField: number; pageTop: number; keyboardTop: number; offset: number }): number | null {
  const hidden = at.fieldTop + at.fieldHeight + at.underField - at.keyboardTop;
  const spare = at.fieldTop - at.pageTop - FIELD_TOP_MARGIN;
  const by = Math.round(Math.min(hidden, spare));
  return Number.isFinite(by) && by > 0 ? Math.max(0, Math.round(at.offset)) + by : null;
}
