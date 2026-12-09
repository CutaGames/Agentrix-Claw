// O-33 (m154 debt3a): what the chat does with attachments before sending, moved verbatim from AgentChatScreen.tsx:
// the size line on a chip, server-side transcription of audio, and the content sent to the model.
import { API_BASE } from '../../../config/env';
import type { UploadedChatAttachment } from '../../../services/api';
import type { Message } from './chatShared';

export function formatAttachmentSize(size?: number | null) {
  if (!size) return 'Unknown size';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Transcribe audio attachments server-side before sending to the model.
 * Returns a new attachments array where audio files have been replaced with
 * text-only pseudo-attachments containing the transcript.
 */
export async function transcribeAudioAttachments(
  attachments: UploadedChatAttachment[],
  token: string,
): Promise<{ attachments: UploadedChatAttachment[]; transcribedTexts: string[] }> {
  const transcribedTexts: string[] = [];
  const result = await Promise.all(
    attachments.map(async (att) => {
      const isAudio = att.mimetype?.startsWith('audio/')
        || att.originalName.match(/\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i);
      if (!isAudio) return att;

      const audioUri = att.publicUrl || att.localUri;
      if (!audioUri) return att;

      let transcribeErrorDetail = '';
      try {
        const formData = new FormData();
        if (audioUri.startsWith('http')) {
          const audioResp = await fetch(audioUri);
          const blob = await audioResp.blob();
          formData.append('audio', blob, att.originalName || 'voice.m4a');
        } else {
          formData.append('audio', { uri: audioUri, name: att.originalName || 'voice.m4a', type: att.mimetype || 'audio/m4a' } as any);
        }
        const ac = new AbortController();
        // Mirror the hard timeout used in useVoiceSession to survive worst-case
        // Gemini STT chain + AWS fallback, and race an independent timer because
        // AbortController does not always reject the in-flight fetch on RN.
        const TRANSCRIBE_TIMEOUT_MS = 45_000;
        const timeout = setTimeout(() => ac.abort(), TRANSCRIBE_TIMEOUT_MS);
        try {
          const resp = await Promise.race([
            fetch(`${API_BASE}/voice/transcribe`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: formData,
              signal: ac.signal,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error('transcribe-timeout')),
                TRANSCRIBE_TIMEOUT_MS + 1_000,
              ),
            ),
          ]);
          if (resp.ok) {
            const data = await resp.json();
            const transcript = data?.text || data?.transcript || '';
            if (transcript) {
              transcribedTexts.push(transcript);
              return {
                ...att,
                kind: 'text' as any,
                mimetype: 'text/plain',
                originalName: `${att.originalName} (transcribed)`,
                _transcriptText: transcript,
              };
            }
          } else {
            try { transcribeErrorDetail = await resp.text(); } catch { /* ignore */ }
          }
        } finally {
          clearTimeout(timeout);
          try { ac.abort(); } catch {}
        }
      } catch (err) {
        console.warn('[transcribeAudioAttachments] failed:', err);
        return {
          ...att,
          _transcribeErrorDetail: String((err as any)?.message || err || '').slice(0, 240),
        } as any;
      }
      return transcribeErrorDetail
        ? ({ ...att, _transcribeErrorDetail: transcribeErrorDetail.slice(0, 240) } as any)
        : att;
    }),
  );
  return { attachments: result, transcribedTexts };
}

export function buildOutgoingMessageContent(text: string, attachments: UploadedChatAttachment[]) {
  const trimmed = text.trim();
  if (attachments.length === 0) return trimmed;

  const multimodalContent: any[] = [];
  if (trimmed) {
    multimodalContent.push({ type: 'text', text: trimmed });
  }

  attachments.forEach((attachment, index) => {
    const attachmentUrl = attachment.publicUrl || attachment.localUri || '';

    if (attachment.kind === 'image') {
      multimodalContent.push({
        type: 'image',
        source: { type: 'url', url: attachmentUrl },
      });
    } else if (attachment.kind === 'video' || attachment.isVideo || attachment.mimetype?.startsWith('video/')) {
      multimodalContent.push({
        type: 'text',
        text: `[Video Attachment ${index + 1}: ${attachment.originalName}] URL: ${attachmentUrl}`,
      });
    } else if (attachment.mimetype?.startsWith('audio/') || attachment.originalName.match(/\.(mp3|wav|m4a|ogg)$/i)) {
      // If already transcribed by transcribeAudioAttachments(), use the transcript text
      if ((attachment as any)._transcriptText) {
        multimodalContent.push({
          type: 'text',
          text: `[Voice Message Transcript]: ${(attachment as any)._transcriptText}`,
        });
      } else if (attachmentUrl.startsWith('http')) {
        multimodalContent.push({
          type: 'text',
          text: `[Voice Message: ${attachment.originalName}] ${attachmentUrl}`,
        });
      } else {
        multimodalContent.push({
          type: 'text',
          text: `[Voice Message from user]`,
        });
      }
    } else {
      multimodalContent.push({
        type: 'text',
        text: `[Attachment ${index + 1}: ${attachment.originalName}] URL: ${attachmentUrl}`
      });
    }
  });

  return multimodalContent;
}

export function serializeMessageForModel(message: Message) {
  const content = buildOutgoingMessageContent(message.content, message.attachments || []);
  if (typeof content === 'string') return content;
  // If array (multimodal), we try to format as text for direct claude fallback
  // The SSE proxy can handle the array directly.
  return typeof message.content === 'string' ? message.content 
    + (message.attachments ? '\n' + message.attachments.map(a => `[Attachment: ${a.publicUrl}]`).join('\n') : '')
    : '[Multimodal Message]';
}
