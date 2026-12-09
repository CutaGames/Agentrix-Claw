/**
 * Unit tests for chatMessage.utils.ts (A5 minimal extraction).
 *
 * These guard the pure-string helpers that drive message bubble rendering.
 * Failures here would visibly break AgentChatScreen — e.g. images not
 * recognized, markdown showing raw asterisks, URLs not stripped from
 * displayed text.
 */
import {
  dedupeUrls,
  extractUrlsFromMessage,
  getCopyableMessageText,
  stripInlineMarkdown,
  buildDisplayMessageText,
  readablePlanText,
  chatModelUnavailable,
  CHAT_STILL_WAITING_AFTER_MS,
  CHAT_STILL_WAITING_TEXT,
} from '../../screens/agent/chatMessage.utils';
import * as fs from 'fs';
import * as path from 'path';

describe('dedupeUrls', () => {
  it('removes exact duplicates', () => {
    expect(dedupeUrls(['a', 'b', 'a'])).toEqual(['a', 'b']);
  });
  it('preserves order of first occurrence', () => {
    expect(dedupeUrls(['c', 'a', 'b', 'a'])).toEqual(['c', 'a', 'b']);
  });
  it('handles empty', () => {
    expect(dedupeUrls([])).toEqual([]);
  });
});

describe('extractUrlsFromMessage', () => {
  it('picks up markdown image URLs', () => {
    const result = extractUrlsFromMessage('here is ![alt](https://cdn.example.com/a.png) cheer');
    expect(result.imageUrls).toContain('https://cdn.example.com/a.png');
  });
  it('classifies plain URLs by extension', () => {
    const text =
      'see https://x.com/a.jpg https://x.com/b.mp3 https://x.com/c.mp4 https://x.com/d.pdf';
    const r = extractUrlsFromMessage(text);
    expect(r.imageUrls).toEqual(['https://x.com/a.jpg']);
    expect(r.audioUrls).toEqual(['https://x.com/b.mp3']);
    expect(r.videoUrls).toEqual(['https://x.com/c.mp4']);
    expect(r.fileUrls).toEqual(['https://x.com/d.pdf']);
  });
  it('tolerates trailing punctuation', () => {
    const r = extractUrlsFromMessage('see https://x.com/a.png.');
    expect(r.imageUrls).toEqual(['https://x.com/a.png']);
  });
  it('recognises query-string variants', () => {
    const r = extractUrlsFromMessage('ping https://x.com/a.png?v=2');
    expect(r.imageUrls).toEqual(['https://x.com/a.png?v=2']);
  });
  it('treats /api/uploads/* without extension as file', () => {
    const r = extractUrlsFromMessage('doc: https://api.agentrix.top/api/uploads/abc123');
    expect(r.fileUrls).toContain('https://api.agentrix.top/api/uploads/abc123');
  });
  it('returns empty arrays on no URLs', () => {
    const r = extractUrlsFromMessage('plain text no links');
    expect(r.imageUrls).toEqual([]);
    expect(r.audioUrls).toEqual([]);
    expect(r.videoUrls).toEqual([]);
    expect(r.fileUrls).toEqual([]);
  });
});

describe('getCopyableMessageText', () => {
  it('joins content + attachment lines', () => {
    const out = getCopyableMessageText({
      content: 'Hello',
      attachments: [
        { originalName: 'photo.png', publicUrl: 'https://x/p.png' },
        { originalName: 'doc.pdf', localUri: 'file:///d.pdf' },
      ],
    });
    expect(out).toBe(
      'Hello\nphoto.png: https://x/p.png\ndoc.pdf: file:///d.pdf',
    );
  });
  it('skips blank content / empty attachments', () => {
    expect(getCopyableMessageText({ content: '   ' })).toBe('');
    expect(getCopyableMessageText({ content: 'only', attachments: [] })).toBe('only');
  });
  it('handles missing attachments field', () => {
    expect(getCopyableMessageText({ content: 'just text' })).toBe('just text');
  });
});

describe('stripInlineMarkdown', () => {
  it('strips bold', () => {
    expect(stripInlineMarkdown('hello **world**')).toBe('hello world');
  });
  it('strips italic', () => {
    expect(stripInlineMarkdown('*emphasis*')).toBe('emphasis');
  });
  it('strips inline code', () => {
    expect(stripInlineMarkdown('call `foo()` now')).toBe('call foo() now');
  });
  it('leaves plain text alone', () => {
    expect(stripInlineMarkdown('nothing to strip')).toBe('nothing to strip');
  });
});

describe('buildDisplayMessageText', () => {
  it('returns empty on empty input', () => {
    expect(buildDisplayMessageText('')).toBe('');
  });
  it('strips attached image markdown', () => {
    const result = buildDisplayMessageText(
      'look ![alt](https://cdn.example.com/a.png) cool',
    );
    expect(result).toContain('look');
    expect(result).toContain('cool');
    expect(result).not.toContain('https://cdn.example.com/a.png');
  });
  it('strips [User Attachments] block', () => {
    const result = buildDisplayMessageText(
      'Here is your reply\n[User Attachments]\nfoo.png: https://x/y',
    );
    expect(result).toBe('Here is your reply');
  });
  it('collapses excess blank lines', () => {
    const result = buildDisplayMessageText('a\n\n\n\nb');
    expect(result).toBe('a\n\nb');
  });
  it('keeps URL-free plain text intact', () => {
    expect(buildDisplayMessageText('simple')).toBe('simple');
  });
});

