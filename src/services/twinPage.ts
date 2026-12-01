/**
 * A page of the four-zone 分身 stack with what it needs to open (M-18): the page a notice opens, and (M-43) the page a
 * row of 待我处理 opens. No import, so the pure modules that name pages (serverNotifications.ts, twinWaiting.ts,
 * mattersPending.ts) can share it without pulling in the app's network code.
 *
 * `section` is the part of a long page that asks something of me: on a plan the 「还缺人？」 card (to bring someone, or to
 * say yes or not this time to someone brought) or the bookkeeping sheet that waits for my part (`money`), on a find the friend who agreed and waits for my nod. The page scrolls there
 * when it is given.
 */
export type TwinPage =
  | { screen: 'TwinHuddleDetail'; params: { id: string; section?: 'fill' | 'money' } }
  | { screen: 'TwinHuddleSeriesDetail'; params: { id: string } }
  | { screen: 'TwinHuddleFillInvite'; params: { personId: string } }
  | { screen: 'TwinAskDetail'; params: { id: string } }
  | { screen: 'TwinFindDetail'; params: { id: string; section?: 'offers' } }
  | { screen: 'TwinFindIntro'; params: { bridgeId: string } }
  // A5: a customer-first referral the client agreed to, waiting for my approval; the page is 转介, the id says which one.
  | { screen: 'TwinReferrals'; params: { id: string } };

/**
 * One string for the page, its section left out, to tell that a row of a list and a notice mean the same page: the page is
 * the screen and its one id, whatever name that id has in the params.
 */
export function twinPageKey(page: TwinPage): string {
  if (page.screen === 'TwinFindIntro') return `${page.screen}:${page.params.bridgeId}`;
  if (page.screen === 'TwinHuddleFillInvite') return `${page.screen}:${page.params.personId}`;
  return `${page.screen}:${page.params.id}`;
}
