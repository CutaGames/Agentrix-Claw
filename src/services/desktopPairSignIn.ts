/**
 * M-48: the sign-in code the desktop app and the website show (`https://agentrix.top/pair?session=…&platform=…&api=…`).
 * Anyone can make such a code on their own computer and get someone else to scan it, so scanning one never signs a
 * computer in by itself: the phone first says what is asking (the desktop app or a browser) and only confirms after the
 * person taps 「登录」. Without that tap nothing reaches the server.
 */
import { Alert } from 'react-native';
import { isDesktopPairSignInRequiredError } from './desktopPairConfirm';

type Words = { en: string; zh: string };
type Say = (words: Words) => string;

export type DesktopPairPlatform = 'desktop' | 'web';

export interface DesktopPairCode {
  session: string | null;
  platform: DesktopPairPlatform;
  apiBase?: string;
}

export function looksLikeDesktopPairCode(text: string): boolean {
  return text.includes('agentrix.top/pair') || text.includes('platform=desktop') || text.includes('platform=web');
}

/** Throws, like `new URL`, for text that is not a URL. Any platform other than `web` is the desktop app. */
export function readDesktopPairCode(text: string): DesktopPairCode {
  const url = new URL(text);
  return {
    session: url.searchParams.get('session'),
    platform: url.searchParams.get('platform') === 'web' ? 'web' : 'desktop',
    apiBase: url.searchParams.get('api') || undefined,
  };
}

export function desktopPairPlatformLabel(platform: DesktopPairPlatform, say: Say): string {
  return say(platform === 'web' ? { en: 'Web', zh: '网页端' } : { en: 'Desktop', zh: '桌面端' });
}

export const DESKTOP_PAIR_ASK_TEXT = {
  title: { en: 'Sign in to your account on this computer?', zh: '要在这台电脑上登录你的账号吗？' },
  desktop: {
    en: 'This is a sign-in code from the Agentrix desktop app. Once signed in, that computer can use your account for anything. Only confirm for the computer in front of you, never for a code someone sent you.',
    zh: '这是 Agentrix 桌面端的登录码。登录以后，那台电脑可以用你的账号做任何事。只在你面前这台电脑上确认；别人发来的码不要确认。',
  },
  web: {
    en: 'This is a sign-in code from the Agentrix website. Once signed in, that browser can use your account for anything. Only confirm for the computer in front of you, never for a code someone sent you.',
    zh: '这是 Agentrix 网页端的登录码。登录以后，那个浏览器可以用你的账号做任何事。只在你面前这台电脑上确认；别人发来的码不要确认。',
  },
  cancel: { en: 'Cancel', zh: '取消' },
  signIn: { en: 'Sign in', zh: '登录' },
} as const;

/** True only for 「登录」. 「取消」 and closing the dialog (Android back, a tap outside) are false. */
export function askDesktopPairSignIn(platform: DesktopPairPlatform, say: Say): Promise<boolean> {
  const text = DESKTOP_PAIR_ASK_TEXT;
  return new Promise((resolve) => {
    Alert.alert(
      say(text.title),
      say(text[platform]),
      [
        { text: say(text.cancel), style: 'cancel', onPress: () => resolve(false) },
        { text: say(text.signIn), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

export interface DesktopPairSignInDeps {
  confirm: (session: string, apiBase?: string) => Promise<unknown>;
  ask?: (platform: DesktopPairPlatform, say: Say) => Promise<boolean>;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Asks, then confirms: up to 3 tries a second apart (the session may still be on its way), except that a refusal because
 * the phone's token is not a sign-in is not retried (REQ-backend-049). Returns 'cancelled' without contacting the server
 * unless the person taps 「登录」; otherwise throws the error to show.
 */
export async function signInComputerFromCode(code: DesktopPairCode, say: Say, deps: DesktopPairSignInDeps): Promise<'signed_in' | 'cancelled'> {
  if (!code.session) throw new Error(say({ en: 'QR code missing session info.', zh: '二维码缺少会话信息。' }));
  const ask = deps.ask ?? askDesktopPairSignIn;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  if (!(await ask(code.platform, say))) return 'cancelled';
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await deps.confirm(code.session, code.apiBase);
      return 'signed_in';
    } catch (error) {
      lastErr = error;
      if (isDesktopPairSignInRequiredError(error)) break;
      if (attempt < 2) await wait(1000);
    }
  }
  if (isDesktopPairSignInRequiredError(lastErr)) {
    throw new Error(say({ en: 'Sign in again on this phone, then scan the code again.', zh: '请重新登录后再扫码。' }));
  }
  const label = desktopPairPlatformLabel(code.platform, say);
  throw new Error(
    say({
      en: `${label} session expired or not found. Please refresh the QR code on ${label} and try again.`,
      zh: `${label}会话已过期或不存在，请在${label}刷新二维码后重新扫描。`,
    }),
  );
}
