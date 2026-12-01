/**
 * M-27 (mobile-audit): the first touch on the global "hold to talk" button, even a tap that only opens the chat, brought
 * up the system microphone prompt with no word about why. Now a tap never asks; a hold before the microphone is allowed
 * says why it is needed, and the system prompt comes only from "Allow microphone" there.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  PTT_MIN_HOLD_MS,
  createPttController,
  micPermissionFrom,
  type PttControllerDeps,
  type PttMicPermission,
  type PttPhase,
} from '../pushToTalk';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

function harness(permission: () => Promise<PttMicPermission>, withExplain = true) {
  let clock = 1_000;
  const phases: PttPhase[] = [];
  const recorder = {
    permission: jest.fn(permission),
    requestPermission: jest.fn(async (): Promise<PttMicPermission> => 'granted'),
    start: jest.fn(async () => 'recording' as const),
    stop: jest.fn(async () => 'file:///rec.m4a'),
    cancel: jest.fn(async () => undefined),
  };
  const explainMic = jest.fn((_permission: Exclude<PttMicPermission, 'granted'>) => undefined);
  const deps: PttControllerDeps = {
    recorder,
    transcribe: jest.fn(async () => ({ ok: true as const, text: '明天提醒我' })),
    deliver: jest.fn(),
    openChat: jest.fn(),
    notify: jest.fn(),
    ...(withExplain ? { explainMic } : {}),
    onPhase: (p) => phases.push(p),
    now: () => clock,
  };
  return { controller: createPttController(deps), deps, recorder, explainMic, phases, advance: (ms: number) => { clock += ms; } };
}

describe('reading the system answer', () => {
  it('allowed, can still ask, or refused for good', () => {
    expect(micPermissionFrom({ granted: true, canAskAgain: true })).toBe('granted');
    expect(micPermissionFrom({ granted: false, canAskAgain: true })).toBe('can_ask');
    expect(micPermissionFrom({ granted: false })).toBe('can_ask');
    expect(micPermissionFrom({ granted: false, canAskAgain: false })).toBe('blocked');
  });
});

describe('before the microphone is allowed', () => {
  it('a tap only opens the chat: no prompt, no recording, no explanation', async () => {
    const h = harness(async () => 'can_ask');
    await h.controller.pressIn();
    h.advance(PTT_MIN_HOLD_MS - 1);
    await h.controller.pressOut();
    expect(h.deps.openChat).toHaveBeenCalledTimes(1);
    expect(h.recorder.start).not.toHaveBeenCalled();
    expect(h.recorder.requestPermission).not.toHaveBeenCalled();
    expect(h.explainMic).not.toHaveBeenCalled();
    expect(h.phases).toEqual(['starting', 'unpermitted', 'idle']);
  });

  it('a hold says why first and records nothing', async () => {
    const h = harness(async () => 'can_ask');
    await h.controller.pressIn();
    h.advance(1_500);
    await h.controller.pressOut();
    expect(h.explainMic).toHaveBeenCalledWith('can_ask');
    expect(h.recorder.start).not.toHaveBeenCalled();
    expect(h.recorder.requestPermission).not.toHaveBeenCalled();
    expect(h.deps.openChat).not.toHaveBeenCalled();
    expect(h.deps.notify).not.toHaveBeenCalled();
    expect(h.controller.phase()).toBe('idle');
  });

  it('refused for good: a hold says how to turn it on in Settings', async () => {
    const h = harness(async () => 'blocked');
    await h.controller.pressIn();
    h.advance(1_500);
    await h.controller.pressOut();
    expect(h.explainMic).toHaveBeenCalledWith('blocked');
  });

  it('a release while the permission is still being read counts like any other release', async () => {
    let answer: (v: PttMicPermission) => void = () => undefined;
    const h = harness(() => new Promise((resolve) => { answer = resolve; }));
    const pressing = h.controller.pressIn();
    h.advance(100);
    await h.controller.pressOut();
    answer('can_ask');
    await pressing;
    expect(h.deps.openChat).toHaveBeenCalledTimes(1);
    expect(h.explainMic).not.toHaveBeenCalled();
  });

  it('an unreadable permission is treated as "not asked yet"', async () => {
    const h = harness(async () => {
      throw new Error('native module missing');
    });
    await h.controller.pressIn();
    h.advance(1_500);
    await h.controller.pressOut();
    expect(h.explainMic).toHaveBeenCalledWith('can_ask');
  });
});

describe('once allowed, and for buttons that do not explain', () => {
  it('allowed: holding records and sends as before', async () => {
    const h = harness(async () => 'granted');
    await h.controller.pressIn();
    h.advance(1_200);
    await h.controller.pressOut();
    expect(h.recorder.start).toHaveBeenCalledTimes(1);
    expect(h.deps.deliver).toHaveBeenCalledWith('明天提醒我');
    expect(h.phases).toEqual(['starting', 'recording', 'transcribing', 'idle']);
  });

  it('a controller without explainMic (the twin answer button) never reads the permission first', async () => {
    const h = harness(async () => 'can_ask', false);
    await h.controller.pressIn();
    h.advance(1_200);
    await h.controller.pressOut();
    expect(h.recorder.permission).not.toHaveBeenCalled();
    expect(h.recorder.start).toHaveBeenCalledTimes(1);
    expect(h.deps.deliver).toHaveBeenCalledWith('明天提醒我');
  });
});

describe('wiring', () => {
  it('the recorder reads without asking, and asks only when told to', () => {
    const recorder = read('src/services/pushToTalkRecorder.ts');
    expect(recorder).toContain('return micPermissionFrom(await Audio.getPermissionsAsync());');
    expect(recorder).toContain('return micPermissionFrom(await Audio.requestPermissionsAsync());');
  });

  it('the global button explains, and only "Allow microphone" brings up the system prompt', () => {
    const button = read('src/components/GlobalPushToTalk.tsx');
    expect(button).toMatch(/explainMic: \(permission\) => \{\s*setNotice\(null\);\s*setExplain\(permission\);/);
    expect(button.match(/requestPermission/g)).toHaveLength(1);
    expect(button).toMatch(/onPress=\{\(\) => void allowMic\(\)\}[^>]*testID="global-ptt-allow-mic"/);
    expect(button).toMatch(/onPress=\{openSettings\}[^>]*testID="global-ptt-open-settings"/);
    expect(button).toContain('void Linking.openSettings()');
    expect(button).toContain("zh: '按住说话要用麦克风：只在你按住时录音，松开后把录音上传转成文字，发给你的 Agent。'");
  });

  it('the twin answer button is unchanged: it passes no explainMic', () => {
    const answer = read('src/components/VoiceAnswerButton.tsx');
    expect(answer).toContain('createPttController({');
    expect(answer).not.toContain('explainMic');
  });
});
