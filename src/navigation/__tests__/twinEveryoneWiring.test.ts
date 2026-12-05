/**
 * A3 (mobile-audit M-12, board C-13): the coordination window wrote the one-tap twin's add / review / publish pages;
 * here they are registered in the 分身 stack and the twin home's three entries open them instead of the web. A
 * professional twin (no one-tap twin) still goes to the web.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { FOUR_ZONE_STACK_SCREENS } from '../four-zone/fourZoneRoutes';
import { TWIN_EVERYONE_ROUTES } from '../../services/twinEveryonePages';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

const ROUTES = [
  { key: 'edit', name: 'TwinEveryoneEdit', component: 'TwinEveryoneEditScreen', zh: '补充', en: 'Add to it', params: 'undefined' },
  // M-21: 需要你 opens 复核 with where to go back to.
  { key: 'review', name: 'TwinEveryoneReview', component: 'TwinEveryoneReviewScreen', zh: '复核', en: 'Review', params: '{ back?: TwinBackTo } | undefined' },
  { key: 'publish', name: 'TwinEveryonePublish', component: 'TwinEveryonePublishScreen', zh: '公开名片', en: 'Public card', params: 'undefined' },
] as const;

describe('the three pages in the 分身 stack', () => {
  const navigator = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
  const twinStack = navigator.slice(navigator.indexOf('function TwinNavigator()'), navigator.indexOf('</TwinStack.Navigator>'));

  it.each(ROUTES)('$name is registered once, under the name the pages use, with its title', (route) => {
    expect(TWIN_EVERYONE_ROUTES[route.key]).toBe(route.name);
    expect(FOUR_ZONE_STACK_SCREENS.Twin).toContain(route.name);
    expect(navigator.split(`name="${route.name}"`)).toHaveLength(2);
    const line = twinStack.split('\n').find((text) => text.includes(`name="${route.name}"`)) ?? '';
    expect(line).toContain(`component={${route.component}}`);
    expect(line).toContain(`t({ en: '${route.en}', zh: '${route.zh}' })`);
    expect(line.trimStart().startsWith('<TwinStack.Screen')).toBe(true);
    expect(navigator).toContain(`import { ${route.component} } from '../../screens/four-zone/${route.component}';`);
    expect(navigator).toContain(`\n  ${route.name}: ${route.params};\n`);
  });

  it('needs an account like every page in the stack and is not behind a build switch', () => {
    expect(navigator).toContain('accountOnlyScreens({ route, children: <TwinPageBack>{children}</TwinPageBack> });');
    expect(twinStack).toContain("<TwinStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'TwinHome')} screenLayout={twinScreens}>");
    const block = twinStack.slice(twinStack.indexOf('name="TwinEveryoneEdit"') - 300, twinStack.indexOf('name="TwinEveryonePublish"') + 200);
    expect(block).not.toMatch(/_ENABLED/);
    expect(block).not.toContain('layout={tabPageLayout}');
  });
});

describe('the twin home', () => {
  const twin = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const at = (id: string) => twin.slice(twin.indexOf(`testID="${id}"`) - 450, twin.indexOf(`testID="${id}"`) + 650);

  it('它懂你多少 opens 补充 on the phone; the row only exists for a one-tap twin', () => {
    const row = at('twin-home-everyone-knowledge');
    expect(row).toContain('onPress={() => navigation.navigate(TWIN_EVERYONE_ROUTES.edit)}');
    expect(row).toContain("zh: '介绍一句、答一道题、告诉它一件事' })");
    expect(row).not.toMatch(/在网页上|on the web/);
    const branch = twin.slice(twin.indexOf('{everyoneTwin ? ('), twin.indexOf('<TwinCreationProgress'));
    expect(branch).toContain('testID="twin-home-everyone-knowledge"');
  });

  it('待复核 and the bottom button open 复核 and 公开名片 for a one-tap twin, and the web otherwise', () => {
    const review = at('twin-home-review');
    expect(review).toContain('onPress={everyoneTwin ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.review) : openWeb}');
    expect(review).toContain("? t({ en: 'Questions visitors asked that it could not answer', zh: '访客问了、它答不上来的问题' })");
    expect(review).toContain(": t({ en: 'Unanswered questions and inferences to confirm · on the web'");
    const bottom = at('twin-home-open-web');
    expect(bottom).toContain('onPress={everyoneTwin ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.publish) : openWeb}');
    expect(bottom).toContain('? everyoneCardLabel');
    expect(twin).toContain(": t({ en: 'Public card', zh: '公开名片' });");
    expect(bottom).toContain("? t({ en: 'Publish or more on the web'");
  });

  it('no longer tells a one-tap twin that publishing happens on the web', () => {
    const helper = twin.slice(twin.indexOf('<Text style={styles.helper}>'), twin.indexOf('</Text>', twin.indexOf('<Text style={styles.helper}>')));
    // fix7 F-15: the one-tap twin's line now says where income and contacts are (it still says nothing about the web).
    expect(helper).toMatch(/\{everyoneTwin\n\s+\? t\(TWIN_HOME_WHERE_THINGS_ARE\)\n\s+: MOBILE_M0_ENABLED/);
    const where = twin.slice(twin.indexOf('export const TWIN_HOME_WHERE_THINGS_ARE'), twin.indexOf('} as const;', twin.indexOf('export const TWIN_HOME_WHERE_THINGS_ARE')));
    expect(where).toContain('「收入与回执」');
    expect(where).not.toContain('网页');
    expect(twin).not.toContain('有了数据才会显示在这里');
  });

  it('the three entries no longer open the one-tap twin web home; creating one still can', () => {
    for (const id of ['twin-home-everyone-knowledge', 'twin-home-review', 'twin-home-open-web']) {
      expect(at(id)).not.toContain('openEveryoneWeb');
    }
    expect(twin).toContain("} else if (result.kind === 'choice_required') {\n        openEveryoneWeb();");
  });
});