// QA-24 (12-01, qa-android q2-a32-chat-error): about 80 s of 「...」 before 「AI 暂时用不了」 with the pool out of accounts.
describe('waiting for an answer the model pool cannot give', () => {
  it('a stream error that says no model can answer is not asked again; a network drop or anything else is', () => {
    for (const said of [
      '503 No available accounts: no available accounts',
      'HTTP 503',
      'Service Unavailable',
      'Payment required (402): You have reached the limit for overages',
      'rate limit reached',
      '429 Too Many Requests',
      'The model is currently unavailable',
      'upstream overloaded',
    ]) {
      expect([said, chatModelUnavailable(said)]).toEqual([said, true]);
    }
    for (const said of ['Stream error', 'HTTP 500', 'Network request failed', 'Failed to start stream', '', null, undefined, 'HTTP 401']) {
      expect([said, chatModelUnavailable(said)]).toEqual([said, false]);
    }
  });

  it('the chat skips the second try only then, and 「...」 becomes a sentence after 15 seconds with no word', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../screens/agent/AgentChatScreen.tsx'), 'utf8');
    // O-33: the message bubble lives in chat/MessageBubble.tsx.
    const bubble = fs.readFileSync(path.join(__dirname, '../../screens/agent/chat/MessageBubble.tsx'), 'utf8');
    expect(source).toMatch(/proxyFailureMessage = chatFailureText\(err, language\);\s*modelUnavailable = chatModelUnavailable\(err\);/);
    expect(source).toMatch(/if \(!streamSucceeded && !modelUnavailable\) \{\s*if \(instanceId\) \{\s*try \{\s*const proxyResult = await sendAgentMessage\(/);
    expect(bubble).toContain("const bubbleText = buildDisplayMessageText(shownContent) || (item.streaming ? (waitingLong ? t(CHAT_STILL_WAITING_TEXT) : '...') : '');");
    expect(bubble).toContain('const waitingForFirstWord = !isUser && !!item.streaming && !item.content;');
    expect(CHAT_STILL_WAITING_AFTER_MS).toBe(15_000);
    expect(CHAT_STILL_WAITING_TEXT.zh).toBe('还在等回答，可能要多等一会儿。');
  });
});

// QA-3 ② (12-01, qa-android a13-ptt-jump): a desktop Plan-mode answer showed on the phone as raw JSON.
describe('readablePlanText', () => {
  const plan = {
    goal: '将下载文件夹中的文件按类型整理',
    reasoning: '先看有哪些文件，再按扩展名分到子文件夹。',
    steps: [
      { id: 'step_1', description: '列出下载文件夹里的文件', toolName: 'desktop_list_directory', toolParams: { path: '~/Downloads' } },
      { id: 'step_2', description: '按扩展名建子文件夹并移动文件', toolName: 'desktop_run_command', toolParams: { command: 'mkdir -p ~/Downloads/{images,docs}' } },
    ],
  };
  const listZh = ['计划：将下载文件夹中的文件按类型整理', '先看有哪些文件，再按扩展名分到子文件夹。', '1. 列出下载文件夹里的文件', '2. 按扩展名建子文件夹并移动文件'].join('\n');

  it('reads a bare plan (no code fence) as a list, with no JSON and no tool names', () => {
    const out = readablePlanText(JSON.stringify(plan), 'zh');
    expect(out).toBe(listZh);
    expect(out).not.toMatch(/[{}]|"goal"|desktop_run_command|step_1/);
  });

  it('keeps what the model said around the plan, fenced or not, and writes English when the App is in English', () => {
    const fenced = `好的，计划如下：\n\`\`\`json\n${JSON.stringify(plan, null, 2)}\n\`\`\`\n批准以后我再动手。`;
    expect(readablePlanText(fenced, 'zh')).toBe(`好的，计划如下：\n\n${listZh}\n\n批准以后我再动手。`);
    expect(readablePlanText(`Here it is: ${JSON.stringify(plan)}`, 'en')).toBe(
      ['Here it is:', '', 'Plan: 将下载文件夹中的文件按类型整理', '先看有哪些文件，再按扩展名分到子文件夹。', '1. 列出下载文件夹里的文件', '2. 按扩展名建子文件夹并移动文件'].join('\n'),
    );
  });

  it('leaves the answer alone when it is not clearly a plan', () => {
    const cases = [
      '今天星期二。',
      JSON.stringify({ goal: 'x', steps: [] }),
      JSON.stringify({ goal: 'x', steps: [{ id: 'a' }] }),
      JSON.stringify({ goal: 'x', steps: ['just a string'] }),
      JSON.stringify({ goal: '', steps: [{ description: 'd' }] }),
      JSON.stringify({ name: 'not a plan', items: [1, 2] }),
      `{"goal": "half written", "steps": [{"description": "a"`,
    ];
    for (const text of cases) expect(readablePlanText(text, 'zh')).toBe(text);
  });

  it('the chat bubble and 「播放」 both go through it, for finished assistant answers only', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../screens/agent/AgentChatScreen.tsx'), 'utf8');
    // O-33: the bubble is chat/MessageBubble.tsx; 「播放」 (handleSpeakMessage) stays in the screen.
    const bubble = fs.readFileSync(path.join(__dirname, '../../screens/agent/chat/MessageBubble.tsx'), 'utf8');
    expect(bubble).toMatch(/const shownContent = isUser \|\| item\.streaming \? item\.content : readablePlanText\(item\.content \|\| '', language\);/);
    expect(bubble).toMatch(/const bubbleText = buildDisplayMessageText\(shownContent\)/);
    expect(source).toMatch(/const text = buildDisplayMessageText\(readablePlanText\(message\.content \|\| '', language\)\);/);
  });
});
