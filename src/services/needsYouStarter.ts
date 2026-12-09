/**
 * 需要你 for someone with nothing to decide yet (C-83 #5 ④ ⑦).
 *
 * - ④ A new account landed on 「待我处理 / 没有要你处理的事。」 and could not tell what to do next. While the list is empty,
 *   a 「先做这几件事」 card lists the first steps that are still open: make the twin, connect a computer, add a friend. A
 *   step shows only when its read says it is not done; one that is done or that could not be read is left out, and the
 *   card goes once all are done.
 * - ⑦ Offline, each read on the page failed on its own and the page said six times 「…加载失败，下拉重试。」 under the
 *   line at the top that already says there is no network. Offline they read as one line.
 */

export type NeedsYouStarterStep = 'twin' | 'computer' | 'friend';

export interface NeedsYouStarterInput {
  /** The twin home status (`DigitalTwinEveryoneHomeV1.status`), or null while not read. */
  twinStatus: string | null;
  /** Whether a computer is paired, or null while the computer read has no answer. */
  hasComputer: boolean | null;
  /** How many people are in the relationship book, or null while not read (or the book is not built in). */
  bookPeople: number | null;
}

export function needsYouStarterSteps(input: NeedsYouStarterInput): NeedsYouStarterStep[] {
  const steps: NeedsYouStarterStep[] = [];
  if (input.twinStatus === 'no_twin' || input.twinStatus === 'needs_agent_choice') steps.push('twin');
  if (input.hasComputer === false) steps.push('computer');
  if (input.bookPeople === 0) steps.push('friend');
  return steps;
}

export const NEEDS_YOU_STARTER_COPY = {
  title: { zh: '先做这几件事', en: 'A few things to start with' },
  twin: { zh: '做一个你的分身', en: 'Make your twin' },
  computer: { zh: '连接你的电脑', en: 'Connect your computer' },
  friend: { zh: '加一个朋友', en: 'Add a friend' },
} as const;

export type NeedsYouLoadProblem = 'desktop' | 'review' | 'leads' | 'plans' | 'asks' | 'twin';

/** The failure lines to show: offline, any number of failed reads is the one `offline` line. */
export function needsYouLoadProblems(failed: Readonly<Record<NeedsYouLoadProblem, boolean>>, offline: boolean): Array<NeedsYouLoadProblem | 'offline'> {
  const lines = (Object.keys(failed) as NeedsYouLoadProblem[]).filter((key) => failed[key]);
  if (offline && lines.length > 0) return ['offline'];
  return lines;
}

export const NEEDS_YOU_OFFLINE_LINE = { zh: '连上服务器以后，这一页会自己刷新。', en: 'This page refreshes by itself once the server can be reached again.' } as const;
