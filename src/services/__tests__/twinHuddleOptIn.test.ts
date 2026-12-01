/**
 * C-30 M-19: E filled in the whole start form, pressed 「让分身去商量」, and only then heard that 「让分身替我商量」 had to
 * be turned on first. After turning it on in 约时间设置 and coming back, that line and 「去设置」 were still there. The
 * switch is off for everyone new, so both start forms now say so at the top and turn it on in one tap, and the line goes
 * away once it is on, here or in 约时间设置.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { TwinHuddleProfileV0 } from '../../../shared/types/twin-huddle';

const mockProfile = jest.fn<() => Promise<TwinHuddleProfileV0>>();
jest.mock('../twinHuddleSession', () => ({ mobileTwinHuddleClient: () => ({ profile: mockProfile }) }));

import { twinHuddleProfileQuery } from '../../screens/four-zone/twinHuddleProfileQuery';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
const screen = (name: string) => read(`src/screens/four-zone/${name}.tsx`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const OFF: TwinHuddleProfileV0 = { optIn: false, dailyCap: null, dietTags: [], budgetMax: null };
const FORMS = [
  { name: 'TwinHuddleStartScreen', refusal: 'twin-huddle-refusal', copy: 'TWIN_HUDDLE_REFUSAL_COPY' },
  { name: 'TwinHuddleSeriesStartScreen', refusal: 'twin-huddle-series-refusal', copy: 'TWIN_HUDDLE_SERIES_REFUSAL_COPY' },
];

describe('「让分身替我商量」 on the start forms', () => {
  it('the form sees the switch turned on in 约时间设置 as soon as it is saved, without reading again', async () => {
    mockProfile.mockResolvedValue(OFF);
    const client = new QueryClient();
    const form = new QueryObserver(client, twinHuddleProfileQuery);
    const seen: boolean[] = [];
    const stop = form.subscribe((result) => {
      if (result.data) seen.push(result.data.optIn);
    });
    await settle();
    expect(seen).toEqual([false]);

    // What 约时间设置 and 「打开」 do with the saved settings.
    client.setQueryData(twinHuddleProfileQuery.queryKey, { ...OFF, optIn: true });
    expect(seen).toEqual([false, true]);
    expect(mockProfile).toHaveBeenCalledTimes(1);
    stop();
    client.clear();
  });

  it('the settings page writes what it saved into that same read', () => {
    const settings = screen('TwinHuddleSettingsScreen');
    expect(settings).toContain('const saved = useQuery(twinHuddleProfileQuery);');
    expect(settings).toContain('queryClient.setQueryData(twinHuddleProfileQuery.queryKey, profile);');
    expect(settings).not.toContain("['twin-huddle', 'profile']");
    expect(read('src/screens/four-zone/twinHuddleProfileQuery.ts')).toContain("queryKey: ['twin-huddle', 'profile'],");
  });

  it.each(FORMS)('$name says it at the top, before 「做什么」', ({ name }) => {
    const source = screen(name);
    const header = source.indexOf('accessibilityRole="header"', source.indexOf('<TwinFormFrame '));
    const notice = source.indexOf('<TwinHuddleOptInNotice />');
    expect(header).toBeGreaterThan(-1);
    expect(notice).toBeGreaterThan(header);
    expect(notice).toBeLessThan(source.indexOf("zh: '做什么'"));
  });

  it.each(FORMS)('$name drops 「先在设置里打开……」 and 「去设置」 once it is on, and reads the settings again when refused', ({ name, refusal, copy }) => {
    const source = screen(name);
    expect(source).toContain('const planningOn = useQuery(twinHuddleProfileQuery).data?.optIn === true;');
    if (name === 'TwinHuddleStartScreen') {
      // C-77 #2 ②: this form keeps the whole refusal, so a weekly-limit reason can be said (twinHuddleRefusalWords).
      expect(source).toContain("!(outcome.code === 'initiator_not_opted_in' && planningOn) ? outcome : null;");
      expect(source).toContain(`{refused ? <Text style={styles.problem} testID="${refusal}">{t(twinHuddleRefusalWords(refused, friendRefs.length))}</Text> : null}`);
    } else {
      expect(source).toContain("!(outcome.code === 'initiator_not_opted_in' && planningOn) ? outcome.code : null;");
      expect(source).toContain(`{refusal ? <Text style={styles.problem} testID="${refusal}">{t(${copy}[refusal])}</Text> : null}`);
    }
    expect(source).toContain("{refusal === 'initiator_not_opted_in' ? (");
    expect(source).not.toContain("outcome.started === false && outcome.code === 'initiator_not_opted_in' ? (");
    expect(source).toContain("else if (outcome.code === 'initiator_not_opted_in') void queryClient.invalidateQueries({ queryKey: twinHuddleProfileQuery.queryKey });");
  });

  it('「打开」 turns it on in one tap, says what that means, and shows nothing until the settings are read', () => {
    const notice = screen('TwinHuddleOptInNotice');
    expect(notice).toContain('mutationFn: () => mobileTwinHuddleClient().updateProfile({ optIn: true }),');
    expect(notice).toContain('onSuccess: (saved) => queryClient.setQueryData(twinHuddleProfileQuery.queryKey, saved),');
    expect(notice).toContain('if (!profile.data) return null;');
    expect(notice).toContain("zh: '要先打开「让分身替我商量」才能发起'");
    expect(notice).toContain('朋友约你时，分身也会先按你的日历回答，答不了的再问你');
    expect(notice).toContain("zh: '打开'");
    expect(notice).toContain("zh: '已打开，可以发起了。'");
  });
});
