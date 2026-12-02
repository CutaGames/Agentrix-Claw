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

function permissionsOf(value: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  const permissions = value && typeof value === 'object' ? (value as { permissions?: unknown }).permissions : undefined;
  return permissions && typeof permissions === 'object' && !Array.isArray(permissions) ? (permissions as Record<string, unknown>) : null;
}

/**
 * QA-15 ① (12-01): turning an ability on and turning it off both read 「修改了能力开关」, so a loosening and a tightening
 * looked the same. A switch change carries the switches before and after; the row now names what was turned on or off.
 * Only switches that went from one true/false to the other count; anything else keeps the general sentence.
 */
function switchChangeText(entry: Pick<AuthorizationAuditEntry, 'oldValue' | 'newValue'>, capLabels: CapLabels): AuditText | null {
  const before = permissionsOf(entry.oldValue);
  const after = permissionsOf(entry.newValue);
  if (!before || !after) return null;
  const on: AuditText[] = [];
  const off: AuditText[] = [];
  for (const key of Object.keys(after).sort()) {
    const was = before[key] === true;
    const now = after[key] === true;
    if (was === now || typeof after[key] !== 'boolean') continue;
    (now ? on : off).push(quoted(capLabels[key] ?? A_CAPABILITY));
  }
  if (on.length === 0 && off.length === 0) return null;
  const join = (items: AuditText[], sep: { zh: string; en: string }) => ({ zh: items.map((i) => i.zh).join(sep.zh), en: items.map((i) => i.en).join(sep.en) });
  const parts: AuditText[] = [];
  if (on.length) {
    const names = join(on, { zh: '、', en: ', ' });
    parts.push({ zh: `打开了${names.zh}`, en: `Turned on ${names.en}` });
  }
  if (off.length) {
    const names = join(off, { zh: '、', en: ', ' });
    parts.push({ zh: `关掉了${names.zh}`, en: `Turned off ${names.en}` });
  }
  return join(parts, { zh: '；', en: '; ' });
}

const TIER_WORDS: Readonly<Record<string, AuditText>> = {
  readonly: { en: 'Read-only', zh: '只读观察' },
  semi_auto: { en: 'Semi-auto', zh: '半自主一键确认' },
  full_auto: { en: 'Full-auto (capped)', zh: '全自主限额内' },
  custom: { en: 'Custom (per-item overrides)', zh: '自定义（逐项覆盖）' },
};

/** QA-15 ③: the level that is on, in words above the three chips (custom lights none of them). */
export function currentTierWords(tier: string): AuditText {
  const words = TIER_WORDS[tier];
  return words ? { zh: `现在：${words.zh}`, en: `Now: ${words.en}` } : { zh: '现在的权限档读不出来。', en: 'The current level could not be read.' };
}

/** What a row says happened, as one sentence in each language. */
export function authorizationAuditText(
  entry: Pick<AuthorizationAuditEntry, 'action' | 'dimension' | 'capKey' | 'decisionResult'> & Partial<Pick<AuthorizationAuditEntry, 'oldValue' | 'newValue'>>,
  capLabels: CapLabels,
): AuditText {
  const cap = entry.capKey ? quoted(capLabels[entry.capKey] ?? A_CAPABILITY) : null;
  if (entry.action === 'modify' && entry.dimension === 'permission') {
    const named = switchChangeText({ oldValue: entry.oldValue ?? null, newValue: entry.newValue ?? null }, capLabels);
    if (named) return named;
  }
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
