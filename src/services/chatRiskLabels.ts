/**
 * Two small labels under an assistant reply (L8 1b): A3 "已隐去 N 条" (`meta{kind:'context_withheld'}`) and
 * A4 "已锁定 / 已收紧" (`meta{kind:'risk_label'}`). Both come from the server's chat stream, are read with the contract
 * decoders, and show nothing when the decoder refuses them. The server sends them only while its switches are on.
 */
import {
  decodeContextWithheldMetaV1,
  type ContextWithheldMetaV1,
} from '../../shared/types/context-data-class';
import {
  decodeOwnerLockdownRiskLabelMetaV1,
  ownerLockdownHeldScopeV1,
  type OwnerLockdownRiskLabelMetaV1,
  type OwnerLockdownTriggerV1,
} from '../../shared/types/owner-lockdown';

export interface ChatRiskLabels {
  riskLabel?: OwnerLockdownRiskLabelMetaV1;
  contextWithheld?: ContextWithheldMetaV1;
}

/** A structured stream meta that is one of the two labels (read by kind; the decoders still decide what shows). */
export function isChatLabelMetaKind(meta: unknown): boolean {
  const kind = (meta as { kind?: unknown } | null)?.kind;
  return kind === 'context_withheld' || kind === 'risk_label';
}

/**
 * release-1203 gaps (T-20): put the labels on THIS turn's assistant bubble (`turnId`), never on an earlier one. When the
 * bubble is not in the list yet, nothing changes and `attached` is false: the caller keeps the labels and puts them on
 * once the bubble is there. Text arriving before or after, and the final text, keep them (they are a separate field).
 */
export function withTurnRiskLabels<M extends { id: string; role: string; riskLabels?: ChatRiskLabels }>(
  messages: readonly M[],
  turnId: string | null,
  labels: ChatRiskLabels,
): { messages: M[]; attached: boolean } {
  if (!turnId) return { messages: messages as M[], attached: false };
  const index = messages.findIndex((message) => message.id === turnId && message.role === 'assistant');
  if (index < 0) return { messages: messages as M[], attached: false };
  const next = [...messages];
  next[index] = { ...messages[index], riskLabels: { ...(messages[index].riskLabels ?? {}), ...labels } };
  return { messages: next, attached: true };
}

/** The labels in one stream meta, or null when it is neither label. */
export function readChatRiskLabels(meta: unknown): ChatRiskLabels | null {
  const risk = decodeOwnerLockdownRiskLabelMetaV1(meta);
  if (risk.ok) return { riskLabel: risk.value };
  const withheld = decodeContextWithheldMetaV1(meta);
  if (withheld.ok) return { contextWithheld: withheld.value };
  return null;
}

const REASON_TEXT: Readonly<Record<OwnerLockdownTriggerV1, string>> = {
  owner_lockdown: '你开了锁定模式',
  restricted_data: '本轮带有受限数据',
  external_content: '本轮读到了外部内容',
};

export function describeRiskLabel(label: OwnerLockdownRiskLabelMetaV1): string {
  const reasons = label.reasons.map((reason) => REASON_TEXT[reason]).join('、');
  const head = label.level === 'locked' ? '已锁定' : '已收紧';
  // Outside content alone: web look-ups keep running (coord 10-27), only outward actions pause.
  if (ownerLockdownHeldScopeV1(label.reasons) === 'outward_actions') {
    return `${head}：对外动作（发消息、付款、操作电脑、跑命令）本轮先停（${reasons}）`;
  }
  return `${head}：对外动作（联网、发消息、付款、操作电脑）本轮不会执行（${reasons}）`;
}

export function describeContextWithheld(meta: ContextWithheldMetaV1): string {
  // L8-13 item 3: one item is 「它的」, more are 「它们的」 (same as the web).
  return `已隐去 ${meta.count} 条：${meta.count === 1 ? '它的' : '它们的'}数据级别不允许交给这次用的模型`;
}
