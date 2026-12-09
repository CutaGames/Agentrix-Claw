// O-33 (m154 debt3a): 选模型面板 of the chat, moved verbatim from AgentChatScreen.tsx (props carry the screen's names).
import React from 'react';
import { ModelCatalogSheet, type ModelCatalogEntry } from '../../../components/common/ModelCatalogSheet';
import { useI18n } from '../../../stores/i18nStore';
import type { ModelOption } from '../../../stores/settingsStore';
import type { OpenClawInstance } from '../../../stores/authStore';
import { switchInstanceModel } from '../../../services/openclaw.service';
import { getLocalModelLabel, isLocalOnlyModelId } from './chatModels';

export function ChatModelPicker({
  showModelPicker,
  setShowModelPicker,
  effectiveModelId,
  modelListLine,
  availableModels,
  setSelectedModel,
  setResolvedModelLabel,
  instanceId,
  activeInstance,
  updateInstance,
}: {
  showModelPicker: boolean;
  setShowModelPicker: (visible: boolean) => void;
  effectiveModelId: string | null | undefined;
  modelListLine: { zh: string; en: string } | null;
  availableModels: ModelOption[];
  setSelectedModel: (modelId: string) => void;
  setResolvedModelLabel: (label: string | null) => void;
  instanceId: string;
  activeInstance: OpenClawInstance | null;
  updateInstance: (instanceId: string, update: Partial<OpenClawInstance>) => void;
}) {
  const { t } = useI18n();
  return (
    <ModelCatalogSheet
      visible={showModelPicker}
      onClose={() => setShowModelPicker(false)}
      activeModelId={effectiveModelId}
      subtitle={modelListLine ? t(modelListLine) : t({ en: 'Syncs this agent engine. Permissions override this selection.', zh: '会同步当前智能体引擎；若权限里设置了专属模型，则专属模型优先。' })}
      models={availableModels.map<ModelCatalogEntry>((m) => ({
        id: m.id,
        label: m.label,
        provider: m.provider,
        icon: m.icon,
        badge: m.badge,
        selectionId: m.selectionId,
        tier: m.costTier === 'free' || m.costTier === 'free_trial'
          ? (isLocalOnlyModelId(m.id) ? 'local' : 'free')
          : (m.costTier === 'enterprise' ? 'enterprise' : 'pro'),
      }))}
      onSelect={async (m) => {
        const isLocalTargetModel = isLocalOnlyModelId(m.id);
        setSelectedModel(m.id);
        setResolvedModelLabel(isLocalTargetModel ? getLocalModelLabel(m.id) : m.label);
        setShowModelPicker(false);
        if (instanceId && !isLocalTargetModel) {
          updateInstance(instanceId, {
            capabilities: {
              ...(activeInstance?.capabilities || {}),
              activeModel: m.id,
              ...(m.selectionId ? { activeSelectionId: m.selectionId } : {}),
              modelPinned: true,
            },
            resolvedModel: m.id,
            resolvedModelLabel: m.label,
          });
          try { await switchInstanceModel(instanceId, m.id, m.selectionId); } catch {}
        }
      }}
    />
  );
}
