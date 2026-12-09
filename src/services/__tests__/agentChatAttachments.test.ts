/**
 * O-33 (m154 debt3a): the attachment helpers that moved out of AgentChatScreen.tsx into
 * src/screens/agent/chat/chatAttachments.ts work as they did there.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { UploadedChatAttachment } from '../api';
import {
  buildOutgoingMessageContent,
  formatAttachmentSize,
  serializeMessageForModel,
  transcribeAudioAttachments,
} from '../../screens/agent/chat/chatAttachments';

const attachment = (over: Partial<UploadedChatAttachment>): UploadedChatAttachment => ({
  url: 'https://files.example/u',
  publicUrl: 'https://files.example/p',
  fileName: 'f',
  originalName: 'file.pdf',
  mimetype: 'application/pdf',
  size: 10,
  kind: 'file',
  isImage: false,
  isAudio: false,
  isVideo: false,
  ...over,
});

describe('the size on a chip', () => {
  it('B, KB, MB, and a word when there is no size', () => {
    expect(formatAttachmentSize(undefined)).toBe('Unknown size');
    expect(formatAttachmentSize(0)).toBe('Unknown size');
    expect(formatAttachmentSize(512)).toBe('512 B');
    expect(formatAttachmentSize(1536)).toBe('1.5 KB');
    expect(formatAttachmentSize(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

describe('what goes to the model', () => {
  it('text alone is the trimmed text', () => {
    expect(buildOutgoingMessageContent('  hi  ', [])).toBe('hi');
  });

  it('attachments make a list: the text, then each attachment by kind', () => {
    const content = buildOutgoingMessageContent('look', [
      attachment({ kind: 'image', isImage: true, publicUrl: 'https://img/1.jpg' }),
      attachment({ kind: 'video', isVideo: true, originalName: 'clip.mp4', mimetype: 'video/mp4', publicUrl: 'https://v/1' }),
      attachment({ kind: 'audio', isAudio: true, originalName: 'voice.m4a', mimetype: 'audio/m4a', publicUrl: 'https://a/1' }),
      attachment({ originalName: 'doc.pdf', publicUrl: 'https://d/1' }),
    ]);
    expect(content).toEqual([
      { type: 'text', text: 'look' },
      { type: 'image', source: { type: 'url', url: 'https://img/1.jpg' } },
      { type: 'text', text: '[Video Attachment 2: clip.mp4] URL: https://v/1' },
      { type: 'text', text: '[Voice Message: voice.m4a] https://a/1' },
      { type: 'text', text: '[Attachment 4: doc.pdf] URL: https://d/1' },
    ]);
  });

  it('a transcribed voice message goes as its words; a voice message with no address says only that it was voice', () => {
    const transcribed = { ...attachment({ mimetype: 'audio/m4a', originalName: 'v.m4a' }), _transcriptText: 'hello there' } as any;
    expect(buildOutgoingMessageContent('', [transcribed])).toEqual([{ type: 'text', text: '[Voice Message Transcript]: hello there' }]);
    const local = attachment({ mimetype: 'audio/m4a', originalName: 'v.m4a', publicUrl: '', localUri: 'file:///v.m4a' });
    expect(buildOutgoingMessageContent('', [local])).toEqual([{ type: 'text', text: '[Voice Message from user]' }]);
  });

  it('history keeps text as text and lists attachment addresses after it', () => {
    expect(serializeMessageForModel({ id: '1', role: 'user', content: 'plain', createdAt: 0 })).toBe('plain');
    expect(serializeMessageForModel({
      id: '2', role: 'user', content: 'see', createdAt: 0, attachments: [attachment({ publicUrl: 'https://d/9' })],
    })).toBe('see\n[Attachment: https://d/9]');
  });
});

describe('transcribing voice attachments before sending', () => {
  const realFetch = global.fetch;
  // The 45 s request timers never fire here; fake timers keep them from holding the test run open.
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it('leaves other attachments alone and does not call the server for them', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    const pdf = attachment({});
    const result = await transcribeAudioAttachments([pdf], 'token');
    expect(result).toEqual({ attachments: [pdf], transcribedTexts: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('turns a voice attachment into its transcript', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, json: async () => ({ text: 'hello there' }) }));
    global.fetch = fetchMock as any;
    const voice = attachment({ mimetype: 'audio/m4a', originalName: 'v.m4a', publicUrl: '', localUri: 'file:///v.m4a' });
    const result = await transcribeAudioAttachments([voice], 'token');
    expect(result.transcribedTexts).toEqual(['hello there']);
    expect(result.attachments[0]).toMatchObject({ kind: 'text', mimetype: 'text/plain', originalName: 'v.m4a (transcribed)', _transcriptText: 'hello there' });
    expect(String((fetchMock.mock.calls[0] as any[])[0])).toMatch(/\/voice\/transcribe$/);
  });

  it('keeps the voice attachment, with the reason, when the server says no', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, text: async () => 'busy' })) as any;
    const voice = attachment({ mimetype: 'audio/m4a', originalName: 'v.m4a', publicUrl: '', localUri: 'file:///v.m4a' });
    const result = await transcribeAudioAttachments([voice], 'token');
    expect(result.transcribedTexts).toEqual([]);
    expect(result.attachments[0]).toMatchObject({ mimetype: 'audio/m4a', _transcribeErrorDetail: 'busy' });
  });
});
