import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { fetchTwinEveryoneHome } from '../../services/twinEveryone';
import { twinEveryoneTwin } from '../../services/twinEveryoneEdit';
import { TWIN_EVERYONE_QUERY_KEY } from '../../services/twinEveryonePages';
import { fetchTwinLeads, twinLeadsQueryKey, type MobileTwinLead } from '../../services/twinLeads';
import { isSafeTwinAgentId } from '../../services/twinStatus';

const NO_LEADS: MobileTwinLead[] = [];

/**
 * The contacts Visitors left (services/twinLeads), read once for the twin home's 本周 line, 需要你 → 待我处理 and the
 * page itself, so an answer given on the page shows in all three. They belong to the one-tap twin's Agent when there is
 * one (as on the Web home), else to the signed-in Agent, so nothing is read before the twin home has answered.
 */
export function useTwinLeads() {
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const sessionAgentId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';
  const everyone = useQuery({ queryKey: TWIN_EVERYONE_QUERY_KEY, queryFn: () => fetchTwinEveryoneHome(), enabled: signedIn, retry: 0, staleTime: 30_000 });
  const twin = twinEveryoneTwin(everyone.data?.kind === 'ready' ? everyone.data.home : null);
  const agentId = !signedIn || everyone.isLoading ? '' : (twin?.agentAccountId ?? sessionAgentId);
  const read = useQuery({
    queryKey: twinLeadsQueryKey(agentId),
    queryFn: () => fetchTwinLeads(agentId),
    enabled: signedIn && isSafeTwinAgentId(agentId),
    retry: 0,
    staleTime: 30_000,
  });
  const leads = read.data?.kind === 'ready' ? read.data.data.leads : NO_LEADS;
  return { agentId, twin, read, leads, loading: everyone.isLoading || read.isLoading };
}
