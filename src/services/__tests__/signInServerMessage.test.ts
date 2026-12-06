/**
 * Production QA (12-06, Android 1.5.1 on a Chinese phone): a wrong password said 「登录失败 / Unauthorized」. A server
 * message reaches the sign-in alert only when it is more than a bare HTTP reason phrase and, on a Chinese screen, when it
 * is Chinese; otherwise the screen's own sentence (「账号或密码错误。」) is shown. The page's brand is the app's name.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { signInServerMessage } from '../loginOptions';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const screen = fs.readFileSync(path.join(ROOT, 'src/screens/auth/LoginScreen.tsx'), 'utf8');

describe('signInServerMessage', () => {
  it('drops bare HTTP reason phrases in both languages', () => {
    for (const m of ['Unauthorized', 'unauthorized', 'Forbidden', 'Bad Request', 'Internal Server Error', 'Too Many Requests', 'Service Unavailable', 'Invalid credentials.', '401', 'HTTP 500']) {
      expect(signInServerMessage(new Error(m), 'zh')).toBeNull();
      expect(signInServerMessage(new Error(m), 'en')).toBeNull();
    }
  });

  it('keeps a real server sentence: Chinese on a Chinese screen, any on an English one', () => {
    expect(signInServerMessage(new Error('该邮箱已被注册'), 'zh')).toBe('该邮箱已被注册');
    expect(signInServerMessage(new Error('This email is already registered'), 'en')).toBe('This email is already registered');
    expect(signInServerMessage(new Error('This email is already registered'), 'zh')).toBeNull();
  });

  it('nothing usable gives null', () => {
    expect(signInServerMessage(null, 'zh')).toBeNull();
    expect(signInServerMessage({ message: 42 }, 'en')).toBeNull();
    expect(signInServerMessage(new Error('  '), 'en')).toBeNull();
    expect(signInServerMessage(new Error('x'.repeat(201)), 'en')).toBeNull();
  });

  it('the sign-in alert uses it before the fallback, never the raw message', () => {
    expect(screen).toContain('(localized && t(localized)) || signInServerMessage(error, language) || t(fallback)');
    expect(screen).not.toMatch(/\?\.message \|\| t\(fallback\)/);
  });

  it('the page brand is 「Agentrix」, the app name (not 「Agentrix Claw」)', () => {
    expect(screen).toContain('<Text style={styles.brand}>Agentrix</Text>');
    expect(screen).not.toContain('Agentrix Claw');
  });
});
