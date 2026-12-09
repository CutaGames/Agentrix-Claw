/**
 * 深度搜索 on a chat message (O-34, m154 fix 7). It used to put the first 200 characters of the message into a Google
 * search address without asking, so the conversation ended up with a search engine and in the browser history, and on
 * a mainland network the page never loaded. Now the person sees the words first, can cut them down to what they want
 * searched, and agrees; Google is used only when this run found it reachable, otherwise Bing (cn.bing.com).
 */
import type { GoogleReachability } from './googleReachability';

export const SEARCH_QUERY_MAX = 200;

export type SearchEngine = 'google' | 'bing';

const SEARCH_BASE: Readonly<Record<SearchEngine, string>> = {
  google: 'https://www.google.com/search?q=',
  bing: 'https://cn.bing.com/search?q=',
};

/** The words offered to search: the message, spaces collapsed, at most 200 characters. */
export function initialSearchQuery(content: string | null | undefined): string {
  return (content ?? '').replace(/\s+/g, ' ').trim().slice(0, SEARCH_QUERY_MAX);
}

/** Google only when it answered in this run; Bing works on both sides of the wall, so it is the default. */
export function searchEngineFor(google: GoogleReachability): SearchEngine {
  return google === 'reachable' ? 'google' : 'bing';
}

/** The address to open for words the person agreed to send, or null when nothing is left to search. */
export function searchUrl(engine: SearchEngine, query: string): string | null {
  const words = query.replace(/\s+/g, ' ').trim().slice(0, SEARCH_QUERY_MAX);
  return words ? `${SEARCH_BASE[engine]}${encodeURIComponent(words)}` : null;
}

export const SEARCH_CONSENT_COPY = Object.freeze({
  title: Object.freeze({ zh: '要把这段话发到搜索引擎吗？', en: 'Send these words to a search engine?' }),
  body: Object.freeze({
    zh: '只会发下面这些字。可以删到只剩你想搜的词。',
    en: 'Only the words below are sent. You can cut them down to just what you want to search.',
  }),
  engine: Object.freeze({
    google: Object.freeze({ zh: '用 Google 搜索', en: 'Search with Google' }),
    bing: Object.freeze({ zh: '用 Bing 搜索', en: 'Search with Bing' }),
  }),
  cancel: Object.freeze({ zh: '不发', en: 'Cancel' }),
  empty: Object.freeze({ zh: '没有要搜的词。', en: 'Nothing to search.' }),
});
