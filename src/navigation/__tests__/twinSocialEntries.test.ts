/**
 * Mobile audit M-07: 约个时间, 问遍身边人 and 帮我找人 were rows 9 to 11 on the twin page and folded under 其他功能
 * before a twin exists. They now come first, each only once the server answered for it.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { twinSocialShownAfter } from '../../services/twinSocial';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('which friend entries stay after the list could not be read', () => {
  it('hides an entry the server switch (or the cohort) keeps closed, and on a phone without an account', () => {
    expect(twinSocialShownAfter({ failure: 'not_found' })).toBe(false);
    expect(twinSocialShownAfter({ failure: 'no_session' })).toBe(false);
  });

  it('keeps it for anything else; the page says what went wrong', () => {
    for (const failure of ['unavailable', 'unreadable', 'too_many', 'not_allowed']) {
      expect(twinSocialShownAfter({ failure })).toBe(true);
    }
    expect(twinSocialShownAfter(new Error('Network request failed'))).toBe(true);
    expect(twinSocialShownAfter(undefined)).toBe(true);
  });
});

describe('the twin page', () => {
  const twin = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const hook = read('src/screens/four-zone/useTwinSocialEntries.ts');
  const entryRows = twin.slice(twin.indexOf('const entryRows = ('), twin.indexOf('const socialCards ='));

  it('shows the three entries in their own group, not among the other pages', () => {
    for (const id of ['twin-open-huddles', 'twin-open-asks', 'twin-open-finds']) {
      expect(twin.split(`testID="${id}"`)).toHaveLength(2);
      expect(entryRows).not.toContain(id);
    }
    expect(twin).toContain("<Text style={styles.section}>{t({ en: 'With friends', zh: '和朋友' })}</Text>");
    expect(twin).not.toMatch(/TWIN_(HUDDLE|ASK|FIND)_ENABLED/);
  });

  it('puts them first when a twin exists, and right under the start card before one exists', () => {
    const hasTwin = twin.slice(twin.indexOf('if (hasTwin) {'), twin.indexOf('if (canRead && overview.isLoading) {'));
    expect(hasTwin.indexOf('{socialCards}')).toBeGreaterThan(hasTwin.indexOf('</View>'));
    expect(hasTwin.indexOf('{socialCards}')).toBeLessThan(hasTwin.indexOf('{everyoneTwin ? ('));
    for (const start of ['// E116 人人都有分身: one tap', '// No twin yet (T7 r1']) {
      const view = twin.slice(twin.indexOf(start));
      const cards = view.indexOf('{socialCards}');
      expect(cards).toBeGreaterThan(view.indexOf('testID="twin-start-rules"'));
      expect(cards).toBeLessThan(view.indexOf('testID="twin-home-more"'));
    }
    expect(twin.split('{socialCards}')).toHaveLength(4);
  });

  it('a one-tap twin counts its own open questions in 待复核 and opens its own review page (board C-10 #5, C-13)', () => {
    expect(twin).toMatch(/const openReviews = everyoneTwin\n\s+\? everyoneTwin\.pendingQuestions\.length\n\s+: review\.data\?\.kind === 'ready'/);
    const review = twin.slice(twin.indexOf('testID="twin-home-review"') - 400, twin.indexOf('testID="twin-home-review"'));
    expect(review).toContain('onPress={everyoneTwin ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.review) : openWeb}');
  });

  it('asks the server only for entries built into this app, only with an account, once per person', () => {
    expect(hook).toContain("{ key: 'huddle', built: TWIN_HUDDLE_ENABLED, read: () => mobileTwinHuddleClient().list() }");
    expect(hook).toContain("{ key: 'ask', built: TWIN_ASK_ENABLED, read: () => mobileTwinAskClient().list() }");
    expect(hook).toContain("{ key: 'find', built: TWIN_FIND_ENABLED, read: () => mobileTwinFindClient().list() }");
    expect(hook).toContain('state.isAuthenticated ? state.user?.id ?? null : null');
    expect(hook).toContain("queryKey: ['four-zone', 'twin-social', probe.key, userId]");
    expect(hook).toContain('enabled: probe.built && !!userId');
    expect(hook).toContain('results[index].data === true');
  });
});
