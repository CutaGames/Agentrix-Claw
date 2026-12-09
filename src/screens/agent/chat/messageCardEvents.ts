// O-33 (m154 debt3a): the stream events that put a card on the latest assistant answer, moved verbatim from
// handleStructuredStreamEvent in AgentChatScreen.tsx. Returns true when the event was one of these (handled here, the
// screen stops); false for everything else (the screen goes on to the end-of-turn handling, as before).
import type { Dispatch, SetStateAction } from 'react';
import type { StreamEvent } from '../../../../shared/stream-parser';
import { SPEND_APPROVAL_CARD_ENABLED, spendApprovalFromStreamEvent } from '../../../services/spendApproval';
import { collectAutomationProposal } from '../../../services/automationProposal';
import { extractConversationalCreate } from '../../../../shared/types/conversational-create';
import type { Message } from './chatShared';

export function applyCardStreamEvent(event: StreamEvent, setMessages: Dispatch<SetStateAction<Message[]>>): boolean {
  // M0（D22）：竞猜类（LSM）已下线。lsm_* 工具结果不再渲染成可下单卡片，直接忽略。
  if (event.type === 'tool_result' && typeof (event as any).toolName === 'string'
      && (event as any).toolName.startsWith('lsm_')) {
    return true;
  }

  // E1 / E2 第 4 片：自动化提议挂到最近的助手气泡下面显示确认卡；开关关、解不出、重复的都不加。
  if (event.type === 'automation_proposal') {
    setMessages((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].role === 'assistant') {
          const proposals = collectAutomationProposal(prev[i].automationProposals ?? [], event);
          if (!proposals) return prev;
          const next = [...prev];
          next[i] = { ...prev[i], automationProposals: proposals };
          return next;
        }
      }
      return prev;
    });
    return true;
  }

  // D2：带 approvalRef 的 approval_required 是付款批准，挂到最近的助手气泡下面显示批准卡。
  // 普通的工具批准（没有 approvalRef）照旧不在手机对话里处理。
  if (event.type === 'approval_required') {
    const spendEvent = SPEND_APPROVAL_CARD_ENABLED ? spendApprovalFromStreamEvent(event) : null;
    if (spendEvent) {
      const entry = { approvalRef: spendEvent.approvalRef, spend: spendEvent.spend, expiresAt: spendEvent.expiresAt };
      setMessages((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].role === 'assistant') {
            const existing = prev[i].spendApprovals ?? [];
            if (existing.some((a) => a.approvalRef === entry.approvalRef)) return prev;
            const next = [...prev];
            next[i] = { ...prev[i], spendApprovals: [...existing, entry] };
            return next;
          }
        }
        return prev;
      });
    }
    return true;
  }

  // task 8.2（R6.1/6.6）：create_shop/create_place 工具结果 → 经单一来源解析为 4-state
  // ConversationalCreateResult，挂到最近的助手气泡（与 lsm/agg 卡片同一渲染层）。两条
  // chat 路径均以同一 tool_result envelope 透出，故渲染一致。
  if (event.type === 'tool_result' && typeof (event as any).toolName === 'string') {
    const parsed = extractConversationalCreate({
      toolCalls: [{ name: (event as any).toolName, output: (event as any).result }],
    });
    if (parsed) {
      setMessages((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].role === 'assistant') {
            const next = [...prev];
            next[i] = { ...prev[i], conversationalCreate: parsed };
            return next;
          }
        }
        return prev;
      });
      return true;
    }
  }
  return false;
}
