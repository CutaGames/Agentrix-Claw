/**
 * C-85 #3 ④ (iOS): 需要你 → 「先做这几件事」 → 加一个朋友 / 连接你的电脑 → back landed on the 分身 home / the 我的 home, while the
 * cards under 「待我处理」 go back to 需要你 (M-21). Those two pages now carry `back` like the cards do; the 我的 stack has the
 * same wrapper (TwinPageBack) as the 分身 stack.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { TWIN_BACK_TO_NEEDS_YOU, twinBackTo } from '../four-zone/twinBackTo';
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');
describe('the pages 「先做这几件事」 opens go back to 需要你', () => {
  const matters = read('src/screens/four-zone/MattersHomeScreen.tsx');
  it('交换名片 and 设备 are opened with `back` to 需要你', () => {
    expect(matters).toContain(
      "params: { screen: 'MyDevices', params: { tab: 'devices', back: TWIN_BACK_TO_NEEDS_YOU }, initial: false }",
    );
    expect(matters).toContain(
      "params: { screen: 'TwinCardExchange', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false }",
    );
  });
  it('the 分身 tab itself has no back to carry', () => {
    expect(matters).toContain("navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinHome' } })");
  });
  it('the page reads that `back` as 需要你', () => {
    expect(twinBackTo({ tab: 'devices', back: TWIN_BACK_TO_NEEDS_YOU })).toEqual({ tab: 'Matters' });
  });
  it('the 分身 stack and the 我的 stack both put the pages in TwinPageBack', () => {
    const tabs = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
    const me = read('src/navigation/MeStackNavigator.tsx');
    expect(tabs).toContain('TwinCardExchange: { back?: TwinBackTo } | undefined;');
    expect(me).toContain("import { TwinPageBack } from './four-zone/TwinPageBack';");
    expect(me).toContain('children: <TwinPageBack>{children}</TwinPageBack>');
    expect(read('src/navigation/types.ts')).toContain('MyDevices: { tab?: string; ref?: string; back?:');
  });
});
