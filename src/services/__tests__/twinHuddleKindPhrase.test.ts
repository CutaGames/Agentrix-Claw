/**
 * QA-11 (12-01, qa-android a54-meet-invite): a plan made with 「做什么：其他」 read 「QATwinB约你其他」 and 「其他 · 我发起的」.
 * Inside a sentence or a title the kind now comes from TWIN_HUDDLE_KIND_PHRASES_V0, where 其他 is 「见面」; the pickers and
 * the web's 「做什么：……」 line keep the label.
 */
import * as fs from 'fs';
import * as path from 'path';
import { TWIN_HUDDLE_KINDS_V0, TWIN_HUDDLE_KIND_LABELS_V0, TWIN_HUDDLE_KIND_PHRASES_V0 } from '../../../shared/types/twin-huddle';
import { twinHuddleRowWords, twinHuddleStatusWords } from '../twinHuddleView';
import { twinHuddleFillInviteTitleWords } from '../twinHuddleFill';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '../../..', rel), 'utf8');

describe('the kind inside a sentence', () => {
  it('is the label for every kind but 其他, which reads 「见面」', () => {
    for (const kind of TWIN_HUDDLE_KINDS_V0) {
      if (kind === 'other') expect(TWIN_HUDDLE_KIND_PHRASES_V0[kind]).toEqual({ zh: '见面', en: 'Meet-up' });
      else expect(TWIN_HUDDLE_KIND_PHRASES_V0[kind]).toEqual(TWIN_HUDDLE_KIND_LABELS_V0[kind]);
    }
    expect(TWIN_HUDDLE_KIND_LABELS_V0.other).toEqual({ zh: '其他', en: 'Other' });
  });

  it('the 待我处理 line and the bring-along title read right for 其他', () => {
    const item = { role: 'invited' as const, kind: 'other' as const, status: 'collecting' as const, needsMe: true, initiatorName: 'QATwinB' };
    expect(twinHuddleRowWords(item).zh).toBe(`QATwinB约你见面 · ${twinHuddleStatusWords(item).zh}`);
    expect(twinHuddleRowWords({ ...item, role: 'initiator', initiatorName: undefined }).zh).toBe(`见面 · ${twinHuddleStatusWords({ ...item, role: 'initiator' }).zh}`);
    expect(twinHuddleFillInviteTitleWords({ bridgeName: '小林', kind: 'other' })).toEqual({ zh: '小林想带你一起去：见面', en: '小林 would like to bring you along: Meet-up' });
    expect(twinHuddleRowWords({ ...item, kind: 'meal' }).zh).toBe(`QATwinB约你吃饭 · ${twinHuddleStatusWords(item).zh}`);
  });

  it('every title and sentence on the phone and the web bring-along page uses the phrase; pickers and 「做什么：」 keep the label', () => {
    for (const file of [
      'src/screens/four-zone/TwinHuddleDetailScreen.tsx',
      'src/screens/four-zone/TwinHuddleListScreen.tsx',
      'src/screens/four-zone/TwinHuddleFillInvitesSection.tsx',
      'src/screens/four-zone/TwinHuddleSeriesSection.tsx',
      'src/screens/four-zone/TwinHuddleSeriesDetailScreen.tsx',
      'src/services/twinHuddleFill.ts',
      'src/services/twinWaiting.ts',
      'src/services/twinHuddleView.ts',
      'frontend/components/twin-huddle/TwinHuddleBringGuest.tsx',
    ]) {
      const source = read(file);
      expect(source).toContain('TWIN_HUDDLE_KIND_PHRASES_V0[');
      expect(source).not.toContain('TWIN_HUDDLE_KIND_LABELS_V0');
    }
    expect(read('src/screens/four-zone/TwinHuddleDetailScreen.tsx')).toContain('const kind = t(TWIN_HUDDLE_KIND_PHRASES_V0[view.details.kind]);');
    for (const picker of ['src/screens/four-zone/TwinHuddleStartScreen.tsx', 'src/screens/four-zone/TwinHuddleSeriesStartScreen.tsx']) {
      expect(read(picker)).toMatch(/label=\{t\(TWIN_HUDDLE_KIND_LABELS_V0\[value\]\)\}/);
    }
    const guest = read('frontend/components/twin-huddle/TwinHuddleGuest.tsx');
    expect(guest).toContain('const kind = TWIN_HUDDLE_KIND_LABELS_V0[view.kind];');
    expect(guest).toContain('做什么：${kind.zh}');
  });
});
