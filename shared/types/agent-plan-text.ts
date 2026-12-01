/**
 * 桌-40 (C-65 第 4 条): the plan a model writes into its answer in Plan mode.
 *
 * The backend (AgentIntelligenceService.parsePlanFromResponse) only recognised a plan inside a ```json fence; models
 * often wrote the bare object, so no plan card came up and the person saw a screen of JSON. The desktop showed that
 * JSON as text. Both now use this one rule: the first JSON object in the answer, fenced or not, with a non-empty
 * string `goal` and an array `steps`. The backend makes the plan from it; the desktop hides that span from the
 * answer, because the plan card shows it.
 *
 * No I/O, no dependencies; safe in the backend and in the desktop page.
 */

export interface AgentPlanTextMatchV1 {
  /** The parsed object (goal and steps checked, nothing else). */
  plan: { goal: string; reasoning?: unknown; steps: unknown[] } & Record<string, unknown>;
  /** Where the plan is in the text, including its ```json fence when it had one. */
  start: number;
  end: number;
  /** The object sat alone inside a ``` / ```json fence. */
  fenced: boolean;
}

const MAX_SCAN = 200_000;

function isPlanObject(value: unknown): value is AgentPlanTextMatchV1["plan"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return typeof record.goal === "string" && record.goal.trim().length > 0 && Array.isArray(record.steps);
}

/** End index (exclusive) of the balanced JSON object starting at `open`, or -1. Strings and escapes are respected. */
function objectEnd(text: string, open: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** Widen a match to its surrounding ```json … ``` (or ``` … ```) fence, when it sits alone inside one. */
function withFence(text: string, start: number, end: number): { start: number; end: number; fenced: boolean } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const open = /```(?:json)?[ \t]*\r?\n?[ \t]*$/i.exec(before);
  const close = /^[ \t]*\r?\n?[ \t]*```/.exec(after);
  if (open && close) return { start: open.index, end: end + close[0].length, fenced: true };
  return { start, end, fenced: false };
}

export function findAgentPlanInTextV1(text: string): AgentPlanTextMatchV1 | null {
  if (typeof text !== "string" || !text) return null;
  const limit = Math.min(text.length, MAX_SCAN);
  for (let open = text.indexOf("{"); open !== -1 && open < limit; open = text.indexOf("{", open + 1)) {
    const end = objectEnd(text, open);
    if (end === -1) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.slice(open, end));
    } catch {
      continue;
    }
    if (isPlanObject(parsed)) {
      const span = withFence(text, open, end);
      return { plan: parsed, start: span.start, end: span.end, fenced: span.fenced };
    }
    // A JSON object that is not a plan: skip past it, a plan is not nested inside another object.
    open = end - 1;
  }
  return null;
}

/**
 * The answer with the plan taken out (what the desktop shows next to the plan card). Only the plan whose goal is
 * `goal` (the session's plan, the one the card shows) is taken out, so a plan-shaped answer with no card stays.
 */
export function stripAgentPlanFromTextV1(text: string, goal: string): { text: string; hadPlan: boolean } {
  const match = findAgentPlanInTextV1(text);
  if (!match || !goal || match.plan.goal.trim() !== goal.trim()) return { text, hadPlan: false };
  const rest = `${text.slice(0, match.start)}${text.slice(match.end)}`.replace(/\n{3,}/g, "\n\n").trim();
  return { text: rest, hadPlan: true };
}
