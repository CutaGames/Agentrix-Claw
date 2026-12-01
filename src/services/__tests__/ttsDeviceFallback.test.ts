/**
 * M-23 (mobile-audit), phone side: production `/voice/tts` answers 500, so the onboarding speaker (the first words,
 * the 朗读 button on a reply bubble) went silent. A failed or timed-out synthesis now hands the line to the phone's own
 * speech in the same queue; only when that is unavailable too does it fall back to text.
 */
import { jest, describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  TtsSpeaker,
  ttsCacheKey,
  type TtsSpeakerDeps,
  type TtsSpeakerOptions,
} from '../onboarding/ttsSpeaker';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function makeSpeaker(options: TtsSpeakerOptions = { minIntervalMs: 0, maxConcurrent: 5 }) {
  let drainCb: () => void = () => {};
  const synthesize = jest.fn(
    async (text: string, voice: string | undefined, lang: string) =>
      `file://tts/${ttsCacheKey(text, voice, lang)}.mp3`,
  );
  const enqueue = jest.fn();
  const speakOnDevice = jest.fn((_text: string, _deviceLanguage: string) => {});
  const deps: TtsSpeakerDeps = {
    synthesize: synthesize as TtsSpeakerDeps['synthesize'],
    enqueue: enqueue as TtsSpeakerDeps['enqueue'],
    speakOnDevice,
    stopPlayback: () => {},
    registerDrain: (cb) => {
      drainCb = cb;
    },
    now: () => 0,
  };
  return { speaker: new TtsSpeaker(deps, options), synthesize, enqueue, speakOnDevice, drain: () => drainCb() };
}

const serverFails = async (): Promise<string> => {
  throw new Error('tts-http-500');
};

describe('server synthesis fails → the phone reads the line', () => {
  it('speaks the same line on the phone and does not fall back to text', async () => {
    const h = makeSpeaker();
    h.synthesize.mockImplementationOnce(serverFails);
    const degraded: string[] = [];

    await expect(h.speaker.speak('你好，我醒了', { onDegrade: (t) => degraded.push(t) })).resolves.toBe('device');
    expect(h.speakOnDevice).toHaveBeenCalledWith('你好，我醒了', 'zh-CN');
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(degraded).toEqual([]);
  });

  it('uses the English voice for English lines', async () => {
    const h = makeSpeaker();
    h.synthesize.mockImplementationOnce(serverFails);
    await expect(h.speaker.speak('Hello there', { lang: 'en' })).resolves.toBe('device');
    expect(h.speakOnDevice).toHaveBeenCalledWith('Hello there', 'en-US');
  });

  it('also takes over when the server is too slow', async () => {
    const h = makeSpeaker({ minIntervalMs: 0, maxConcurrent: 5, synthTimeoutMs: 5 });
    h.synthesize.mockImplementationOnce(() => new Promise<string>(() => {}));
    await expect(h.speaker.speak('慢的一句')).resolves.toBe('device');
    expect(h.speakOnDevice).toHaveBeenCalledTimes(1);
  });

  it('waits for the phone to finish before it is idle, and does not cache the failure', async () => {
    const h = makeSpeaker();
    h.synthesize.mockImplementationOnce(serverFails);
    await h.speaker.speak('第一句');

    let idle = false;
    void h.speaker.whenIdle().then(() => {
      idle = true;
    });
    await flush();
    expect(idle).toBe(false);
    h.drain();
    await flush();
    expect(idle).toBe(true);

    expect(h.speaker.hasCached('第一句', undefined)).toBe(false);
    await expect(h.speaker.speak('第一句')).resolves.toBe('played');
    expect(h.synthesize).toHaveBeenCalledTimes(2);
  });

  it('falls back to text when the phone cannot speak either', async () => {
    const h = makeSpeaker();
    h.synthesize.mockImplementationOnce(serverFails);
    h.speakOnDevice.mockImplementationOnce(() => {
      throw new Error('no-speech-engine');
    });
    const degraded: string[] = [];

    await expect(h.speaker.speak('念不出来', { onDegrade: (t) => degraded.push(t) })).resolves.toBe('degraded');
    expect(degraded).toEqual(['念不出来']);
    expect(h.speaker.isIdle()).toBe(true);
  });
});

describe('what stays the same', () => {
  it('a working server still plays its own audio; throttled lines stay text', async () => {
    const h = makeSpeaker({ minIntervalMs: 1_000, maxConcurrent: 1 });
    await expect(h.speaker.speak('甲')).resolves.toBe('played');
    await expect(h.speaker.speak('乙')).resolves.toBe('throttled');
    expect(h.speakOnDevice).not.toHaveBeenCalled();
  });
});

describe('wiring', () => {
  it('the shared speaker sends the phone fallback to the same queue the server audio uses', () => {
    const speaker = read('src/services/onboarding/ttsSpeaker.ts');
    expect(speaker).toContain('    speakOnDevice: (text, deviceLang) => player.enqueueLocal(text, deviceLang),\n');

    const player = read('src/services/AudioQueuePlayer.ts');
    expect(player).toContain("this.queue.push({ fallbackText: text, language, rate, mode: 'local' });");
    expect(player).toMatch(/if \(nextItem\.mode === 'local' \|\| !nextItem\.uri\) \{\n\s+this\.playViaDeviceSpeech\(nextItem\);/);
    expect(player).toContain('Speech.speak(item.fallbackText, {');
  });

  it('the reply bubble keeps its highlight until the phone has finished reading', () => {
    const bubble = read('src/components/companion/ConversationBubble.tsx');
    expect(bubble).toMatch(
      /if \(outcome === 'played' \|\| outcome === 'cached' \|\| outcome === 'device'\) \{\n\s+void getOnboardingTtsSpeaker\(\)\n\s+\.whenIdle\(\)/,
    );
  });
});
