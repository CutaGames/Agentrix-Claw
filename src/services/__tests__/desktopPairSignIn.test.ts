/**
 * M-48: scanning the desktop app's or the website's sign-in code asks first, says which kind of computer is asking, and
 * contacts the server only after 「登录」. The retries and the "sign in again" answer (REQ-backend-049) are unchanged.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const mockAlert = jest.fn();
jest.mock('react-native', () => ({ Alert: { alert: (...args: unknown[]) => mockAlert(...args) } }));

import { DesktopPairSignInRequiredError } from '../desktopPairConfirm';
import { askDesktopPairSignIn, looksLikeDesktopPairCode, readDesktopPairCode, signInComputerFromCode } from '../desktopPairSignIn';

type Words = { en: string; zh: string };
type Button = { text: string; style?: string; onPress: () => void };
const zh = (words: Words) => words.zh;
const en = (words: Words) => words.en;
const CODE = 'https://agentrix.top/pair?session=s-123&platform=desktop&api=https%3A%2F%2Fapi.agentrix.top%2Fapi';

describe('reading the code', () => {
  it('reads the desktop and the web code; any other platform is the desktop app', () => {
    expect(looksLikeDesktopPairCode(CODE)).toBe(true);
    expect(readDesktopPairCode(CODE)).toEqual({ session: 's-123', platform: 'desktop', apiBase: 'https://api.agentrix.top/api' });
    expect(readDesktopPairCode('https://agentrix.top/pair?session=w-1&platform=web')).toEqual({ session: 'w-1', platform: 'web', apiBase: undefined });
    expect(readDesktopPairCode('https://agentrix.top/pair?session=x&platform=tv').platform).toBe('desktop');
    expect(readDesktopPairCode('https://agentrix.top/pair?platform=web').session).toBeNull();
    expect(looksLikeDesktopPairCode('{"relayToken":"r"}')).toBe(false);
    expect(looksLikeDesktopPairCode('https://clawlink.app/connect?host=10.0.0.2')).toBe(false);
  });
});

describe('asking', () => {
  beforeEach(() => mockAlert.mockReset());
  const call = () => mockAlert.mock.calls[0] as [string, string, Button[], { cancelable: boolean; onDismiss: () => void }];

  it('asks about signing in on this computer, says it is the desktop app, and only 「登录」 answers yes', async () => {
    const answer = askDesktopPairSignIn('desktop', zh);
    const [title, message, buttons] = call();
    expect(title).toBe('要在这台电脑上登录你的账号吗？');
    expect(message).toContain('桌面端');
    expect(message).toContain('别人发来的码不要确认');
    expect(buttons.map((button) => [button.text, button.style ?? null])).toEqual([
      ['取消', 'cancel'],
      ['登录', null],
    ]);
    buttons[1].onPress();
    await expect(answer).resolves.toBe(true);
  });

  it('says 网页端 for a web code; 「取消」 and closing the dialog both answer no', async () => {
    const cancelled = askDesktopPairSignIn('web', zh);
    expect(call()[1]).toContain('网页端');
    call()[2][0].onPress();
    await expect(cancelled).resolves.toBe(false);

    mockAlert.mockReset();
    const dismissed = askDesktopPairSignIn('web', en);
    expect(call()[1]).toContain('Agentrix website');
    expect(call()[3].cancelable).toBe(true);
    call()[3].onDismiss();
    await expect(dismissed).resolves.toBe(false);
  });
});

describe('signing the computer in', () => {
  const code = readDesktopPairCode(CODE);
  function run(answer: boolean, confirm: (session: string, apiBase?: string) => Promise<unknown>) {
    const waits: number[] = [];
    const outcome = signInComputerFromCode(code, zh, {
      confirm,
      ask: async () => answer,
      wait: async (ms: number) => {
        waits.push(ms);
      },
    });
    return { outcome, waits };
  }

  it('contacts nobody unless the person taps 「登录」', async () => {
    const confirm = jest.fn(async (_session: string, _apiBase?: string) => ({ success: true }));
    await expect(run(false, confirm).outcome).resolves.toBe('cancelled');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('confirms once after 「登录」, with the session and the address in the code', async () => {
    const confirm = jest.fn(async (_session: string, _apiBase?: string) => ({ success: true }));
    await expect(run(true, confirm).outcome).resolves.toBe('signed_in');
    expect(confirm.mock.calls).toEqual([['s-123', 'https://api.agentrix.top/api']]);
  });

  it('tries three times a second apart, then says the code has expired', async () => {
    const confirm = jest.fn(async (_session: string, _apiBase?: string): Promise<unknown> => {
      throw new Error('Pairing session not found');
    });
    const { outcome, waits } = run(true, confirm);
    await expect(outcome).rejects.toThrow('桌面端会话已过期或不存在，请在桌面端刷新二维码后重新扫描。');
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([1000, 1000]);
  });

  it('does not retry when this phone has to sign in again (REQ-backend-049)', async () => {
    const confirm = jest.fn(async (_session: string, _apiBase?: string): Promise<unknown> => {
      throw new DesktopPairSignInRequiredError();
    });
    await expect(run(true, confirm).outcome).rejects.toThrow('请重新登录后再扫码。');
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('refuses a code without a session before asking anything', async () => {
    const ask = jest.fn(async () => true);
    const confirm = jest.fn(async (_session: string, _apiBase?: string) => ({}));
    await expect(signInComputerFromCode({ session: null, platform: 'web' }, zh, { confirm, ask })).rejects.toThrow('二维码缺少会话信息。');
    expect(ask).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
});
