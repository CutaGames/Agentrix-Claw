/**
 * C-103 #3 (iOS): on a page pushed onto the 分身, 我的 or 需要你 stack, back is a JS goBack (JsHeaderBack.tsx), not the
 * native arrow. On iOS the native arrow left some pages standing (权限与急停, 带入与备份, 收入与回执, 留言) while a JS pop
 * went back, and why could not be found from the JS side; coord chose to change every pushed page at once, on iOS only.
 * - iOS, a page with a page under it in its stack: the JS 「‹」.
 * - iOS, the stack's home page (需要你, 分身, 我的) with nothing under it: no back.
 * - iOS, any other page that is alone in its stack (A5-26): the JS 「‹」 too. A link from another tab, a push or 需要你's
 *   order row opens a page straight in a stack that was not opened yet (no `initial: false`), so nothing is under it; the
 *   native header drew no back there, and the three pages with their own JS back (FIX-5, A5-17 ①, A5-18) always drew
 *   one. It goes back where the user came from (the tab history), else to the stack's home.
 * - Android (and anything else): the native header back, unchanged.
 * Pure (no React Native import), so the tests can call it.
 */
export type JsBackHeaderV1 = 'js' | 'none' | 'native';

export function jsBackHeader(os: string, canGoBack: boolean | undefined, isStackHome = false): JsBackHeaderV1 {
  if (os !== 'ios') return 'native';
  if (canGoBack === true) return 'js';
  return isStackHome ? 'none' : 'js';
}

/** The pages that had their own JS back before C-103 keep their testIDs (FIX-5, C-94 #4 ①, C-96 #1). */
const JS_BACK_TEST_IDS: Readonly<Record<string, string>> = {
  SovereigntyControlPlane: 'permissions-back',
  MyImport: 'my-import-back',
  TwinIncome: 'twin-income-back',
};

export function jsBackTestId(routeName: string): string {
  return JS_BACK_TEST_IDS[routeName] ?? `back-${routeName}`;
}
