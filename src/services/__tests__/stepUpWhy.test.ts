/**
 * fix7 F-8 (C-121): making a Pass on the phone asked almost every account to sign in again with 「这个账户现在不能在手机上用邮箱
 * 验证码确认。」 and no reason. Staging answers `GET /auth/step-up/methods` with email_code unavailable (email_unavailable: no
 * mail sender) for D and E, device_key available for D (a key on another phone) and no_device_key for E. The sheet now says
 * why and offers 去登记这台手机 when the server confirms with a phone key and this phone has none. Nothing gets easier to
 * pass: every way still confirms it is you.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  STEP_UP_COPY,
  STEP_UP_REGISTER_PHONE_COPY,
  STEP_UP_WEB_ONLY_WHY_COPY,
  planStepUp,
  stepUpServerTakesDeviceKey,
  stepUpWebOnlyLines,
  stepUpWebOnlyWhy,
} from '../stepUp';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', file), 'utf8').replace(/\r\n/g, '\n');
const methods = (...items: Array<Record<string, unknown>>) => ({ schemaVersion: 1, methods: items }) as never;
const mailDown = { method: 'email_code', available: false, reason: 'email_unavailable' };
const noPasskey = { method: 'passkey', available: false, reason: 'no_passkey' };

describe('why the e-mail code is out', () => {
  it('reads the server reason: mail down, no e-mail, anything else', () => {
    expect(stepUpWebOnlyWhy(methods(mailDown, noPasskey))).toBe('mail_down');
    expect(stepUpWebOnlyWhy(methods({ method: 'email_code', available: false, reason: 'no_email' }))).toBe('no_email');
    expect(stepUpWebOnlyWhy(methods({ method: 'email_code', available: false, reason: 'no_passkey' }, { method: 'passkey', available: true }))).toBe('other');
    expect(stepUpWebOnlyWhy(null)).toBe('other');
    // Still not an e-mail code plan: the rule itself is unchanged.
    expect(planStepUp(methods(mailDown, noPasskey)).kind).toBe('web_only');
    expect(planStepUp(methods({ method: 'email_code', available: true })).kind).toBe('email_code');
  });

  it('the server takes a phone key when one is registered somewhere or none is yet; not when it does not list it', () => {
    expect(stepUpServerTakesDeviceKey(methods(mailDown, { method: 'device_key', available: true }))).toBe(true);
    expect(stepUpServerTakesDeviceKey(methods(mailDown, { method: 'device_key', available: false, reason: 'no_device_key' }))).toBe(true);
    expect(stepUpServerTakesDeviceKey(methods(mailDown, noPasskey))).toBe(false);
    expect(stepUpServerTakesDeviceKey(null)).toBe(false);
  });

  it('says the reason, then the step that works', () => {
    expect(stepUpWebOnlyLines('mail_down', true)).toEqual([STEP_UP_WEB_ONLY_WHY_COPY.mail_down, STEP_UP_REGISTER_PHONE_COPY.line]);
    expect(stepUpWebOnlyLines('no_email', false)).toEqual([STEP_UP_WEB_ONLY_WHY_COPY.no_email, STEP_UP_REGISTER_PHONE_COPY.noPhoneLine]);
    expect(stepUpWebOnlyLines('mail_down', true)[0].zh).toContain('服务器现在发不了验证码邮件');
    // Nothing known and no phone to register: the sentence as before.
    expect(stepUpWebOnlyLines('other', false)).toEqual([STEP_UP_COPY.webOnly]);
    for (const line of [...stepUpWebOnlyLines('mail_down', true), ...stepUpWebOnlyLines('other', true)]) expect(line.zh).toMatch(/[\u4e00-\u9fff]/);
  });
});

describe('the sheet', () => {
  const sheet = read('src/components/StepUpSheet.tsx');

  it('passes the reason and offers registering only with the phone key build, the route, the server and no key here', () => {
    expect(sheet).toContain('why: stepUpWebOnlyWhy(methods),');
    expect(sheet).toContain('canRegisterPhone: DEVICE_KEY_STEP_UP_ON_PHONE && REGISTER_PHONE_ROUTE_BUILT && stepUpServerTakesDeviceKey(methods) && !phoneHasKey,');
    expect(sheet).toContain("{stepUpWebOnlyLines(phase.why ?? 'other', phase.canRegisterPhone === true).map((line) => (");
  });

  it('registering cancels the action (nothing confirmed) and opens 我的 → 设备; 到网页上确认 and 重新登录 stay', () => {
    const register = sheet.slice(sheet.indexOf('const registerPhone = () => {'), sheet.indexOf('const resendIn'));
    expect(register).toContain('onCancel();');
    expect(register).toContain("navRefNavigate('Main', { screen: 'My', params: { screen: 'MyDevices', initial: false, params: { tab: 'devices' } } });");
    expect(register).not.toContain('onConfirmed');
    expect(sheet).toContain('testID="step-up-on-web"');
    expect(sheet).toContain('testID="step-up-sign-in-again"');
    expect(read('src/screens/four-zone/MyDevicesScreen.tsx')).toContain('enrollThisPhone(');
  });
});
