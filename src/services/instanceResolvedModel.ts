/**
 * The model the server settles on for an Agent (its pinned model, its Agent account's choice, the owner's default
 * provider, then the instance's own) comes only with `/auth/me`. A record straight from provisioning carries none, so
 * until a restart the chat page showed, and sent, the phone's own default (Claude Haiku 4.5) where the server would
 * run the platform's (GPT-5.6 Terra), three-end-1121 N-14.
 */
import { apiFetch } from './api';
import { useAuthStore, type OpenClawInstance } from '../stores/authStore';

export type ResolvedModelFields = Required<Pick<OpenClawInstance, 'resolvedModel' | 'resolvedModelLabel'>>
  & Pick<OpenClawInstance, 'resolvedProvider' | 'hasCustomProvider' | 'agentAccountId'>;

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

/** What `/auth/me` says about one instance's model, or null when it does not list that instance or names no model. */
export function resolvedModelFromMe(me: unknown, instanceId: string): ResolvedModelFields | null {
  const rows = (me as { openClawInstances?: unknown } | null | undefined)?.openClawInstances;
  if (!Array.isArray(rows)) return null;
  const row = rows.find((item) => item?.id === instanceId);
  const resolvedModel = text(row?.resolvedModel);
  if (!resolvedModel) return null;
  return {
    resolvedModel,
    resolvedModelLabel: text(row.resolvedModelLabel) ?? resolvedModel,
    resolvedProvider: text(row.resolvedProvider),
    hasCustomProvider: typeof row.hasCustomProvider === 'boolean' ? row.hasCustomProvider : undefined,
    agentAccountId: text(row.agentAccountId),
  };
}

/**
 * For an Agent just made and added: reads `/auth/me` and gives that instance the model the server settled on, as the
 * next start would. Which instance is active stays as it is, and a failed read leaves everything as it was.
 */
export async function refreshResolvedModel(instanceId: string): Promise<void> {
  let me: unknown;
  try {
    me = await apiFetch('/auth/me');
  } catch {
    return;
  }
  const fields = resolvedModelFromMe(me, instanceId);
  if (!fields) return;
  const { user, activeInstance } = useAuthStore.getState();
  const instances = user?.openClawInstances;
  if (!user || !instances?.some((instance) => instance.id === instanceId)) return;
  const settle = (instance: OpenClawInstance): OpenClawInstance => ({
    ...instance,
    resolvedModel: fields.resolvedModel,
    resolvedModelLabel: fields.resolvedModelLabel,
    resolvedProvider: fields.resolvedProvider ?? instance.resolvedProvider,
    hasCustomProvider: fields.hasCustomProvider ?? instance.hasCustomProvider,
    agentAccountId: instance.agentAccountId ?? fields.agentAccountId,
  });
  useAuthStore.setState({
    user: { ...user, openClawInstances: instances.map((instance) => (instance.id === instanceId ? settle(instance) : instance)) },
    activeInstance: activeInstance?.id === instanceId ? settle(activeInstance) : activeInstance,
  });
}
