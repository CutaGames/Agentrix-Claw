// O-33 (m154 debt3a): what the pieces of the chat screen (AgentChatScreen.tsx and the files next to this one) share:
// the message shape and the two haptic taps. Moved verbatim from AgentChatScreen.tsx.
import * as Haptics from 'expo-haptics';
import type { useI18n } from '../../../stores/i18nStore';
import type { UploadedChatAttachment } from '../../../services/api';
import type { ChatRiskLabels as ChatRiskLabelsData } from '../../../services/chatRiskLabels';
import type { SpendApprovalSummaryV0 } from '../../../../shared/types/spend-budget';
import type { MachineCompareCardV1 } from '../../../../shared/types/machine-market';
import type { AutomationProposalV0 } from '../../../../shared/types/agent-automation';
import type { ParsedConversationalCreate } from '../../../../shared/types/conversational-create';

export type TranslateFn = ReturnType<typeof useI18n>['t'];

export async function runSelectionHaptic() {
  if (typeof Haptics.selectionAsync !== 'function') return;
  try {
    await Haptics.selectionAsync();
  } catch {}
}

export async function runImpactHaptic(style: Haptics.ImpactFeedbackStyle) {
  if (typeof Haptics.impactAsync !== 'function') return;
  try {
    await Haptics.impactAsync(style);
  } catch {}
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: UploadedChatAttachment[];
  streaming?: boolean;
  error?: boolean;
  createdAt: number;
  thoughts?: string[]; // Added for Thought Chain UI
  /**
   * task 8.2 —— 对话内「会话式创作（create_shop/create_place）」结果卡片
   * （已开店🎉 + 分享链接 / 追问缺失槽位 / 可读失败理由）。
   */
  conversationalCreate?: ParsedConversationalCreate;
  /** D2：这一轮里要主人批准的付款（按 approvalRef 去重）；卡片自己去读服务端记录。 */
  spendApprovals?: Array<{ approvalRef: string; spend: SpendApprovalSummaryV0; expiresAt: string }>;
  /** E1 / E2 第 4 片：这一轮里 Agent 提议的自动化（按 proposalRef 去重），主人确认了才建。 */
  automationProposals?: AutomationProposalV0[];
  /** L8 1b A3 / A4：服务端 meta 里的「已隐去 N 条」和「已锁定 / 已收紧」。 */
  riskLabels?: ChatRiskLabelsData;
  /** Machine economy stage 1: the compare card after `machine_market_compare` (meta `machine_compare`). */
  machineCompare?: MachineCompareCardV1;
}
