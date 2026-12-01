/**
 * M-11 (three-end board): opening the chat page once closed the app on Android. With voice off the page stops the voice
 * queue, and stopping called `Speech.stop()` although nothing had been read aloud; that first call makes expo-speech start
 * the system speech engine, and expo-speech 14.0.8 can crash while starting it. Stopping now leaves the phone's speech
 * alone until something has been read aloud with it.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

type PlayerModule = typeof import('../AudioQueuePlayer');
type SpeechModule = typeof import('expo-speech');
type AvModule = typeof import('expo-av');

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A new app run: the player module and the speech and audio modules it uses, loaded fresh. */
function freshRun() {
  let player: PlayerModule | undefined;
  let speech: SpeechModule | undefined;
  let av: AvModule | undefined;
  jest.isolateModules(() => {
    player = require('../AudioQueuePlayer') as PlayerModule;
    speech = require('expo-speech') as SpeechModule;
    av = require('expo-av') as AvModule;
  });
  const speechModule = speech as SpeechModule;
  return {
    AudioQueuePlayer: (player as PlayerModule).AudioQueuePlayer,
    Audio: (av as AvModule).Audio,
    speak: jest.spyOn(speechModule, 'speak'),
    stop: jest.spyOn(speechModule, 'stop'),
  };
}

describe('nothing read aloud yet: stopping leaves the phone speech alone', () => {
  it('a player that was only created, then stopped and closed (the chat page with voice off)', async () => {
    const run = freshRun();
    const player = new run.AudioQueuePlayer();
    await player.stopAll();
    player.destroy();
    expect(run.stop).not.toHaveBeenCalled();
  });

  it('playing the server recording of a reply does not count as reading aloud', async () => {
    const run = freshRun();
    const player = new run.AudioQueuePlayer();
    player.enqueueGeneratedAudio('file://tts/reply.mp3', '你好');
    await flush();
    await player.stopAll();
    expect(run.speak).not.toHaveBeenCalled();
    expect(run.stop).not.toHaveBeenCalled();
  });
});

describe('once something was read aloud, stopping still stops it', () => {
  it('the same player', async () => {
    const run = freshRun();
    const player = new run.AudioQueuePlayer();
    player.enqueueLocal('你好');
    expect(run.speak).toHaveBeenCalledTimes(1);
    await player.stopAll();
    expect(run.stop).toHaveBeenCalledTimes(1);
  });

  it('another player in the same app run, as before (the reply 朗读 and the voice session use different players)', async () => {
    const run = freshRun();
    new run.AudioQueuePlayer().enqueueLocal('你好');
    const voice = new run.AudioQueuePlayer();
    await voice.stopAll();
    expect(run.stop).toHaveBeenCalledTimes(1);
  });

  it('a server recording that fails to load is read aloud instead, and that counts', async () => {
    const run = freshRun();
    jest.spyOn(run.Audio.Sound, 'createAsync').mockRejectedValueOnce(new Error('404'));
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const player = new run.AudioQueuePlayer();
    player.enqueue('file://tts/missing.mp3', '你好');
    await flush();
    expect(run.speak).toHaveBeenCalledTimes(1);
    await player.stopAll();
    expect(run.stop).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });
});

describe('what stays the same', () => {
  it('the chat page still stops the voice queue when voice is off', () => {
    const session = read('src/hooks/useVoiceSession.ts');
    const effect = session.slice(session.indexOf('  // voiceMode off → reset\n'));
    expect(effect.slice(0, effect.indexOf('  }, ['))).toContain('      audioPlayerRef.current?.stopAll();\n');
  });
});
