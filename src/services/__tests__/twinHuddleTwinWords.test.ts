/**
 * C-39 M-37: both sides said the twin answered from the calendar, when its scope let it answer nothing. M-38: once a
 * time was chosen it sat under the times asked about, the places and the bill, three screens down.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  TWIN_HUDDLE_ROUTE_WORDS,
  twinHuddleChosenBannerWords,
  twinHuddleMyAnswerHeading,
  twinHuddlePresetPeople,
  twinHuddleTwinAnswerNote,
  twinHuddleTwinLeftItAll,
} from '../twinHuddleView';

const screen = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/TwinHuddleDetailScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
const NOW = new Date(2026, 10, 23, 9, 0);
const slot = { startAt: new Date(2026, 10, 24, 12, 0).toISOString(), endAt: new Date(2026, 10, 24, 13, 30).toISOString() };

describe('the twin is not said to have answered when it answered nothing (M-37)', () => {
  const leftAll = { answeredBy: 'twin' as const, myAnswer: [{ candidate: 0, value: 'needs_owner' as const }, { candidate: 1, value: 'needs_owner' as const }] };
  const filledOne = { answeredBy: 'twin' as const, myAnswer: [{ candidate: 0, value: 'yes' as const }, { candidate: 1, value: 'needs_owner' as const }] };
  const own = { answeredBy: 'owner' as const, myAnswer: [{ candidate: 0, value: 'no' as const }] };

  it('the invited person reads that the twin could not answer, or that it filled in some, or nothing', () => {
    expect(twinHuddleTwinLeftItAll(leftAll)).toBe(true);
    expect(twinHuddleTwinLeftItAll(filledOne)).toBe(false);
    expect(twinHuddleTwinLeftItAll(own)).toBe(false);
    expect(twinHuddleTwinAnswerNote(leftAll)?.zh).toBe('分身这次没能替你答，请你自己选。');
    expect(twinHuddleTwinAnswerNote(filledOne)?.zh).toBe('分身已按你的日历填了能答的，剩下的请你来选。');
    expect(twinHuddleTwinAnswerNote(own)).toBeNull();
    expect(twinHuddleTwinAnswerNote({ answeredBy: null, myAnswer: null })).toBeNull();
    expect(twinHuddleMyAnswerHeading(leftAll).zh).toBe('分身没能替你答');
    expect(twinHuddleMyAnswerHeading(filledOne).zh).toBe('分身按你的日历替你答了');
    expect(twinHuddleMyAnswerHeading(own).zh).toBe('你的回答');
    expect(screen).toMatch(/const twinNote = twinHuddleTwinAnswerNote\(view\);/);
    expect(screen).toMatch(/\{t\(twinHuddleMyAnswerHeading\(view\)\)\}/);
    expect(screen).not.toContain("view.answeredBy === 'twin'");
  });

  it('the organizer reads what the twin route does, not a result it cannot see', () => {
    const words = '先由对方的分身按日历答，答不了的请本人选';
    expect(TWIN_HUDDLE_ROUTE_WORDS.twin.zh).toBe(words);
    expect(twinHuddlePresetPeople({ friends: [{ ref: 'rel:a', label: 'A' }], guestLabels: [] } as never, [{ ref: 'rel:a', route: 'twin' }])[0].words.zh).toBe(words);
    expect(JSON.stringify(TWIN_HUDDLE_ROUTE_WORDS)).not.toContain('对方的分身按日历回答');
  });
});

describe('a chosen time comes first on the page (M-38)', () => {
  it('says the time, and the place once one is settled', () => {
    expect(twinHuddleChosenBannerWords('settled', { slot }, 'Noodle', NOW).zh).toBe('定了：明天 12:00–13:30 · Noodle');
    expect(twinHuddleChosenBannerWords('confirming', { slot }, null, NOW).zh).toBe('选定的时间：明天 12:00–13:30');
    expect(twinHuddleChosenBannerWords('settled', { slot }, null, NOW).en).toBe('Settled: Tomorrow 12:00–13:30');
  });

  it('the line sits right under the status, before the times asked about, which mark the chosen one', () => {
    const banner = screen.indexOf('testID="twin-huddle-chosen-banner"');
    const details = screen.indexOf('<DetailsCard details={view.details} now={now} chosen={view.chosen?.candidate ?? null} />');
    const places = screen.indexOf('<TwinHuddlePlacesCard');
    expect(banner).toBeGreaterThan(screen.indexOf('twinHuddleStatusWords({ role: view.role, status: view.status, needsMe })'));
    expect(banner).toBeLessThan(details);
    expect(details).toBeLessThan(places);
    expect(screen).toContain("{candidate === chosen ? ` · ${t({ en: 'chosen', zh: '定的这个' })}` : ''}");
    expect(screen).toMatch(/queryKey: \['twin-huddle', 'places', id, stage\],/);
  });
});
