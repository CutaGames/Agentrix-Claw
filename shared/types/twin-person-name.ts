/**
 * 句子里要提到某个人时放什么（M-36）。服务器给的名字是昵称，或者名片正对外公开时上面的名字；都没有是空串。空的时候用这句自己的说法：
 * 各语言不同，在句子里的位置不同，说法也不同（「一位朋友约你吃饭」，但是「对方就看不到这条回答了」），所以每一处自己给。
 * 拼进句子的名字一律先经过这里，不要直接用 `${...Name}`。
 */
export interface TwinPersonWordsV0 {
  en: string;
  zh: string;
}

export function twinPersonNameV0(name: string | null | undefined, fallback: TwinPersonWordsV0): TwinPersonWordsV0 {
  const named = typeof name === 'string' ? name.trim() : '';
  return named ? { en: named, zh: named } : fallback;
}

/** 句首最常用的那个：「一位朋友约你吃饭」「A friend invited you: Meal」。 */
export const TWIN_PERSON_A_FRIEND_V0: TwinPersonWordsV0 = Object.freeze({ en: 'A friend', zh: '一位朋友' });

/** 句中指回刚才那个人，而且句子里只有这一个「对方」时：「对方就看不到这条回答了」「They will no longer see it」。 */
export const TWIN_PERSON_THEY_V0: TwinPersonWordsV0 = Object.freeze({ en: 'They', zh: '对方' });
