/**
 * W-19 (D-37, C-86 #11): an account that already has an Agent (made on the Web, or on another phone) skips 诞生你的 AI
 * and 第一句话 when it signs in on a new phone. Only a cloud instance counted before (`externalFacts.hasInstance`), so an
 * account whose Agent was made on the Web was asked to give birth to another one.
 *
 * `GET /agent-accounts?page=1&limit=1` lists the person's own Agents. Any failure reads as "none": the first run then
 * goes as it did before (主线必达).
 */
import { apiFetch } from '../../services/api';

/** The list answer, with or without the server's `{ success, data }` wrapper around it. */
export function ownsAgentFromList(body: unknown): boolean {
  for (let level = body, depth = 0; level && typeof level === 'object' && depth < 2; depth += 1) {
    const { data, pagination } = level as { data?: unknown; pagination?: { total?: unknown } };
    if (typeof pagination?.total === 'number' && pagination.total > 0) return true;
    if (Array.isArray(data)) return data.length > 0;
    level = data as typeof body;
  }
  return false;
}

export async function fetchOwnsAgent(): Promise<boolean> {
  try {
    return ownsAgentFromList(await apiFetch<unknown>('/agent-accounts?page=1&limit=1'));
  } catch {
    return false;
  }
}
