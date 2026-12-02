/**
 * QA-7 (12-01, qa-android b41-guest-huddle / b42-relink): 「换链接」 killed the old link at once with no question first.
 * The three pages that hand a friend without the App a link now ask first.
 */
import * as fs from 'fs';
import * as path from 'path';
import { twinRelinkConfirmWords } from '../twinRelinkWords';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', rel), 'utf8');

describe('asking before a new link', () => {
  it('says the sent link stops working, with the friend named when there is a name', () => {
    expect(twinRelinkConfirmWords('小林')).toEqual({
      title: { zh: '给小林换一条新链接？', en: 'Make a new link for 小林?' },
      body: { zh: '换了以后，之前发出去的链接就打不开了。', en: 'After this, the link you sent before stops working.' },
      keep: { zh: '先不换', en: 'Keep the old one' },
      go: { zh: '换链接', en: 'New link' },
    });
    for (const none of [null, undefined, '', '  ']) {
      expect(twinRelinkConfirmWords(none).title).toEqual({ zh: '换一条新链接？', en: 'Make a new link?' });
    }
  });

  it('约个时间 and 问遍身边人 ask before making the new link for that person', () => {
    for (const [file, id] of [
      ['screens/four-zone/TwinHuddleDetailScreen.tsx', 'twin-huddle-relink'],
      ['screens/four-zone/TwinAskDetailScreen.tsx', 'twin-ask-relink'],
    ]) {
      const source = read(file);
      expect(source).toMatch(new RegExp(`onPress=\\{\\(\\) => askRelink\\(person\\.ref, person\\.label\\)\\}\\s*accessibilityRole="button"\\s*testID=\\{\`${id}-`));
      expect(source).toMatch(/const askRelink = \(ref: string, label: string\): void => \{\s*const words = twinRelinkConfirmWords\(label\);\s*Alert\.alert\(t\(words\.title\), t\(words\.body\), \[\s*\{ text: t\(words\.keep\), style: 'cancel' \},\s*\{ text: t\(words\.go\), style: 'destructive', onPress: \(\) => relink\.mutate\(ref\) \},/);
      expect(source).not.toMatch(/onPress=\{\(\) => relink\.mutate\(/);
    }
  });

  it('C-120 (A5-49): a referral\'s 「重新生成链接」 asks first too, then makes the new link', () => {
    const source = read('screens/four-zone/TwinReferralsScreen.tsx');
    expect(source).toMatch(/onPress=\{\(\) => askRenew\(item\)\}\s*testID=\{`referral-cf-renew-\$\{item\.id\}`\}/);
    expect(source).toMatch(/const askRenew = \(item: IntroductionCfViewV1\): void => \{\s*const words = twinRelinkConfirmWords\(null\);\s*Alert\.alert\(t\(words\.title\), t\(words\.body\), \[\s*\{ text: t\(words\.keep\), style: 'cancel' \},\s*\{ text: t\(words\.go\), style: 'destructive', onPress: \(\) => void renew\(item\) \},/);
    expect(source).not.toMatch(/onPress=\{\(\) => void renew\(item\)\}/);
  });

  it('帮我找人 asks before making its one new link', () => {
    const source = read('screens/four-zone/TwinFindDetailScreen.tsx');
    expect(source).toMatch(/onPress=\{askRelink\} disabled=\{busy\} accessibilityRole="button" testID="twin-find-relink"/);
    expect(source).toMatch(/const askRelink = \(\): void => \{\s*const words = twinRelinkConfirmWords\(null\);\s*Alert\.alert\(t\(words\.title\), t\(words\.body\), \[\s*\{ text: t\(words\.keep\), style: 'cancel' \},\s*\{ text: t\(words\.go\), style: 'destructive', onPress: \(\) => relink\.mutate\(\) \},/);
    expect(source).not.toMatch(/onPress=\{\(\) => relink\.mutate\(/);
  });
});
