/**
 * polish-m2 (C-121 #7): what a screen reader says for a checkbox, a busy control and a spinner on a Chinese screen.
 *
 * On iOS, React Native says a checkbox as RCTLocalizedString("checkbox") + ("checked" | "unchecked"), a busy control as
 * ("busy"), and UIKit says a spinner as "In progress". Both come from the app bundle's localizations, and the app ships
 * English only (app.json has no CFBundleLocalizations), so a Chinese screen heard 「checkbox, unchecked」 and
 * 「In progress」. Shared controls give the words themselves on iOS when the interface is Chinese. Android (TalkBack uses
 * the system language) and the English interface get exactly the props they had before.
 */
export const A11Y_ZH_WORDS = {
  checkbox: '复选框',
  checked: '已勾选',
  unchecked: '未勾选',
  working: '正在处理',
} as const;

function zhOnIos(zh: boolean, os: string): boolean {
  return zh && os === 'ios';
}

export interface CheckboxA11yProps {
  accessibilityRole: 'checkbox' | 'button';
  accessibilityState: { checked?: boolean; disabled: boolean };
  accessibilityValue?: { text: string };
}

/**
 * Props for a pressable checkbox. Other cases: role checkbox + checked state, as before. iOS in Chinese: a button whose
 * value says 「复选框，已勾选」 / 「复选框，未勾选」, with no checked state (iOS would add the English word for it).
 */
export function checkboxA11y(checked: boolean, zh: boolean, os: string, disabled: boolean = false): CheckboxA11yProps {
  if (!zhOnIos(zh, os)) return { accessibilityRole: 'checkbox', accessibilityState: { checked, disabled } };
  return {
    accessibilityRole: 'button',
    accessibilityState: { disabled },
    accessibilityValue: { text: `${A11Y_ZH_WORDS.checkbox}，${checked ? A11Y_ZH_WORDS.checked : A11Y_ZH_WORDS.unchecked}` },
  };
}

/**
 * The accessibility state of a control whose label already says it is working (「正在处理」). iOS in Chinese drops
 * `busy`, which iOS would read as the English 「busy」; everything else is returned as given.
 */
export function busyA11yState<T extends { busy?: boolean }>(state: T, zh: boolean, os: string): Omit<T, 'busy'> | T {
  if (!zhOnIos(zh, os)) return state;
  const { busy: _busy, ...rest } = state;
  return rest;
}

/** Props for a spinner: on iOS in Chinese it is called 「正在处理」 instead of UIKit's 「In progress」; otherwise none. */
export function spinnerA11y(zh: boolean, os: string): { accessibilityLabel?: string } {
  return zhOnIos(zh, os) ? { accessibilityLabel: A11Y_ZH_WORDS.working } : {};
}
