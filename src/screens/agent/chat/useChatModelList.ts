// O-33 (m154 debt3a): the server's model list and this Agent's own model, moved verbatim from AgentChatScreen.tsx.
// The screen keeps the state and calls this hook where the effect was, so it runs in the same order as before.
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { SUPPORTED_MODELS, type LocalAiStatus, type ModelOption } from '../../../stores/settingsStore';
import type { OpenClawInstance } from '../../../stores/authStore';
import { modelsWhenServerListEmpty, modelsWhileServerUnreachable, rememberServerModels } from '../../../services/serverModelList';
import { apiFetch } from '../../../services/api';
import { getLocalModelLabel } from './chatModels';

export function useChatModelList({
  instanceId,
  activeInstance,
  isLocalModelSelected,
  selectedModelId,
  localAiModelId,
  localAiStatus,
  setAvailableModels,
  setModelListLine,
  setResolvedModelLabel,
  setAgentPreferredModel,
  setAgentVoiceId,
  localAgentContextRef,
}: {
  instanceId: string;
  activeInstance: OpenClawInstance | null;
  isLocalModelSelected: boolean;
  selectedModelId: string;
  localAiModelId: string;
  localAiStatus: LocalAiStatus;
  setAvailableModels: Dispatch<SetStateAction<ModelOption[]>>;
  setModelListLine: Dispatch<SetStateAction<{ zh: string; en: string } | null>>;
  setResolvedModelLabel: Dispatch<SetStateAction<string | null>>;
  setAgentPreferredModel: Dispatch<SetStateAction<string | null>>;
  setAgentVoiceId: Dispatch<SetStateAction<string | null>>;
  localAgentContextRef: MutableRefObject<string>;
}) {
  useEffect(() => {
    setAgentPreferredModel(null);
    setAgentVoiceId(null);
    setResolvedModelLabel(
      isLocalModelSelected
        ? getLocalModelLabel(selectedModelId)
        : activeInstance?.resolvedModelLabel || null,
    );
    (async () => {
      try {
        const models = await apiFetch<Array<{ id: string; label: string; provider: string; providerId: string; costTier: string; billingType?: ModelOption['billingType']; positioning?: string; isDefault?: boolean; selectionId?: string }>>('/ai-providers/available-models');
        if (Array.isArray(models) && models.length > 0) {
          const cloudModels: ModelOption[] = models.map((m) => ({
            id: m.id,
            label: m.label,
            provider: m.provider,
            icon: m.isDefault ? '🤖' : '💎',
            availability: 'available' as const,
            costTier: m.costTier,
            selectionId: m.selectionId,
            billingType: m.billingType || 'platform',
            providerName: m.provider,
          }));
          // Always prepend local model if downloaded and ready
          if (localAiStatus === 'ready') {
            const localEntry: ModelOption = {
              id: localAiModelId,
              label: `${getLocalModelLabel(localAiModelId)} (端侧)`,
              provider: 'On-device',
              icon: '📱',
              badge: 'Local',
              availability: 'available',
              costTier: 'free',
            };
            setAvailableModels([localEntry, ...cloudModels.filter(m => m.id !== localAiModelId)]);
          } else {
            setAvailableModels(cloudModels);
          }
          rememberServerModels(cloudModels);
          setModelListLine(null);
        } else if (Array.isArray(models)) {
          // The server answered with no cloud model: on-device only, said so, not the kept copy (m154 fix review #3).
          const empty = modelsWhenServerListEmpty(SUPPORTED_MODELS);
          setAvailableModels(empty.models);
          setModelListLine(empty.line);
        }
      } catch {
        const fallback = modelsWhileServerUnreachable(SUPPORTED_MODELS);
        setAvailableModels(fallback.models);
        setModelListLine(fallback.line);
      }
      // Load per-agent preferred model from the bound agent account
      try {
        const agentAccountId = activeInstance?.metadata?.agentAccountId || activeInstance?.agentAccountId;
        if (agentAccountId) {
          const { getUnifiedAgent } = await import('../../../services/unifiedAgent');
          const agent = await getUnifiedAgent(activeInstance!.id);
          const agentMetadata = (agent as any)?.metadata;
          if (agent.defaultModel) {
            setAgentPreferredModel(agent.defaultModel);
          }
          if (agentMetadata?.voice_id) {
            setAgentVoiceId(agentMetadata.voice_id);
          }
          // Build enriched context for local model system prompt
          const contextParts: string[] = [];
          if (agent.personality) {
            contextParts.push(`Personality: ${agent.personality}`);
          }
          if (agent.description) {
            contextParts.push(`Description: ${agent.description}`);
          }
          if (agent.systemPrompt) {
            contextParts.push(`Instructions: ${agent.systemPrompt}`);
          }
          // Fetch installed skills
          try {
            const { getInstanceSkills } = await import('../../../services/openclaw.service');
            const skills = await getInstanceSkills(activeInstance!.id);
            const enabledSkills = (skills || []).filter((s) => s.enabled);
            if (enabledSkills.length > 0) {
              contextParts.push(`Installed skills: ${enabledSkills.map((s) => s.name).join(', ')}`);
            }
          } catch {}
          // Fetch recent agent memories
          try {
            const { recallMemories } = await import('../../../services/memorySlot.api');
            const memories = await recallMemories({ agentId: activeInstance!.id, limit: 5, scopes: ['agent', 'user'] });
            if (memories?.length > 0) {
              const memSummary = memories.map((m) => `[${m.key}]: ${typeof m.value === 'string' ? m.value.slice(0, 200) : JSON.stringify(m.value).slice(0, 200)}`).join('\n');
              contextParts.push(`Memories:\n${memSummary}`);
            }
          } catch {}
          localAgentContextRef.current = contextParts.join('\n');
        }
      } catch {}
    })();
  }, [
    instanceId,
    activeInstance?.id,
    activeInstance?.metadata?.agentAccountId,
    activeInstance?.resolvedModelLabel,
    isLocalModelSelected,
    localAiModelId,
    localAiStatus,
    selectedModelId,
  ]);
}
