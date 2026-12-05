/**
 * Machine economy stage 1, block E (src/services/machineMarketRuntime.ts): "open" shows the leaving notice first, "not now"
 * opens nothing, "go to their site" opens our own redirect exactly once, and nothing is shown for a bad reference or an
 * API host that is not ours. React Native, the API config and the transport are stubbed (no renderer in this jest).
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockAlert = jest.fn();
const mockOpenURL = jest.fn(async (_url: string) => true);
const mockConfig: { baseUrl: string; token?: string } = { baseUrl: 'https://api.agentrix.top/api' };

jest.mock('react-native', () => ({ Alert: { alert: mockAlert }, Linking: { openURL: mockOpenURL }, Platform: { OS: 'android' } }), { virtual: true });
jest.mock('../api', () => ({ getApiConfig: () => mockConfig }));
jest.mock('../mobileV6Runtime', () => ({ mobileV6HttpTransport: { request: jest.fn() } }));

import { openMachineOfferWithNotice } from '../machineMarketRuntime';

type Button = { text: string; style?: string; onPress?: () => void };
const REF = `mof_${'b'.repeat(32)}`;
const t = (copy: { zh: string; en: string }) => copy.zh;

function buttons(): Button[] {
  expect(mockAlert).toHaveBeenCalledTimes(1);
  return mockAlert.mock.calls[0][2] as Button[];
}

describe('openMachineOfferWithNotice', () => {
  beforeEach(() => {
    mockAlert.mockClear();
    mockOpenURL.mockClear();
    mockConfig.baseUrl = 'https://api.agentrix.top/api';
  });

  it('shows the leaving notice naming the source, and opens nothing by itself', () => {
    openMachineOfferWithNotice(t, 'Azure 公开价目', REF, 'mobile');
    const [title, body] = mockAlert.mock.calls[0] as [string, string];
    expect(title).toBe('你将离开 Agentrix');
    expect(body).toContain('「Azure 公开价目」');
    expect(buttons().map((b) => b.text)).toEqual(['先不去', '去对方网站']);
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it('"not now" opens nothing; "go" opens our redirect once', () => {
    openMachineOfferWithNotice(t, null, REF, 'chat');
    const [stay, go] = buttons();
    expect(stay.style).toBe('cancel');
    stay.onPress?.();
    expect(mockOpenURL).not.toHaveBeenCalled();
    go.onPress?.();
    expect(mockOpenURL).toHaveBeenCalledTimes(1);
    expect(mockOpenURL).toHaveBeenCalledWith(`https://api.agentrix.top/api/machine-market/go/${REF}?ch=chat`);
  });

  it('staging opens the staging redirect', () => {
    mockConfig.baseUrl = 'https://stg.agentrix.top/api';
    openMachineOfferWithNotice(t, null, REF, 'mobile');
    buttons()[1].onPress?.();
    expect(mockOpenURL).toHaveBeenCalledWith(`https://stg.agentrix.top/api/machine-market/go/${REF}?ch=mobile`);
  });

  it('a bad reference shows nothing and opens nothing', () => {
    for (const ref of [null, 'https://evil.example/x', '../admin']) openMachineOfferWithNotice(t, null, ref, 'mobile');
    expect(mockAlert).not.toHaveBeenCalled();
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it('an API host that is not production or staging shows nothing and opens nothing', () => {
    for (const base of ['https://localhost:3000/api', 'https://evil.example/api']) {
      mockConfig.baseUrl = base;
      openMachineOfferWithNotice(t, null, REF, 'mobile');
    }
    expect(mockAlert).not.toHaveBeenCalled();
    expect(mockOpenURL).not.toHaveBeenCalled();
  });
});
