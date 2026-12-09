import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { onReconnect } from '../services/connectivity';
import { checkGoogleReachable, googleReachabilityNow, type GoogleReachability } from '../services/googleReachability';

/**
 * Whether Google can be reached in this app run (m154 fix 3). Starts the one check on first use; while the answer is
 * `unknown` (our server was out of reach too) it asks again once the server answers. While it is `unreachable` it asks
 * again when the app comes back to the foreground (a VPN turned on meanwhile; the service keeps that answer one minute).
 */
export function useGoogleReachability(): GoogleReachability {
  const [state, setState] = useState<GoogleReachability>(() => googleReachabilityNow() ?? 'unknown');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    void checkGoogleReachable().then((result) => {
      if (alive) setState(result);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (state !== 'unknown') return undefined;
    return onReconnect(() => setAttempt((n) => n + 1));
  }, [state]);

  useEffect(() => {
    if (state !== 'unreachable') return undefined;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setAttempt((n) => n + 1);
    });
    return () => sub.remove();
  }, [state]);

  return state;
}
