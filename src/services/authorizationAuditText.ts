/**
 * 权限与急停 → 授权历史 (C-85 #3 ①): each row said the raw words from the server (「grant · permission」, 「modify」, 「decision ·
 * allow」) and a UTC time (「2026-11-30 05:21」, local 13:21). It now says what happened in a sentence, in the page's
 * language, and the time in the phone's local time.
 */
import type { AuthorizationAuditEntry } from './authorizationApi';

export interface AuditText {
  en: string;
  zh: string;
}

type CapLabels = Readonly<Record<string, AuditText>>;

const DIMENSION_MODIFIED: Readonly<Record<string, AuditText>> = {
  tier: { zh: '切换了权限档', en: 'Changed the permission level' },
  limit: { zh: '修改了支付限额', en: 'Changed the payment limits' },
  permission: { zh: '修改了能力开关', en: 'Changed the ability switches' },
  model: { zh: '修改了模型设置', en: 'Changed the model settings' },
  voice: { zh: '修改了音色设置', en: 'Changed the voice settings' },
};

const A_CAPABILITY: AuditText = { zh: '一项能力', en: 'an ability' };

function quoted(label: AuditText): AuditText {
  return { zh: `「${label.zh}」`, en: `“${label.en}”` };
}

/** What a row says happened, as one sentence in each language. */
export function authorizationAuditText(entry: Pick<AuthorizationAuditEntry, 'action' | 'dimension' | 'capKey' | 'decisionResult'>, capLabels: CapLabels): AuditText {
  const cap = entry.capKey ? quoted(capLabels[entry.capKey] ?? A_CAPABILITY) : null;
  switch (entry.action) {
    case 'grant':
      return entry.dimension === 'limit'
        ? { zh: '创建时设好了支付限额', en: 'Payment limits set when it was created' }
        : { zh: '创建时授予了初始权限', en: 'Initial permissions given when it was created' };
    case 'revoke':
      return cap ? { zh: `收回了${cap.zh}`, en: `Turned off ${cap.en}` } : { zh: '收回了一项权限', en: 'Turned off a permission' };
    case 'decision': {
      const allowed = entry.decisionResult !== 'deny';
      if (cap) {
        return allowed ? { zh: `放行了${cap.zh}`, en: `Allowed ${cap.en}` } : { zh: `拒绝了${cap.zh}`, en: `Refused ${cap.en}` };
      }
      return allowed ? { zh: '放行了一次操作', en: 'Allowed an action' } : { zh: '拒绝了一次操作', en: 'Refused an action' };
    }
    default:
      return DIMENSION_MODIFIED[entry.dimension] ?? { zh: '修改了授权', en: 'Changed the authorization' };
  }
}

const two = (value: number) => String(value).padStart(2, '0');

/** 「2026-11-30 13:21」 in the phone's local time; empty for a date that cannot be read. */
export function authorizationAuditTime(createdAt: string | number | Date): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return '';
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}
