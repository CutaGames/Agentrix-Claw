/**
 * Can this phone reach Google right now (m154 fix 3)? In mainland China our server answers (Cloudflare since 12-09) but
 * Google does not, so 「用 Google 继续」, the Gmail sign-in page and a Google search open pages that never load.
 *
 * One short request per app run (`generate_204`, 4 s). Any HTTP answer means reachable. No answer means unreachable,
 * unless our own server is out of reach too: then the phone may simply have no network, the server banner already says
 * so, and nothing is concluded about Google (`unknown`, not kept, asked again next time). `reachable` is kept for the
 * rest of the run, `unreachable` for one minute.
 */
import { getConnectivity } from './connectivity';

export type GoogleReachability = 'reachable' | 'unreachable' | 'unknown';

export const GOOGLE_PROBE_URL = 'https://www.google.com/generate_204';
export const GOOGLE_PROBE_TIMEOUT_MS = 4_000;

type FetchLike = (url: string, init: { method: string; signal?: AbortSignal }) => Promise<unknown>;

/**
 * How long `unreachable` is kept (m154 fix review #4): a person may turn on a VPN mid-run, so after this the next caller
 * asks again. `reachable` is kept for the run.
 */
export const GOOGLE_UNREACHABLE_RECHECK_MS = 60_000;

let settled: Exclude<GoogleReachability, 'unknown'> | null = null;
let settledAt = 0;
let inFlight: Promise<GoogleReachability> | null = null;

function keptAnswer(now: number): Exclude<GoogleReachability, 'unknown'> | null {
  if (settled === 'unreachable' && (now < settledAt || now - settledAt >= GOOGLE_UNREACHABLE_RECHECK_MS)) return null;
  return settled;
}

/** The kept answer for this run, or null when none has been reached yet (or an `unreachable` is due a recheck). */
export function googleReachabilityNow(now: number = Date.now()): Exclude<GoogleReachability, 'unknown'> | null {
  return keptAnswer(now);
}

async function probe(fetchImpl: FetchLike, timeoutMs: number): Promise<GoogleReachability> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve('timeout');
    }, timeoutMs);
  });
  try {
    const answer = await Promise.race([
      fetchImpl(GOOGLE_PROBE_URL, { method: 'GET', signal: controller?.signal }).then(() => 'answered' as const),
      deadline,
    ]);
    if (answer === 'answered') return 'reachable';
  } catch {
    // No HTTP answer.
  } finally {
    if (timer) clearTimeout(timer);
  }
  return getConnectivity() === 'offline' ? 'unknown' : 'unreachable';
}

/** Asks once per run (an `unreachable` again after a minute); concurrent callers share the one request. */
export function checkGoogleReachable(
  fetchImpl: FetchLike = (url, init) => fetch(url, init),
  timeoutMs: number = GOOGLE_PROBE_TIMEOUT_MS,
  now: () => number = Date.now,
): Promise<GoogleReachability> {
  const kept = keptAnswer(now());
  if (kept) return Promise.resolve(kept);
  if (inFlight) return inFlight;
  inFlight = probe(fetchImpl, timeoutMs).then((result) => {
    if (result !== 'unknown') {
      settled = result;
      settledAt = now();
    }
    inFlight = null;
    return result;
  });
  return inFlight;
}

/** Tests only. */
export function resetGoogleReachabilityForTests(): void {
  settled = null;
  settledAt = 0;
  inFlight = null;
}

export const GOOGLE_UNREACHABLE_SIGN_IN_LINE = Object.freeze({
  zh: '当前网络连不上 Google，请用邮箱验证码登录。',
  en: "This network can't reach Google. Sign in with an email code instead.",
});

export const GOOGLE_UNREACHABLE_SIGN_IN_LINE_NO_CODE = Object.freeze({
  zh: '当前网络连不上 Google，请用其他方式登录。',
  en: "This network can't reach Google. Use another way to sign in.",
});

export const GOOGLE_UNREACHABLE_AUTH_PAGE = Object.freeze({
  title: Object.freeze({ zh: '授权页在 Google', en: 'The sign-in page is on Google' }),
  body: Object.freeze({
    zh: '当前网络连不上 Google。授权要在 Google 的页面上完成，能访问 Google 时才能连上。',
    en: "This network can't reach Google. You finish on Google's own page, so this only works where Google can be reached.",
  }),
  cancel: Object.freeze({ zh: '先不连', en: 'Not now' }),
  openAnyway: Object.freeze({ zh: '仍然打开', en: 'Open anyway' }),
});
