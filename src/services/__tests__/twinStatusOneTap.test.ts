import * as fs from 'fs';
import * as path from 'path';

const SRC = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

describe('公开状态 says where a one-tap twin publishes its card', () => {
  const screen = read('screens/four-zone/TwinStatusScreen.tsx');
  const home = read('screens/four-zone/TwinHomeScreen.tsx');

  it('knows a one-tap twin the way the twin home does, from the shared query', () => {
    expect(read('services/twinEveryonePages.ts')).toContain("export const TWIN_EVERYONE_QUERY_KEY = ['four-zone', 'twin-everyone'] as const;");
    expect(home).toContain("queryKey: ['four-zone', 'twin-everyone'],");
    expect(screen).toContain('queryKey: TWIN_EVERYONE_QUERY_KEY, queryFn: () => fetchTwinEveryoneHome(), enabled: signedIn');
    const everyoneTwin = "const everyoneTwin = everyoneHome?.status === 'ready' ? everyoneHome.twin ?? null : null;";
    expect(home).toContain(everyoneTwin);
    expect(screen).toContain(everyoneTwin);
    expect(screen).toContain('const cardOnPhone = Boolean(everyoneTwin) && TWIN_EVERYONE_PUBLISH_ON_PHONE;');
  });

  it('a one-tap twin that is not stopped opens 公开名片, as on the twin home; the rest keep the web workspace', () => {
    expect(home).toContain('onPress={everyoneTwin ? () => navigation.navigate(TWIN_EVERYONE_ROUTES.publish) : openWeb}');
    expect(screen).toMatch(
      /\{everyoneTwin && !stopped \? \(\s*<TouchableOpacity[\s\S]{0,80}onPress=\{\(\) => navigation\.navigate\(TWIN_EVERYONE_ROUTES\.publish\)\}/,
    );
    expect(screen).toMatch(/\) : \(\s*<TouchableOpacity style=\{styles\.secondaryButton\} onPress=\{openWeb\}/);
  });

  it('says publishing happens on the phone only where a one-tap twin really can do it', () => {
    const privateCopy = screen.slice(screen.indexOf('private: {'), screen.indexOf('public: {'));
    expect(privateCopy).toMatch(/: cardOnPhone\s*\? pick\(\s*lang,\s*'只有你能和分身对话。公开在「公开名片」里做/);
    expect(privateCopy).toContain("'只有你能和分身对话。公开要在网页上完成，每一项都要你确认。'");
    // O-16 (1.5.4): widening the mandate is on the phone now (TwinMandateSection), so neither line sends it to the web.
    expect(screen).toMatch(/\{cardOnPhone\s*\? t\(\{[\s\S]{0,400}名片也能在「公开名片」里公开。恢复分身要在网页上预览并确认。/);
    expect(screen).toContain('手机上能停止分身、撤回公开、收窄、放宽或撤销代表范围。公开和恢复要在网页上预览并确认。');
  });
});
