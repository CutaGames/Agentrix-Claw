/**
 * M-26 (C-33): when the contact filter turns a question, an answer or a name down, the message says which word did it,
 * in one sentence shared by the phone and the page friends answer on. Whether a text is turned down is unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import { introductionNeedNoteHasPersonalDataV1, introductionNeedNotePersonalDataPartV1 } from '../../../shared/types/introduction';
import { twinAskTextViolationPartV0, twinAskTextViolationWordsV0, twinAskTextViolationsV0 } from '../../../shared/types/twin-ask';
import { twinPrechatTextViolationPartV0 } from '../../../shared/types/twin-prechat';
import { twinAskFormText, twinAskProblemWords } from '../twinAskView';
import { twinFindProblemWords } from '../twinFindView';

const read = (path: string): string => readFileSync(join(__dirname, '../../..', path), 'utf8');
const blocked = (text: string): boolean => twinAskTextViolationsV0(text).some((violation) => violation !== 'too_long' && violation !== 'money');

describe('which word the contact filter turned down (M-26)', () => {
  it('names the word in the cases C-33 ran into', () => {
    expect(twinAskTextViolationWordsV0('物业前台有合作的维修师傅，可以直接问他们要电话。')).toEqual({
      zh: '「电话」会被当成联系方式，换个说法再发。',
      en: '"电话" reads as contact details. Say it another way and send it again.',
    });
    expect(twinAskTextViolationWordsV0('Is the phone signal good at Moganshan?')?.en).toBe(
      '"signal" reads as contact details. Say it another way and send it again.',
    );
    expect(twinAskTextViolationPartV0('哪里修手机靠谱')).toEqual({ kind: 'contact', part: '手机' });
    expect(twinAskTextViolationPartV0('山里手机信号好吗')).toEqual({ kind: 'contact', part: '手机' });
    expect(twinAskTextViolationPartV0('用微信小程序能订吗')).toEqual({ kind: 'contact', part: '微信' });
    expect(twinAskTextViolationWordsV0('物业前台有合作的维修师傅，可以直接去问他们。')).toBeNull();
  });

  it('points at the part itself, not the edge a rule takes along', () => {
    expect(twinAskTextViolationPartV0('找我@amei_88 就行')).toEqual({ kind: 'contact', part: '@amei_88' });
    expect(twinAskTextViolationPartV0('号码 9123 4567。')).toEqual({ kind: 'contact', part: '9123 4567' });
    expect(twinAskTextViolationPartV0('发到 amei@example.com')).toEqual({ kind: 'contact', part: 'amei@example.com' });
    expect(twinAskTextViolationPartV0('邮编 123456 附近')).toEqual({ kind: 'address', part: '123456' });
    expect(twinAskTextViolationPartV0('Blk 123 那边的面馆')).toEqual({ kind: 'address', part: 'Blk 123' });
    expect(twinAskTextViolationPartV0('去www.abc.com看看')).toEqual({ kind: 'link', part: 'www.abc.com' });
    expect(twinAskTextViolationPartV0('看 https://abc.com/menu)')).toEqual({ kind: 'link', part: 'https://abc.com/menu' });
    expect(twinAskTextViolationPartV0('我女儿叫王小美，想问问')).toEqual({ kind: 'name', part: '女儿叫王小美' });
    expect(twinAskTextViolationPartV0('ＷｅＣｈａｔ 上问')).toEqual({ kind: 'contact', part: 'WeChat' });
  });

  it('names the first problem in reading order, and cuts a long one short', () => {
    expect(twinAskTextViolationPartV0('加我微信，电话也行')).toEqual({ kind: 'contact', part: '加我' });
    expect(twinAskTextViolationPartV0('看 www.abc.com 或者打电话')).toEqual({ kind: 'link', part: 'www.abc.com' });
    expect(twinAskTextViolationWordsV0('https://example.com/a-very-long-menu-page')?.zh).toBe('「https://example.com/…」会被当成链接，换个说法再发。');
  });

  it('names something exactly when the text is turned down, school words and money aside', () => {
    const texts = [
      '附近哪个幼儿园好？',
      'Which Primary School nearby is good?',
      '牛肉面不错，中午要排队',
      '一个月房租大概多少？',
      '2026-11-05 之前能到吗',
      '电话',
      '号码 9123 4567',
      '+65 9123-4567',
      '找我@amei_88',
      'Blk 123',
      '#12-345',
      '邮编 123456',
      '3号楼',
      'abc.com',
      'my son Tom likes it',
      '我叫王小明',
      '女儿叫王小美',
      '八九一二三四五六',
    ];
    for (const text of texts) expect([text, twinAskTextViolationPartV0(text) !== null]).toEqual([text, blocked(text)]);
    expect(blocked('附近哪个幼儿园好？')).toBe(false);
    expect(blocked('电话')).toBe(true);
  });

  it('finds the personal-data part where the personal-data check finds one', () => {
    for (const note of ['2026-11-05 见', '打 9123 4567', 'my daughter is Amy', 'Tanjong Katong Primary', '张三小学', '没什么']) {
      expect([note, introductionNeedNotePersonalDataPartV1(note) !== null]).toEqual([note, introductionNeedNoteHasPersonalDataV1(note)]);
    }
    expect(introductionNeedNotePersonalDataPartV1('上午 2026-11-05，电话 9123 4567')).toEqual({ kind: 'contact', index: 17, part: '9123 4567' });
    expect(introductionNeedNotePersonalDataPartV1('Tanjong Katong Primary')?.kind).toBe('school');
  });

  it('can point at money too, carrying the whole amount', () => {
    expect(twinPrechatTextViolationPartV0('大概 $500 吧', ['money'])).toEqual({ kind: 'money', part: '$500' });
    expect(twinPrechatTextViolationPartV0('预算不多', ['money'])).toEqual({ kind: 'money', part: '预算' });
    expect(twinPrechatTextViolationPartV0('预算不多', ['contact', 'address', 'link'])).toBeNull();
  });

  it('the phone says it for a question, a name and an answer, and keeps the old sentence when it cannot tell', () => {
    const form = { topic: 'local_services' as const, question: '哪里修手机靠谱', friendRefs: [], guestLabels: [' ', '老王', '加我的那位'] };
    expect(twinAskFormText(form, 'request.question')).toBe('哪里修手机靠谱');
    expect(twinAskFormText(form, 'request.guestLabels[1]')).toBe('加我的那位');
    expect(twinAskFormText(form, 'request.friendRefs')).toBeUndefined();
    expect(twinAskFormText(form, null)).toBeUndefined();
    expect(twinAskProblemWords('text_violation', 'request.question', form.question).zh).toBe('「手机」会被当成联系方式，换个说法再发。');
    expect(twinAskProblemWords('text_violation', 'body.guestLabels[0]', '加我的那位').zh).toBe('「加我」会被当成联系方式，换个说法再发。');
    expect(twinAskProblemWords('text_violation', 'reply.text', '问前台要电话').zh).toBe('「电话」会被当成联系方式，换个说法再发。');
    expect(twinAskProblemWords('text_violation', 'request.question', '没问题').zh).toBe('问题里不能有联系方式、链接、地址或孩子的名字，请改一下。');
    expect(twinAskProblemWords('text_violation', 'request.question').zh).toBe('问题里不能有联系方式、链接、地址或孩子的名字，请改一下。');
    expect(twinAskProblemWords('too_long', 'request.question', form.question).zh).toContain('最多');
  });

  it('the start form and the in-app answer pass the text they checked', () => {
    const start = read('src/screens/four-zone/TwinAskStartScreen.tsx');
    expect(start).toContain('setProblem(twinAskProblemWords(request.reasonCode, request.field, twinAskFormText(form, request.field)));');
    const detail = read('src/screens/four-zone/TwinAskDetailScreen.tsx');
    expect(detail).toContain('setProblem(twinAskProblemWords(reply.reasonCode, reply.field, text));');
  });

  it('帮我找人 says it for the question, the name, the introduction and the line, and keeps the old sentence when it cannot tell', () => {
    expect(twinFindProblemWords('text_violation', 'request.question', { question: '打 13800138000 找他' }).zh).toBe('「13800138000」会被当成联系方式，换个说法再发。');
    expect(twinFindProblemWords('text_violation', 'pick.person.label', { label: '加我微信的那位', note: '' }).zh).toBe('「加我」会被当成联系方式，换个说法再发。');
    expect(twinFindProblemWords('text_violation', 'pick.note', { label: '', note: '看 abc.com 就知道' }).zh).toBe('「abc.com」会被当成链接，换个说法再发。');
    expect(twinFindProblemWords('text_violation', 'consent.displayName', { displayName: '女儿叫王小美', line: '' }).zh).toBe('「女儿叫王小美」会被当成名字，换个说法再发。');
    expect(twinFindProblemWords('text_violation', 'consent.line', { displayName: '李师傅', line: '住在 3号楼' }).en).toBe('"3号楼" reads as an address. Say it another way and send it again.');
    expect(twinFindProblemWords('text_violation', 'consent.line', { line: '做了十年旧房翻新' })).toEqual(twinFindProblemWords('text_violation', 'consent.line'));
    expect(twinFindProblemWords('too_long', 'consent.line', { line: '住在 3号楼' })).toEqual(twinFindProblemWords('too_long', 'consent.line'));
  });

  it('the three 帮我找人 forms pass what was typed', () => {
    expect(read('src/screens/four-zone/TwinFindStartScreen.tsx')).toContain('twinFindProblemWords(request.reasonCode, request.field, { question })');
    expect(read('src/screens/four-zone/TwinFindDetailScreen.tsx')).toContain('twinFindProblemWords(decoded.reasonCode, decoded.field, { label: guestLabel, note })');
    expect(read('src/screens/four-zone/TwinFindIntroScreen.tsx')).toContain('twinFindProblemWords(decoded.reasonCode, decoded.field, { displayName, line })');
  });
});
