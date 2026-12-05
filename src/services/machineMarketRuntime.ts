/**
 * Machine economy stage 1, block E: the machine market client the screens use, wired to the app's transport and session
 * (machineMarket.ts holds the logic and is tested without React Native). The token is read again for every request.
 */
import { Alert, Linking } from 'react-native';
import { getApiConfig } from './api';
import { mobileV6HttpTransport } from './mobileV6Runtime';
import { createMobileMachineMarketClient, machineMarketLeaveNotice, machineMarketOpenUrl, type MobileMachineMarketClient } from './machineMarket';
import type { MachineMarketChannelV1 } from '../../shared/types/machine-market';

export { MACHINE_MARKET_QUERY_KEY } from './machineMarket';

const FALLBACK_API_BASE = 'https://api.agentrix.top/api';

export function mobileMachineMarketClient(): MobileMachineMarketClient {
  return createMobileMachineMarketClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || FALLBACK_API_BASE,
    token: () => getApiConfig().token ?? null,
  });
}

/** Our redirect for an offer on this app's API origin, or `null`. */
export function mobileMachineMarketOpenUrl(offerRef: string | null, channel: MachineMarketChannelV1): string | null {
  return machineMarketOpenUrl(getApiConfig().baseUrl || FALLBACK_API_BASE, offerRef, channel);
}

/**
 * "Open": the leaving notice first (design 8); only "go to their site" opens our redirect in the system browser. Nothing
 * happens for an offer reference that is not one. The app stays on the page it was on.
 */
export function openMachineOfferWithNotice(t: (copy: { zh: string; en: string }) => string, sourceName: string | null, offerRef: string | null, channel: MachineMarketChannelV1): void {
  const url = mobileMachineMarketOpenUrl(offerRef, channel);
  if (!url) return;
  const notice = machineMarketLeaveNotice(sourceName);
  Alert.alert(t(notice.title), t(notice.body), [
    { text: t(notice.stay), style: 'cancel' },
    { text: t(notice.go), onPress: () => void Linking.openURL(url).catch(() => undefined) },
  ]);
}
