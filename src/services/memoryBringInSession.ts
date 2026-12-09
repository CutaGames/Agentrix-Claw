/**
 * The memory bring-in client (memoryBringIn.ts) bound to this app's session: the same transport, API base and token as the
 * other twin clients (twinHuddleSession.ts). The archive goes up as raw bytes with the app's own fetch (React Native sends
 * a Uint8Array body as binary); a non-2xx answer stays an answer.
 */
import * as Crypto from 'expo-crypto';
import { getApiConfig } from './api';
import { appInstallHeadersForV1 } from './appInstallHeaders';
import { mobileV6HttpTransport } from './mobileV6Runtime';
import { useAuthStore } from '../stores/authStore';
import { createMemoryBringInClient, type MemoryBringInClient } from './memoryBringIn';
import { createBroughtInClient, type BroughtInClient } from './broughtInMemories';
import { pickBringInFile, type BringInFilePick } from './memoryBringInFile';

async function uploadBytes(input: { path: string; headers: Record<string, string>; bytes: Uint8Array }) {
  const installHeaders = await appInstallHeadersForV1(input.path, getApiConfig().baseUrl);
  const response = await fetch(input.path, { method: 'POST', headers: { ...installHeaders, ...input.headers }, body: input.bytes as unknown as BodyInit });
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  return { status: response.status, headers: {}, body };
}

export function mobileMemoryBringInClient(): MemoryBringInClient {
  return createMemoryBringInClient({
    http: mobileV6HttpTransport,
    upload: uploadBytes,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
    newKey: () => Crypto.randomUUID(),
  });
}
/**
 * O-16 #6: the system file picker, loaded at the tap. A build without the expo-document-picker native module (an older
 * development client) throws inside this `require`, and pickBringInFile turns that into 「这个版本还不能在手机上选文件」.
 */
export function pickBringInFileOnPhone(): Promise<BringInFilePick> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  return pickBringInFile(() => require('expo-document-picker'));
}

/** Reads the picked file and removes the picker's copy afterwards (memoryBringInFileReader.ts). */
export { phoneBringInFileReader } from './memoryBringInFileReader';

/** 记忆中心「带进来的」 (broughtInMemories.ts), on the same session. */
export function mobileBroughtInClient(): BroughtInClient {
  return createBroughtInClient({
    http: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
    newKey: () => Crypto.randomUUID(),
  });
}
