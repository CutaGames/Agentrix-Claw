/**
 * fix7 F-8 (C-121): making a Pass on the phone asked almost every account to sign in again with 「这个账户现在不能在手机上用邮箱
 * 验证码确认。」 and no reason. Staging answers `GET /auth/step-up/methods` with email_code unavailable (email_unavailable: no
 * mail sender) for D and E, device_key available for D (a key on another phone) and no_device_key for E. The sheet now says
 * why and offers 去登记这台手机 when the server confirms with a phone key and this phone has none. Nothing gets easier to
 * pass: every way still confirms it is you.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  STEP_UP_COPY,
  STEP_UP_REGISTER_PHONE_COPY,
  STEP_UP_WEB_ONLY_WHY_COPY,
  canOfferRegisterPhone,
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

  describe('fix8 N-9 (review M2): canOfferRegisterPhone truth table', () => {
    const noKeyYet = methods(mailDown, { method: 'device_key', available: false, reason: 'no_device_key' });
    const all = { onPhone: true, canHoldKey: true, routeBuilt: true, methods: noKeyYet, phoneHasKey: false };

    it('offers it only when all five hold', () => {
      expect(canOfferRegisterPhone(all)).toBe(true);
      // A key on another phone (available) also counts: this phone can still be registered.
      expect(canOfferRegisterPhone({ ...all, methods: methods(mailDown, { method: 'device_key', available: true }) })).toBe(true);
    });

    it('any single condition false turns it off', () => {
      expect(canOfferRegisterPhone({ ...all, onPhone: false })).toBe(false);
      expect(canOfferRegisterPhone({ ...all, canHoldKey: false })).toBe(false);
      expect(canOfferRegisterPhone({ ...all, routeBuilt: false })).toBe(false);
      expect(canOfferRegisterPhone({ ...all, methods: methods(mailDown, noPasskey) })).toBe(false);
      expect(canOfferRegisterPhone({ ...all, phoneHasKey: true })).toBe(false);
    });

    it('no methods answer, or device_key out for any reason other than no_device_key, turns it off', () => {
      expect(canOfferRegisterPhone({ ...all, methods: null })).toBe(false);
      for (const reason of ['disabled', 'not_allowed', 'unavailable', 'no_passkey', 'email_unavailable']) {
        expect(canOfferRegisterPhone({ ...all, methods: methods(mailDown, { method: 'device_key', available: false, reason }) })).toBe(false);
      }
      expect(canOfferRegisterPhone({ ...all, methods: methods(mailDown, { method: 'device_key', available: false }) })).toBe(false);
    });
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
    // The rule itself is tested above (canOfferRegisterPhone); here only that the sheet feeds it the five real inputs.
    expect(sheet).toMatch(
      /canRegisterPhone: canOfferRegisterPhone\(\{\s*onPhone: DEVICE_KEY_STEP_UP_ON_PHONE,\s*canHoldKey: thisPhoneCanHoldDeviceKey\(\),\s*routeBuilt: registerPhoneRouteBuilt\(\),\s*methods,\s*phoneHasKey,\s*\}\),/,
    );
    expect(sheet).toContain('const phoneHasKey = DEVICE_KEY_STEP_UP_ON_PHONE ? await thisPhoneHasDeviceKey() : true;');
    expect(sheet).toContain("{stepUpWebOnlyLines(phase.why ?? 'other', phase.canRegisterPhone === true).map((line) => (");
  });

  it('fix8 N-9: reads the four-zone flag when the sheet opens, not when the file loads', () => {
    // MainTabNavigator sets the flag snapshot in its body, after all its imports (StepUpSheet among them) have loaded,
    // so a module-level `= isMobileV6FeatureEnabled(...)` was always the all-off default and 去登记这台手机 never showed.
    expect(sheet).not.toMatch(/^(export )?const [A-Za-z_]+ = isMobileV6FeatureEnabled\(/m);
    expect(sheet).toContain("const registerPhoneRouteBuilt = (): boolean => isMobileV6FeatureEnabled('mobile.four_zone_ia');");
    const nav = read('src/navigation/MainTabNavigator.tsx');
    expect(nav).toMatch(/^configureMobileV6FeatureFlagsFromEnvironment\(\);$/m);
    // A binary without the key module cannot register, so it is not offered there.
    const session = read('src/services/deviceKeyStepUpSession.ts');
    expect(session).toContain('export function thisPhoneCanHoldDeviceKey(): boolean {\n  return phoneDeviceKeyNative() !== null;\n}');
  });

  it('fix8 N-9: the four-zone flag is the default until the environment is read, then follows it', () => {
    jest.isolateModules(() => {
      const previous = process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
      // O-05: the default is on now, so the environment turns it off to show that the read happens.
      process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = '0';
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const flags = require('../mobileV6FeatureFlags') as typeof import('../mobileV6FeatureFlags');
      try {
        expect(flags.isMobileV6FeatureEnabled('mobile.four_zone_ia')).toBe(true);
        flags.configureMobileV6FeatureFlagsFromEnvironment();
        expect(flags.isMobileV6FeatureEnabled('mobile.four_zone_ia')).toBe(false);
      } finally {
        flags.resetMobileV6FeatureFlags();
        if (previous === undefined) delete process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
        else process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA = previous;
      }
    });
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
