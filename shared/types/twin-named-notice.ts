import { twinPrechatTextViolationsV0 } from './twin-prechat';

export interface TwinNoticeWordsV0 {
  zh: string;
  en: string;
}

/**
 * M-36：站内通知带上对方的名字（昵称或公开名片上的名字）。这些通知原来只用固定句，带名字以后多出来的只有这个名字，
 * 所以整句还得过 `twinPrechatTextViolationsV0`。名字里有链接、联系方式、金额、地址的，或者没有名字，都用原来不带名字的那句。
 */
export function twinNamedNoticeV0(name: string | null | undefined, named: (name: string) => TwinNoticeWordsV0, plain: TwinNoticeWordsV0): TwinNoticeWordsV0 {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) return plain;
  const words = named(trimmed);
  return twinPrechatTextViolationsV0(words.zh).length || twinPrechatTextViolationsV0(words.en).length ? plain : words;
}
