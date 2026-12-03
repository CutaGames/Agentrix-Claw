/**
 * T-30 on the phone (release-1203 gaps #4): 「批准」「拒绝」 under a Plan-mode plan in 伙伴, the same server routes the
 * desktop's plan card uses (`/agent-intelligence/plan/:sessionId`, `…/approve`, `…/reject`; every one checks the session
 * is the caller's and answers 404 otherwise). The buttons show only while the server says this session's plan is
 * `awaiting_approval`; nothing is guessed from the text. Approving moves the plan to `executing` and the chat sends
 * 「approve」, like the desktop; whatever the plan then asks of the computer still goes through the server's
 * remote-change switch and the computer's own approval (DESK-7), so this adds no new way to run anything.
 *
 * Off unless EXPO_PUBLIC_MOBILE_PLAN_DECISION=1. No React Native import: the fetcher is injected.
 */
import { apiFetch } from './api';

export function planDecisionEnabled(value: unknown): boolean {
  return value === '1';
}
// Read as a literal member expression so the Expo build inlines it.
export const MOBILE_PLAN_DECISION_ENABLED = planDecisionEnabled(process.env.EXPO_PUBLIC_MOBILE_PLAN_DECISION);

export const PLAN_DECISION_PATH = (sessionId: string) => `/agent-intelligence/plan/${encodeURIComponent(sessionId)}`;

export type PlanDecisionState =
  /** The server has a plan for this session waiting for the owner. */
  | { status: 'awaiting'; planId: string; goal: string }
  /** No plan, or not waiting any more (approved, rejected, running, done). */
  | { status: 'none' }
  /** The session is not this owner's, or the route is off (404). */
  | { status: 'closed' };

type Fetcher = <T>(path: string, options?: RequestInit) => Promise<T>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const statusOf = (error: unknown): number | undefined => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
};

export function readPlanDecisionBody(body: unknown): PlanDecisionState {
  const plan = isRecord(body) && isRecord(body.plan) ? body.plan : null;
  if (!plan || plan.status !== 'awaiting_approval' || typeof plan.id !== 'string' || !plan.id) return { status: 'none' };
  return { status: 'awaiting', planId: plan.id, goal: typeof plan.goal === 'string' ? plan.goal : '' };
}

export async function readPlanDecision(sessionId: string, fetcher: Fetcher = apiFetch): Promise<PlanDecisionState> {
  if (!sessionId) return { status: 'none' };
  try {
    return readPlanDecisionBody(await fetcher<unknown>(PLAN_DECISION_PATH(sessionId)));
  } catch (error) {
    if (statusOf(error) === 404 || statusOf(error) === 403) return { status: 'closed' };
    throw error;
  }
}

export type PlanDecisionOutcome = 'approved' | 'rejected' | 'gone';

/**
 * Approve or reject this session's waiting plan. `gone`: the server had no plan waiting any more (already decided on
 * another screen, or expired); nothing was changed and the chat must not send 「approve」.
 */
export async function decidePlan(sessionId: string, decision: 'approve' | 'reject', fetcher: Fetcher = apiFetch): Promise<PlanDecisionOutcome> {
  const body = await fetcher<unknown>(`${PLAN_DECISION_PATH(sessionId)}/${decision}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // No feedback text: the server keeps none of it (rejectPlan ignores it) and an English line had no place here.
    body: JSON.stringify({}),
  });
  const plan = isRecord(body) && isRecord(body.plan) ? body.plan : null;
  if (!plan) return 'gone';
  if (decision === 'approve') return plan.status === 'executing' || plan.status === 'approved' ? 'approved' : 'gone';
  return plan.status === 'rejected' ? 'rejected' : 'gone';
}

export const PLAN_DECISION_COPY = {
  heading: { zh: '这个计划等你批准', en: 'This plan is waiting for you' },
  body: {
    zh: '批准以后 Agent 按计划一步步做。要在电脑上跑命令、改文件的步骤，还要那台电脑允许远程改动，并在电脑上再确认一次。',
    en: 'Once approved the Agent works through the plan. Steps that run commands or change files on a computer also need that computer to allow remote changes, and a confirmation there.',
  },
  approve: { zh: '批准', en: 'Approve' },
  reject: { zh: '拒绝', en: 'Reject' },
  confirmTitle: { zh: '批准这个计划？', en: 'Approve this plan?' },
  confirmBody: { zh: 'Agent 会开始按计划做。', en: 'The Agent will start on the plan.' },
  cancel: { zh: '取消', en: 'Cancel' },
  approved: { zh: '已批准，Agent 开始按计划做。', en: 'Approved. The Agent is starting on the plan.' },
  rejected: { zh: '已拒绝，这个计划不会执行。', en: 'Rejected. This plan will not run.' },
  gone: { zh: '这个计划已经处理过了，什么都没改。', en: 'This plan was already handled. Nothing changed.' },
  failed: { zh: '没成，请稍后再试。', en: 'That did not work. Try again later.' },
  goal: { zh: '计划要做的：', en: 'The plan: ' },
  /** Screen-reader name while a button spins (iOS otherwise reads the system's English 「In progress」). */
  working: { zh: '正在处理', en: 'Working' },
} as const;

/** The approve confirm: the fixed words, then the goal of the plan the server says is waiting (one line). */
export function planConfirmBody(t: (words: { zh: string; en: string }) => string, goal: string): string {
  const line = goal.replace(/\s+/g, ' ').trim().slice(0, 120);
  return line ? `${t(PLAN_DECISION_COPY.confirmBody)}\n${t(PLAN_DECISION_COPY.goal)}${line}` : t(PLAN_DECISION_COPY.confirmBody);
}
