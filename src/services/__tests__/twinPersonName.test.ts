/**
 * M-32 / M-36 (three-end board, C-41 item 8): the server has no name for someone without a nickname or an open public card,
 * and every sentence that spliced the name in had a gap: 「问你 · 吃喝」, 「约你吃饭」, 「发起人：」. Each sentence now puts in the name or
 * its own words for the person, and no screen or service splices one of the three name fields in directly.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { TWIN_PERSON_A_FRIEND_V0, TWIN_PERSON_THEY_V0, twinPersonNameV0 } from '../../../shared/types/twin-person-name';
import { twinHuddleFillOrganizerWords } from '../twinHuddleFill';

const CJK = /[\u3400-\u9fff]/;
const ROOT = path.join(__dirname, '../../..');
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n');

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(relative);
    return /\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

describe('the words for a person in a sentence', () => {
  it('is the name the server gave, trimmed, in both languages', () => {
    expect(twinPersonNameV0('  小周 ', TWIN_PERSON_A_FRIEND_V0)).toEqual({ en: '小周', zh: '小周' });
  });

  it("is the sentence's own words when there is no name", () => {
    for (const none of ['', '   ', null, undefined]) {
      expect(twinPersonNameV0(none, TWIN_PERSON_A_FRIEND_V0)).toEqual({ en: 'A friend', zh: '一位朋友' });
      expect(twinPersonNameV0(none, TWIN_PERSON_THEY_V0)).toEqual({ en: 'They', zh: '对方' });
    }
    for (const words of [TWIN_PERSON_A_FRIEND_V0, TWIN_PERSON_THEY_V0]) {
      expect(words.en).not.toMatch(CJK);
      expect(words.zh).toMatch(CJK);
    }
  });

  it('leaves out the organizer line of a bring-a-friend invite when there is no name, instead of 「发起人：」', () => {
    expect(twinHuddleFillOrganizerWords({ initiatorName: null })).toBeNull();
    expect(twinHuddleFillOrganizerWords({ initiatorName: '' })).toBeNull();
    expect(twinHuddleFillOrganizerWords({ initiatorName: '  ' })).toBeNull();
    expect(twinHuddleFillOrganizerWords({ initiatorName: ' Alice ' })).toEqual({ en: 'Organized by Alice', zh: '发起人：Alice' });
  });
});

describe('screens that name the person who asked, invited or introduced', () => {
  it('no screen or service splices askerName, initiatorName or bridgeName straight into a sentence', () => {
    // A field read off a view or invite (`view.askerName`); a local helper of the same name that has its own stand-in is fine.
    const spliced = /\$\{[^}]*\.(askerName|initiatorName|bridgeName)\b[^}]*\}/;
    const files = [...sources('src/screens'), ...sources('src/services')];
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((file) => spliced.test(read(file)))).toEqual([]);
  });

  it('titles start with 「一位朋友」 when there is no name: the question, the plan, the weekly plan, the search', () => {
    const titles: [string, string][] = [
      ['src/screens/four-zone/TwinAskDetailScreen.tsx', "twinPersonNameV0(view.role === 'invited' ? view.askerName : '', TWIN_PERSON_A_FRIEND_V0)"],
      ['src/screens/four-zone/TwinHuddleDetailScreen.tsx', "twinPersonNameV0(view.role === 'invited' ? view.initiatorName : '', TWIN_PERSON_A_FRIEND_V0)"],
      ['src/screens/four-zone/TwinHuddleSeriesDetailScreen.tsx', "twinPersonNameV0(view.role === 'member' ? view.initiatorName : '', TWIN_PERSON_A_FRIEND_V0)"],
      ['src/screens/four-zone/TwinFindDetailScreen.tsx', "twinPersonNameV0(view.role === 'asker' ? '' : view.askerName, TWIN_PERSON_A_FRIEND_V0)"],
    ];
    for (const [file, line] of titles) expect(read(file)).toContain(line);
    expect(read('src/screens/four-zone/TwinAskDetailScreen.tsx')).toContain('zh: `${asker.zh}问你 · ${topic}`');
    expect(read('src/screens/four-zone/TwinHuddleDetailScreen.tsx')).toContain('zh: `${initiator.zh}约你${kind}`');
  });

  it('sentences that point back at someone use words that fit there', () => {
    const ask = read('src/screens/four-zone/TwinAskDetailScreen.tsx');
    expect(ask).toContain('const asker = twinPersonNameV0(view.askerName, TWIN_PERSON_THEY_V0);');
    const find = read('src/screens/four-zone/TwinFindDetailScreen.tsx');
    expect(find).toContain('const asker = twinPersonNameV0(view.askerName, TWIN_FIND_ASKER_WORDS);');
    expect(find).toContain("twinFindMeetOffer(view, TWIN_FIND_MEET_ENABLED && TWIN_HUDDLE_ENABLED, t(TWIN_FIND_ASKER_WORDS))");
    const intro = read('src/screens/four-zone/TwinFindIntroScreen.tsx');
    for (const words of ["zh: '介绍你的朋友'", "zh: '找人的人'", "zh: '在找人的朋友'", "zh: 'TA 的朋友'"]) expect(intro).toContain(words);
  });
});
