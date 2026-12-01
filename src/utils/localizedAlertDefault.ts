export const ALERT_OK_TEXT = { en: 'OK', zh: '确定' } as const;

const wrapped = new WeakSet<object>();

/**
 * React Native's Android alert adds a hard-coded English 「OK」 when a call passes no buttons (iOS picks the word by the
 * system language, not the app's), and about 800 calls in the app pass none. Wrapping `Alert.alert` once at start-up
 * gives those calls the word in the app language. Calls that pass their own buttons, even an empty list, are untouched.
 */
export function installLocalizedAlertDefault<B extends { text?: string }, O>(
  host: { alert: (title: string, message?: string, buttons?: B[], options?: O) => void },
  currentLanguage: () => 'en' | 'zh',
): void {
  if (wrapped.has(host)) return;
  wrapped.add(host);
  const original = host.alert.bind(host);
  host.alert = (title, message, buttons, options) =>
    original(title, message, buttons ?? [{ text: ALERT_OK_TEXT[currentLanguage()] } as B], options);
}
