// O-33 (m154 debt3a): which models run on this phone and what they are called, and how much chat history fits a local
// model; moved verbatim from AgentChatScreen.tsx.
import { MobileLocalInferenceService } from '../../../services/mobileLocalInference.service';
import { ON_DEVICE_MODEL_IDS } from '../../../services/serverModelList';
import type { LocalTurnExecutionDecision } from '../../../services/mobileLocalMultimodalRouting.service';
import type { TranslateFn } from './chatShared';

// One on-device list with the pickers' kept copy (serverModelList.ts), so both agree on what runs on the phone.
export const LOCAL_ONLY_MODEL_IDS = new Set([MobileLocalInferenceService.modelId, ...ON_DEVICE_MODEL_IDS]);

// ── Token budget estimation for local context management ──
const LOCAL_CONTEXT_WINDOW = 4096;
const LOCAL_RESPONSE_RESERVE = 2048; // n_predict default
const LOCAL_SYSTEM_PROMPT_ESTIMATE = 400; // tokens for enriched system prompt (capped at 600 chars ≈ 150 tokens + safety margin)

/** Rough token estimate: ~2 chars/token for mixed CJK/Latin text */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 2);
}

/** Trim history to fit within token budget, keeping most recent messages */
export function trimHistoryToTokenBudget(
  history: Array<{ role: string; content: string }>,
  userMessageTokens: number,
): Array<{ role: string; content: string }> {
  const budget = LOCAL_CONTEXT_WINDOW - LOCAL_RESPONSE_RESERVE - LOCAL_SYSTEM_PROMPT_ESTIMATE - userMessageTokens;
  if (budget <= 0) return [];

  const result: Array<{ role: string; content: string }> = [];
  let used = 0;

  // Walk from newest to oldest, accumulate until budget exceeded
  for (let i = history.length - 1; i >= 0; i--) {
    const tokens = estimateTokens(history[i].content);
    if (used + tokens > budget) break;
    result.unshift(history[i]);
    used += tokens;
  }

  return result;
}

export function isLocalOnlyModelId(modelId?: string | null) {
  return !!modelId && LOCAL_ONLY_MODEL_IDS.has(modelId);
}

export function getLocalModelLabel(modelId: string) {
  switch (modelId) {
    case 'qwen3.5-omni-light':
      return 'Qwen 3.5 Omni Light (Local)';
    case 'qwen2.5-omni-3b':
      return 'Qwen 2.5 Omni 3B (Local)';
    case 'gemma-4-4b':
      return 'Gemma 4 E4B (Local)';
    case 'gemma-nano-2b-local':
      return 'Gemma Nano 2B (Local)';
    case 'gemma-nano-2b':
      return 'Gemma Nano 2B (Local)';
    case 'gemma-4-2b':
    default:
      return 'Gemma 4 E2B (Local)';
  }
}

export function formatLocalTurnBlockedMessage({
  t,
  modelLabel,
  decision,
}: {
  t: TranslateFn;
  modelLabel: string;
  decision: Extract<LocalTurnExecutionDecision, { mode: 'blocked' }>;
}) {
  const attachmentName = decision.attachment?.originalName || t({ en: 'This attachment', zh: '这个附件' });

  switch (decision.reason) {
    case 'runtime-unavailable':
    case 'text-generation-unavailable':
      return t({
        en: `${modelLabel} is selected, but on-device inference is not ready on this device. Agentrix will not silently fall back to the cloud. Finish the local runtime/package setup or switch to a cloud model manually.`,
        zh: `当前已选 ${modelLabel}，但这台设备上的端侧推理还没有就绪。Agentrix 不会再偷偷回退到云端。请先确认本地运行时和模型包已准备好，或手动切换到云端模型。`,
      });
    case 'projector-required':
      return t({
        en: `${modelLabel} is still text-only on this device. Image turns need the multimodal projector add-on, and Agentrix will block them instead of auto-switching to the cloud. Open Local AI Models and finish the full package download first.`,
        zh: `当前设备上的 ${modelLabel} 仍是纯文本模式。要看图片，得先把这个模型的看图组件下载完整；在那之前带图片的消息不会发出，也不会自动改用云端。请先到「本机模型」页下载完整包。`,
      });
    case 'audio-input-unavailable':
      return t({
        en: `${modelLabel} does not expose on-device audio file input yet. This turn was blocked instead of falling back to the cloud. Use text input for the local model, or switch models manually.`,
        zh: `当前 ${modelLabel} 还没有暴露端侧音频文件输入能力。本轮已被拦截，不会再自动回退到云端。请改用文本输入，或手动切换模型。`,
      });
    case 'audio-format-unsupported':
      return t({
        en: `${modelLabel} currently accepts local wav/mp3 audio files only. ${attachmentName} will not auto-fallback to the cloud. Re-upload it as wav/mp3, or switch models manually.`,
        zh: `当前 ${modelLabel} 仅接受本地 wav/mp3 音频文件。${attachmentName} 不会自动回退到云端。请改传 wav/mp3，或手动切换模型。`,
      });
    case 'attachment-not-local':
      return t({
        en: `${attachmentName} is missing a device-local file path, so ${modelLabel} cannot read it. Agentrix will not silently send it to the cloud. Re-attach the original local file, or switch models manually.`,
        zh: `${attachmentName} 缺少设备本地文件路径，${modelLabel} 无法读取，Agentrix 也不会再偷偷发到云端。请重新选择原始本地文件，或手动切换模型。`,
      });
    case 'attachment-unsupported':
      return t({
        en: `${modelLabel} currently supports short text plus supported local image/audio inputs. ${attachmentName} cannot run on-device and will not auto-fallback to the cloud. Switch to a cloud model for this turn.`,
        zh: `${modelLabel} 当前只支持简短文本，以及受支持的本地图片和音频输入。${attachmentName} 这类内容暂不支持端侧处理，也不会自动回退到云端。请切到云端模型后再发送。`,
      });
    case 'complex-turn':
    default:
      return t({
        en: `${modelLabel} is limited to short on-device turns. Long prompts, code/tool orchestration, and complex tasks are blocked instead of auto-falling back to the cloud. Switch to a cloud model to continue this request.`,
        zh: `${modelLabel} 目前只处理简短端侧轮次。长文本、代码或工具编排、复杂任务都会被直接拦截，不再自动回退到云端。请切换到云端模型后再继续这次请求。`,
      });
  }
}
