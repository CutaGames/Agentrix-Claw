// O-33 (m154 debt3a): the cards under one chat message, moved verbatim from renderMessage in AgentChatScreen.tsx, in the
// same order and behind the same switches. Props carry the screen's own names, so the markup is unchanged.
import React, { type MutableRefObject } from 'react';
import { View } from 'react-native';
import { ConversationalCreateCard } from '../../../components/agent/ConversationalCreateCard';
import { SpendApprovalCard } from '../../../components/SpendApprovalCard';
import { AutomationProposalCard } from '../../../components/AutomationProposalCard';
import { ChatRiskLabels } from '../../../components/ChatRiskLabels';
import { MachineCompareCard } from '../../../components/agent/MachineCompareCard';
import { MACHINE_MARKET_MOBILE_ENABLED } from '../../../services/machineMarket';
import { MOBILE_PLAN_DECISION_ENABLED } from '../../../services/planDecision';
import { PlanDecisionCard } from '../../../components/PlanDecisionCard';
import type { Message } from './chatShared';

export function MessageCards({
  item,
  latestPlanMessageId,
  sessionIdRef,
  signedInUserId,
  handleSendRef,
}: {
  item: Message;
  latestPlanMessageId: string | null;
  sessionIdRef: MutableRefObject<string>;
  signedInUserId: string | null;
  handleSendRef: MutableRefObject<(overrideText?: string | any, overrideAttachments?: any[]) => Promise<void>>;
}) {
  return (
    <>
      {/* task 8.2 —— 会话式创作结果卡片（四态）：已开店🎉/追问/失败（R6.1/6.2/6.3/6.5） */}
      {item.conversationalCreate ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
          <ConversationalCreateCard
            result={item.conversationalCreate.result}
            kind={item.conversationalCreate.kind}
          />
        </View>
      ) : null}
      {item.riskLabels ? <ChatRiskLabels labels={item.riskLabels} testID={`chat-risk-labels-${item.id}`} /> : null}
      {MACHINE_MARKET_MOBILE_ENABLED && item.machineCompare ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
          <MachineCompareCard card={item.machineCompare} testID={`chat-machine-compare-${item.id}`} />
        </View>
      ) : null}
      {item.spendApprovals && item.spendApprovals.length > 0 ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 6, gap: 8 }}>
          {item.spendApprovals.map((approval) => (
            <SpendApprovalCard
              key={approval.approvalRef}
              approvalRef={approval.approvalRef}
              initial={approval}
              testID={`chat-spend-approval-${approval.approvalRef}`}
            />
          ))}
        </View>
      ) : null}
      {item.automationProposals && item.automationProposals.length > 0 ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 6, gap: 8 }}>
          {item.automationProposals.map((proposal) => (
            <AutomationProposalCard
              key={proposal.proposalRef}
              proposal={proposal}
              testID={`chat-automation-proposal-${proposal.proposalRef}`}
            />
          ))}
        </View>
      ) : null}
      {/* T-30 (release-1203 gaps #4): 「批准」「拒绝」 under the latest plan, only while the server says it is waiting. */}
      {MOBILE_PLAN_DECISION_ENABLED && item.id === latestPlanMessageId ? (
        <PlanDecisionCard sessionId={sessionIdRef.current} userId={signedInUserId} onApproved={() => void handleSendRef.current('approve', [])} />
      ) : null}
    </>
  );
}
