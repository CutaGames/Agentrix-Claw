/**
 * QA-7 (12-01, qa-android b41-guest-huddle / b42-relink): 「换链接」 made the old link stop working at once, with no
 * question first. If the old one was already sent, one slip and the friend can no longer open it. The three pages that
 * hand a friend without the App a link (约个时间, 问遍身边人, 帮我找人) now ask first, the way 「取消这次商量」 does.
 * Words only; each page puts them in its own Alert.
 */
type Words = { zh: string; en: string };

export function twinRelinkConfirmWords(name: string | null | undefined): { title: Words; body: Words; keep: Words; go: Words } {
  const who = typeof name === 'string' ? name.trim() : '';
  return {
    title: who ? { zh: `给${who}换一条新链接？`, en: `Make a new link for ${who}?` } : { zh: '换一条新链接？', en: 'Make a new link?' },
    body: { zh: '换了以后，之前发出去的链接就打不开了。', en: 'After this, the link you sent before stops working.' },
    keep: { zh: '先不换', en: 'Keep the old one' },
    go: { zh: '换链接', en: 'New link' },
  };
}
