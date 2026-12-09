/**
 * O-34 phone part (m154 fix 7): 深度搜索 asks first and can send only the words kept; Google only where it was reached
 * in this run, otherwise Bing. 「发到电脑」 (it only copied to this phone) and buttons that open routes no navigator
 * registers are gone.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { SEARCH_CONSENT_COPY, SEARCH_QUERY_MAX, initialSearchQuery, searchEngineFor, searchUrl } from '../webSearchHandoff';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('the words offered to search', () => {
  it('collapses spaces and keeps at most 200 characters', () => {
    expect(initialSearchQuery('  a\n\n b   c ')).toBe('a b c');
    expect(initialSearchQuery('x'.repeat(500))).toHaveLength(SEARCH_QUERY_MAX);
    expect(initialSearchQuery(null)).toBe('');
  });

  it('only what the person kept is sent; nothing left means nothing opens', () => {
    expect(searchUrl('bing', '北京 天气')).toBe(`https://cn.bing.com/search?q=${encodeURIComponent('北京 天气')}`);
    expect(searchUrl('google', 'agentrix')).toBe('https://www.google.com/search?q=agentrix');
    expect(searchUrl('bing', '   ')).toBeNull();
  });
});

describe('which search engine', () => {
  it('Google only when it answered in this run', () => {
    expect(searchEngineFor('reachable')).toBe('google');
  });

  it('Bing when Google is out of reach, or not known yet', () => {
    expect(searchEngineFor('unreachable')).toBe('bing');
    expect(searchEngineFor('unknown')).toBe('bing');
  });
});

describe('the chat page', () => {
  // O-33: the chat screen is AgentChatScreen.tsx plus the files in src/screens/agent/chat/; 深度搜索 sits in MessageMenu.tsx.
  const chatDir = 'src/screens/agent/chat';
  // Only source files: an image or snapshot put in chat/ later must not be read as text.
  const chatFiles = fs.readdirSync(path.join(ROOT, chatDir)).filter((f) => /\.tsx?$/.test(f));
  const chat = [read('src/screens/agent/AgentChatScreen.tsx'), ...chatFiles.map((f) => read(`${chatDir}/${f}`))].join('\n');
  const menu = read(`${chatDir}/MessageMenu.tsx`);

  it('reads every source file in chat/, MessageMenu.tsx among them', () => {
    expect(chatFiles).toContain('MessageMenu.tsx');
    expect(chatFiles.length).toBeGreaterThanOrEqual(10);
  });

  it('深度搜索 opens the consent sheet instead of a search address', () => {
    expect(chat).not.toContain('google.com/search');
    expect(menu).toContain('if (q) setSearchDraft(q);');
    expect(menu).toContain('<SearchConsentSheet initialQuery={searchDraft} onClose={() => setSearchDraft(null)} />');
    const sheet = read('src/components/SearchConsentSheet.tsx');
    expect(sheet).toContain('const engine = searchEngineFor(useGoogleReachability());');
    expect(sheet).toContain('const url = searchUrl(engine, query);');
    // The browser opens only from the search button, after the person agreed.
    expect(sheet.split('Linking.openURL(').length - 1).toBe(1);
    expect(SEARCH_CONSENT_COPY.title.zh).toBe('要把这段话发到搜索引擎吗？');
  });

  it('「发到电脑」 and 「智能体管理」 are gone', () => {
    expect(chat).not.toMatch(/发到电脑|Send to Desktop|onCrossDevice/);
    expect(chat).not.toMatch(/智能体管理|navigate\('AgentConsole'\)/);
  });

  it('the skill page has no buttons to unregistered review pages', () => {
    const skill = read('src/screens/market/ClawSkillDetailScreen.tsx');
    expect(skill).not.toMatch(/navigate\('(Reviews|WriteReview)'/);
  });
});
