/**
 * StepUpSheet and stepUpSession (React Native code, read as source; the logic is in stepUp.ts and tested
 * there): confirmed only by a decoded finish, a wrong code never signs out, the web link stays on
 * agentrix.top, the token is replaced like a sign-in.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (p: string) =>
  fs
    .readFileSync(path.join(ROOT, p), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\r\n]*/g, '');
const sheet = read('src/components/StepUpSheet.tsx');
const session = read('src/services/stepUpSession.ts');

describe('StepUpSheet', () => {
  it('onConfirmed runs only after finish and the token swap (the e-mail code, and the device key in M0 phone-key builds)', () => {
    const confirm = sheet.slice(sheet.indexOf('const confirm = async'), sheet.indexOf('const confirmWithDevice'));
    const finish = confirm.indexOf('finishEmailCode(');
    const swap = confirm.indexOf('applyStepUpToken(done.accessToken)');
    const confirmed = confirm.indexOf('onConfirmed()');
    expect(finish).toBeGreaterThan(0);
    expect(swap).toBeGreaterThan(finish);
    expect(confirmed).toBeGreaterThan(swap);
    const device = sheet.slice(sheet.indexOf('const confirmWithDevice = async'), sheet.indexOf('const openWeb'));
    const signed = device.indexOf('stepUpWithDeviceKey(');
    const deviceSwap = device.indexOf('applyStepUpToken(result.accessToken)');
    expect(signed).toBeGreaterThan(0);
    expect(deviceSwap).toBeGreaterThan(signed);
    expect(device.indexOf('onConfirmed()')).toBeGreaterThan(deviceSwap);
    expect(sheet.match(/onConfirmed\(\)/g)).toHaveLength(2);
  });

  it('only 重新登录 signs out; a failed confirm goes back to the code', () => {
    expect(sheet.match(/clearAuth\(\)/g)).toHaveLength(1);
    const signInAgain = sheet.slice(sheet.indexOf('const signInAgain'), sheet.indexOf('const resendIn'));
    expect(signInAgain).toContain('clearAuth()');
    const confirm = sheet.slice(sheet.indexOf('const confirm = async'), sheet.indexOf('const openWeb'));
    expect(confirm).not.toContain('clearAuth');
    expect(confirm).toMatch(/setPhase\(\{ \.\.\.phase, kind: 'code' \}\)/);
  });

  it('到网页上确认 opens only an https agentrix.top page, else the web home', () => {
    const openWeb = sheet.slice(sheet.indexOf('const openWeb'), sheet.indexOf('const signInAgain'));
    expect(openWeb).toContain('https:\\/\\/(?:[a-z0-9-]+\\.)*agentrix\\.top(?:\\/|$)');
    expect(openWeb).toContain(': APP_URL');
    expect(sheet.match(/Linking\.openURL\(/g)).toHaveLength(1);
  });

  it('the code field takes six digits only', () => {
    expect(sheet).toMatch(/replace\(\/\[\^0-9\]\/g, ''\)\.slice\(0, 6\)/);
    expect(sheet).toMatch(/disabled=\{code\.length !== 6/);
  });

  it('a plain (secondary) button never carries the accent-button text colour (DEP-12 device pass: 到网页上确认 was white on the white sheet)', () => {
    const at = sheet.indexOf('testID="step-up-on-web"');
    expect(at).toBeGreaterThan(0);
    const block = sheet.slice(sheet.lastIndexOf('<TouchableOpacity', at), sheet.indexOf('</TouchableOpacity>', at));
    expect(block).toContain('style={phase.canRegisterPhone ? styles.secondary : styles.primary}');
    expect(block).toContain('style={phase.canRegisterPhone ? styles.secondaryText : styles.primaryText}');
    const plain = [...sheet.matchAll(/<TouchableOpacity style=\{styles\.secondary\}[\s\S]*?<\/TouchableOpacity>/g)].map((m) => m[0]);
    expect(plain.length).toBeGreaterThan(0);
    for (const button of plain) expect(button).not.toContain('styles.primaryText');
  });
});

describe('stepUpSession', () => {
  it('replaces the token where a sign-in puts it, keeping the user', () => {
    const apply = session.slice(session.indexOf('export async function applyStepUpToken'));
    expect(apply).toMatch(/if \(!user \|\| !accessToken\) throw/);
    expect(apply).toMatch(/setApiConfig\(\{ token: accessToken \}\)/);
    expect(apply).toMatch(/await saveTokenToStorage\(accessToken\)/);
    expect(apply).toMatch(/setAuth\(user, accessToken\)/);
  });
});
