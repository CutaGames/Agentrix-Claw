/**
 * Who can be picked in 约个时间, 每周固定, 问遍身边人 and 帮我找人, said the same way in each (M-24, C-32). The server lists
 * the people given a tier by their email or Agent passport, and a tier can only be given once their Agent has sent a
 * request: on the phone under Agent 护照 → 别人的 Agent 发来的请求, on the web under 设置 → 隐私. People who swapped cards
 * are in 关系簿, which is kept apart and cannot be picked from yet, so none of these words call the tiered people 关系簿.
 */
export type TwinPickVerb = 'plan' | 'weekly' | 'ask' | 'find';
type Words = { en: string; zh: string };

export const TWIN_NO_ONE_TO_PICK_LEAD: Readonly<Record<TwinPickVerb, Words>> = {
  plan: { en: 'No one to invite yet.', zh: '还没有能约的人。' },
  weekly: { en: "No one to invite yet, so this can't be sent.", zh: '还没有能约的人，这一项现在发不出去。' },
  ask: { en: 'No one to ask yet.', zh: '还没有能问的人。' },
  find: { en: "No one to ask yet, so this can't be sent.", zh: '还没有能托的朋友，这一项现在发不出去。' },
};

/** Where a tier is given: on this phone when the build shows other people's requests, otherwise on the web. */
export function twinTierPlaceWords(requestsOnPhone: boolean): Words {
  return requestsOnPhone
    ? { en: "Agent passport → Requests from other people's Agents", zh: '「Agent 护照 → 别人的 Agent 发来的请求」' }
    : { en: "Settings → Privacy → Requests from other people's Agents on the web", zh: '网页「设置 → 隐私 → 别人的 Agent 发来的请求」' };
}

export function twinNoOneToPickWords(verb: TwinPickVerb, requestsOnPhone: boolean): { lead: Words; who: Words } {
  const place = twinTierPlaceWords(requestsOnPhone);
  return {
    lead: TWIN_NO_ONE_TO_PICK_LEAD[verb],
    who: {
      en: `Two kinds of people can be picked: friends you invited by link, once they agree; and people you have given a tier: once someone's Agent has sent you a request, give them one under ${place.en}. People in your relationship book from swapping cards can't be picked yet.`,
      zh: `能选的有两种人：用邀请链接加的朋友，对方同意以后就能选；还有你分过档的人：对方的 Agent 给你发来请求后，在${place.zh}里给他分档。交换名片记进关系簿的人暂时选不了。`,
    },
  };
}

/**
 * C-86 #3 (FR-3): the server names each person the D-74 way (nickname, else the name on their public card) and never sends
 * an email, so someone with neither comes as ''. The pickers say so in the reader's language, numbered when there are more
 * than one, so two of them can still be told apart.
 */
export const TWIN_UNNAMED_FRIEND_WORDS: Words = { en: 'Friend with no name set', zh: '没设名字的朋友' };

export function twinFriendPickLabels<T extends { label: string }>(friends: readonly T[], t: (words: Words) => string): T[] {
  const unnamed = friends.filter((friend) => !friend.label.trim()).length;
  let seen = 0;
  return friends.map((friend) => {
    if (friend.label.trim()) return friend;
    seen += 1;
    const words = t(TWIN_UNNAMED_FRIEND_WORDS);
    return { ...friend, label: unnamed > 1 ? `${words} ${seen}` : words };
  });
}

/**
 * FR-8: the same words on a page that lists the people of a plan, a weekly plan, a question or a find (`people`, each with a
 * string `label`): a friend added by invite link with no name at all comes as ''. Any other view is returned as it is.
 */
export function twinViewPeopleNamed<V>(view: V, t: (words: Words) => string): V {
  if (!view || typeof view !== 'object') return view;
  const people = (view as { people?: unknown }).people;
  if (!Array.isArray(people) || !people.every((person) => !!person && typeof (person as { label?: unknown }).label === 'string')) return view;
  return { ...view, people: twinFriendPickLabels(people as { label: string }[], t) };
}

export const TWIN_ADD_BY_NAME_WORDS: Words = { en: 'Friends not on Agentrix can be added by name below.', zh: '没注册的朋友可以在下面填称呼。' };
export const TWIN_GIVE_TIER_WORDS: Words = { en: 'Give a tier', zh: '去分档' };
/** In place of 「去分档」 while no one's Agent has sent a request: there is no one to give a tier to yet. */
export const TWIN_NO_REQUESTS_YET_WORDS: Words = {
  en: "No one's Agent has sent you a request yet, so there is no one to give a tier to.",
  zh: '还没有人的 Agent 给你发过请求，所以现在没有能分档的人。',
};
