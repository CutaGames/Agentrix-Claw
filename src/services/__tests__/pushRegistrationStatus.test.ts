/**
 * m154 fix 8: production has no push token from any phone. On Android the build has no Firebase config, so getting a
 * push token throws and the failure was only a console line. Now the reason is kept (a code and a time, never the
 * token or the error text), 设置 → 通知 says the phone gets no pushes and offers a retry, and pages on screen read again
 * when the app comes back to the foreground.
 */
import { beforeEach, describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  PUSH_FAILURE_WHY,
  PUSH_STATUS_KEY,
  PUSH_UNAVAILABLE_LINE,
  getPushRegistrationStatus,
  onPushRetry,
  pushRegisterFailureReason,
  pushTokenFailureReason,
  recordPushFailed,
  recordPushRegistered,
  requestPushRetry,
  resetPushRegistrationStatusForTests,
  subscribePushRegistrationStatus,
} from '../pushRegistrationStatus';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function memory() {
  const map = new Map<string, string>();
  return { map, getString: (k: string) => map.get(k), set: (k: string, v: string) => void map.set(k, v) };
}

let kv = memory();
beforeEach(() => {
  kv = memory();
  resetPushRegistrationStatusForTests(kv);
});

describe('why registration failed', () => {
  it('a build without Firebase config is the missing push service', () => {
    const error = new Error('Default FirebaseApp is not initialized in this process app.agentrix.claw. Make sure to call FirebaseApp.initializeApp(Context) first.');
    expect(pushTokenFailureReason(error)).toBe('push_service_missing');
    expect(pushTokenFailureReason(new Error('no valid "aps-environment" entitlement string found'))).toBe('push_service_missing');
    expect(pushTokenFailureReason(new Error('Must use physical device for push notifications'))).toBe('not_a_device');
    expect(pushTokenFailureReason(new Error('something else'))).toBe('token_failed');
    expect(pushTokenFailureReason(undefined)).toBe('token_failed');
  });

  it('telling the server: no answer vs the server said no', () => {
    expect(pushRegisterFailureReason(new TypeError('Network request failed'))).toBe('server_unreachable');
    expect(pushRegisterFailureReason(Object.assign(new Error('Bad Request'), { status: 400 }))).toBe('server_refused');
  });
});

describe('what is kept', () => {
  it('only the kind, a reason code and a time: no token, no error text', () => {
    recordPushFailed('push_service_missing', 1000);
    const raw = kv.map.get(PUSH_STATUS_KEY) as string;
    expect(JSON.parse(raw)).toEqual({ kind: 'failed', reason: 'push_service_missing', at: 1000 });
    expect(raw).not.toMatch(/ExponentPushToken|Firebase|@/);
    recordPushRegistered(2000);
    expect(JSON.parse(kv.map.get(PUSH_STATUS_KEY) as string)).toEqual({ kind: 'registered', at: 2000 });
  });

  it('survives a restart; a broken or unknown record counts as none', () => {
    recordPushFailed('permission_denied', 5);
    resetPushRegistrationStatusForTests(kv);
    expect(getPushRegistrationStatus()).toEqual({ kind: 'failed', reason: 'permission_denied', at: 5 });
    kv.map.set(PUSH_STATUS_KEY, '{nope');
    resetPushRegistrationStatusForTests(kv);
    expect(getPushRegistrationStatus()).toEqual({ kind: 'unknown' });
    kv.map.set(PUSH_STATUS_KEY, JSON.stringify({ kind: 'failed', reason: 'token=ExponentPushToken[abc]', at: 1 }));
    resetPushRegistrationStatusForTests(kv);
    expect(getPushRegistrationStatus()).toEqual({ kind: 'unknown' });
  });

  it('tells listeners, and 重试 reaches the app', () => {
    let seen = 0;
    subscribePushRegistrationStatus(() => (seen += 1));
    recordPushFailed('token_failed');
    expect(seen).toBe(1);
    let retried = 0;
    const stop = onPushRetry(() => (retried += 1));
    requestPushRetry();
    stop();
    requestPushRetry();
    expect(retried).toBe(1);
  });
});

describe('what the person reads', () => {
  it('the line and every reason in both languages', () => {
    expect(PUSH_UNAVAILABLE_LINE.zh).toBe('这台手机现在收不到推送，新的事要打开 Agentrix 才看得到。');
    // m154 review #5: no English word in the Chinese text but the brand.
    expect(PUSH_UNAVAILABLE_LINE.zh.replace(/Agentrix/g, '')).not.toMatch(/[A-Za-z]/);
    for (const why of Object.values(PUSH_FAILURE_WHY)) {
      expect(why.zh.replace(/Agentrix/g, '')).not.toMatch(/[A-Za-z]/);
      expect(why.zh).toMatch(/[\u4e00-\u9fff]/);
      expect(why.en).toMatch(/^[\x20-\x7e]+$/);
    }
  });

  it('设置 → 通知 shows the notice while notifications are on', () => {
    const settings = read('src/screens/me/ClawSettingsScreen.tsx');
    expect(settings).toContain("{group.items.some((item) => item.id === 'notify') && notificationsEnabled ? <PushStatusNotice /> : null}");
    const notice = read('src/components/PushStatusNotice.tsx');
    expect(notice).toContain("if (status.kind !== 'failed') return null;");
    expect(notice).toContain('onPress={requestPushRetry}');
  });
});

describe('the app', () => {
  const app = read('App.tsx');

  it('records each outcome of the registration, and never logs the error or token', () => {
    expect(app).toContain("recordPushFailed('permission_denied');");
    expect(app).toContain('recordPushFailed(pushTokenFailureReason(e));');
    expect(app).toContain('recordPushRegistered();');
    expect(app).toContain('recordPushFailed(pushRegisterFailureReason(e));');
    expect(app).not.toContain("console.warn('Push token registration failed:', e)");
    expect(app).not.toContain("console.warn('Failed to register push token with backend:', e)");
  });

  it('重试 runs the registration again', () => {
    expect(app).toContain('useEffect(() => onPushRetry(() => setPushAttempt((n) => n + 1)), []);');
    expect(app).toContain('notificationsEnabled, token, pushAttempt]);');
  });

  it('back in the foreground, pages on screen (需要你 among them) read again', () => {
    expect(app).toContain("focusManager.setEventListener((handleFocus) => {");
    expect(app).toContain("AppState.addEventListener('change', (state) => handleFocus(state === 'active'))");
  });
});
