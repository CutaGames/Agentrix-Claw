/**
 * Agentrix Shared Types — barrel.
 * 跨端唯一类型源入口。
 *
 * 2026-05-10 fix: `pet.ts` 保留了一个旧版本的 `PET_PRESENCE_TOPICS`
 * (2 keys)，而 `pet-presence.ts` 是 canonical 版 (10 keys, camelCase keys)。
 * 使用显式 re-export 让 canonical 版本覆盖，同时保留 `pet.ts` 其它类型。
 */
export * from './agentrix-presence';
export * from './authority';
export * from './authority-grant';
export * from './identity-ownership';
export * from './device-lifecycle';
export * from './device-signing-credential';
export * from './shell-revocation-journal';
export * from './agent-attribution';
export * from './soul-core';
export * from './soul-core-aggregate';
export * from './soul-core-continuity';
export * from './soul-core-assurance';
export * from './soul-core-embedded';
export * from './task-proof';
export * from './action-runtime';
export * from './action-trust-handoff';
export * from './trust-core-revocation';
export * from './trust-core-projection';
export * from './shell-session-binding';
export * from './backend-core-telemetry';
export * from './release-provenance';
export * from './soul-shell';
export * from './telemetry';
export * from './risk-funding';
export * from './soul-core-l1';

// pet.ts: export everything EXCEPT the duplicates covered by pet-presence.ts
export type {
  // 如需新增从 pet.ts 独有的导出，可在此处追加
} from './pet';
export {
  // intentionally empty — the duplicates `PET_PRESENCE_TOPICS` / `PetPresenceTopic`
  // are sourced from `pet-presence.ts` only.
} from './pet';

// Canonical exports for the richer pet-presence schema
export * from './pet-presence';
export * from './pet-skin-variant';
export * from './tier-routing';
export * from './computer-use';
export * from './world-engine';
export * from './world-engine-api';
// Sprint Post-launch P-3 (2026-05-24) — IdeBridge two-way protocol.
// See docs/agentrix-positioning-2026-05.zh-CN.md §7 P3.
export * from './ide-bridge';
export * from './agent-economy';
export * from './agent-economy-fixtures';
export * from './agent-portability';
export * from './agent-portability-archive-v2';
export * from './agent-portability-experience-v2';
export * from './agent-portability-fixtures';
export * from './agent-portability-continuity';
export * from './llm-model-selection';
export * from './llm-model-presentation';
export * from './digital-twin';
export * from './digital-twin-interview';
export * from './digital-twin-intake';
export * from './digital-twin-answer';
export * from './digital-twin-stop';
export * from './digital-twin-consent';
export * from './digital-twin-public';
export * from './digital-twin-body';
export * from './digital-twin-lead';
export * from './digital-twin-content';
export * from './digital-twin-facet-approval';
export * from './agent-passport';
// BYO Subscription Providers V1 (2026-09-15) — provider authorization flow wire contract.
export * from './byo-provider-auth';
// Growth funnel event contract v7 (2026-09-17, marketing-growth-automation-v1 / T4-04) - tool-agnostic events + metadata whitelist.
export * from './growth-events';
// Machine economy stage 1 block A (2026-12-05) - machine market contract: offers, compare, link rule.
export * from './machine-market';
// Machine economy stage 1 block C (2026-12-05) - company and data-centre suppliers: apply, domain check, review, listings.
export * from './machine-supplier';
