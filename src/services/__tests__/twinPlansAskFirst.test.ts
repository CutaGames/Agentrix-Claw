/**
 * C-39–C-42: decisions on a plan that could not be taken back went through on one tap: a bill's 「同意我这份 /
 * 不同意」 (M-40), 「取消这张单」 (M-45 ①), 「先不用」 for someone brought along (M-46 ⑤), 「不加入」 a weekly plan
 * (M-47 ④), 「撤回」 someone already in (M-49 ①). A sheet someone said no to still read 「等大家确认」, and a cancelled
 * one 「你那份：还没答」 (M-45 ②③). The hint about bringing people stayed after the fill ended (M-46 ⑥).
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  TWIN_HUDDLE_BILL_CANCEL_ASK,
  twinHuddleBillDecideWords,
  twinHuddleBillMineWords,
  twinHuddleBillReopenWords,
  twinHuddleBillStatusWords,
  twinHuddleShareStatusWords,
} from '../twinHuddleMoney';
import { TWIN_HUDDLE_FILL_PASS_ASK, TWIN_HUDDLE_FILL_WITHDRAW_ASK, twinHuddleFillShowsHint } from '../twinHuddleFill';

const screen = (name: string) => fs.readFileSync(path.join(__dirname, '../../screens/four-zone', `${name}.tsx`), 'utf8').replace(/\r\n/g, '\n');
const money = screen('TwinHuddleMoneyCard');
const fill = screen('TwinHuddleFillCard');
const series = screen('TwinHuddleSeriesDetailScreen');

const bill = {
  status: 'open' as const,
  declinedCount: 0,
  canCancel: true,
  mine: { amountMinor: '1500', status: 'pending' as const },
  total: { amountMinor: '3000', currency: 'USD' as const, decimals: 2 as const },
};

describe('a bill (M-40, M-45)', () => {
  it('my part is agreed or refused in two steps, with the amount on the second', () => {
    expect(twinHuddleBillDecideWords(bill, 'confirmed').zh).toBe('确定：同意我这份 15.00 USD');
    expect(twinHuddleBillDecideWords(bill, 'declined').zh).toBe('确定：不同意我这份 15.00 USD');
    expect(money).toMatch(/onPress=\{\(\) => setDeciding\(\{ billId: bill\.id, decision: 'confirmed' \}\)\}/);
    expect(money).toMatch(/onPress=\{\(\) => setDeciding\(\{ billId: bill\.id, decision: 'declined' \}\)\}/);
    expect(money).toMatch(/decide\(huddleId, bill\.id, deciding\.decision\)/);
    expect(money).not.toMatch(/onPress=\{\(\) => change\.mutate\(\(\) => mobileTwinHuddleMoneyClient\(\)\.decide\(huddleId, bill\.id, 'confirmed'\)\)\}/);
  });

  it('cancelling a sheet is asked first', () => {
    expect(TWIN_HUDDLE_BILL_CANCEL_ASK.message.zh).toBe('取消以后这张单就记不上了，也不能恢复。');
    expect(money).toMatch(/Alert\.alert\(t\(TWIN_HUDDLE_BILL_CANCEL_ASK\.title\), t\(TWIN_HUDDLE_BILL_CANCEL_ASK\.message\)[\s\S]{0,300}mobileTwinHuddleMoneyClient\(\)\.cancel\(huddleId, bill\.id\)/);
  });

  it('a sheet someone said no to says it will not be recorded, and the organizer can cancel and open another', () => {
    expect(twinHuddleBillStatusWords({ ...bill, declinedCount: 1 }).zh).toBe('有人不同意 · 这张单记不上');
    expect(twinHuddleBillStatusWords(bill).zh).toBe('等大家确认');
    expect(twinHuddleBillStatusWords({ ...bill, status: 'held' }).zh).toBe('都同意了 · 记上了');
    expect(twinHuddleBillReopenWords({ ...bill, declinedCount: 1 })?.zh).toBe('可以取消这张单，需要的话再开一张。');
    expect(twinHuddleBillReopenWords({ ...bill, declinedCount: 1, canCancel: false })).toBeNull();
    expect(twinHuddleBillReopenWords(bill)).toBeNull();
  });

  it('a cancelled or expired sheet does not say my part still waits for an answer', () => {
    expect(twinHuddleBillMineWords(bill)?.zh).toBe('你那份：15.00 USD · 还没答');
    expect(twinHuddleBillMineWords({ ...bill, status: 'cancelled' })?.zh).toBe('你那份：15.00 USD · 不用答了');
    expect(twinHuddleBillMineWords({ ...bill, status: 'expired' })?.zh).toBe('你那份：15.00 USD · 不用答了');
    expect(twinHuddleBillMineWords({ ...bill, status: 'cancelled', mine: { ...bill.mine, status: 'confirmed' } })?.zh).toBe('你那份：15.00 USD · 同意');
  });

  // C-77 #2 ①: the organizer's list still said 「还没答」 next to everyone on a cancelled sheet; only the invited side had been fixed.
  it('the organizer\'s list says the same on every row: a cancelled or expired sheet waits for nobody', () => {
    expect(twinHuddleShareStatusWords('pending', 'open').zh).toBe('还没答');
    expect(twinHuddleShareStatusWords('pending', 'cancelled').zh).toBe('不用答了');
    expect(twinHuddleShareStatusWords('pending', 'expired').en).toBe('Nothing to answer now');
    expect(twinHuddleShareStatusWords('confirmed', 'cancelled').zh).toBe('同意');
    expect(twinHuddleShareStatusWords('declined', 'expired').zh).toBe('不同意');
    expect(twinHuddleShareStatusWords('pending', undefined).zh).toBe('还没答');
    expect(money).toContain('{t(twinHuddleShareStatusWords(share.status, bill.status))}');
    expect(money).not.toContain('TWIN_HUDDLE_SHARE_STATUS_COPY[share.status]');
  });

  it('every button on a sheet is at least 44 high', () => {
    for (const name of ['smallButton', 'on', 'danger', 'remove']) {
      expect(money).toMatch(new RegExp(`\\n    ${name}: \\{ minHeight: 44,`));
    }
  });
});

describe('bringing someone along (M-46, M-49)', () => {
  it('「先不用」 is asked first', () => {
    expect(TWIN_HUDDLE_FILL_PASS_ASK.message.zh).toBe('点了以后这一位就加不进来了，不能改回来。');
    expect(fill).toMatch(/Alert\.alert\(t\(TWIN_HUDDLE_FILL_PASS_ASK\.title\)[\s\S]{0,300}decide\(huddleId, person\.id, 'pass'\)/);
  });

  it('taking back someone already in is asked first, and says nobody is told', () => {
    expect(TWIN_HUDDLE_FILL_WITHDRAW_ASK.message.zh).toContain('请你自己告诉对方');
    expect(fill).toMatch(/if \(item\.state !== 'accepted'\) \{\s*takeBack\(\);\s*return;\s*\}\s*Alert\.alert\(t\(TWIN_HUDDLE_FILL_WITHDRAW_ASK\.title\)/);
  });

  it('the hint about bringing people is shown only while the fill is open', () => {
    expect(twinHuddleFillShowsHint({ fill: null })).toBe(true);
    const summary = { wanted: 1, accepted: 0, endsAt: '2026-11-24T04:00:00.000Z' };
    expect(twinHuddleFillShowsHint({ fill: { ...summary, state: 'open' } })).toBe(true);
    expect(twinHuddleFillShowsHint({ fill: { ...summary, state: 'full' } })).toBe(false);
    expect(twinHuddleFillShowsHint({ fill: { ...summary, state: 'ended' } })).toBe(false);
    expect(fill).toMatch(/\{twinHuddleFillShowsHint\(view\) \? <Text style=\{styles\.muted\} testID="twin-huddle-fill-hint">/);
  });

  it('its buttons are at least 44 high', () => {
    for (const name of ['smallButton', 'on', 'remove']) {
      expect(fill).toMatch(new RegExp(`\\n    ${name}: \\{ minHeight: 44,`));
    }
  });
});

describe('a weekly plan (M-47 ④)', () => {
  it('「不加入」 is asked first, like 「退出」', () => {
    expect(series).toMatch(/onPress=\{confirmDecline\}[\s\S]{0,120}testID="twin-huddle-series-decline"/);
    expect(series).toMatch(/const confirmDecline = \(\): void => \{\s*Alert\.alert\([\s\S]{0,500}client\.decline\(view\.id\)/);
  });
});
