/**
 * 身份凭证 on the phone (L5 backend 9 option B, mobile): the credential the platform signs onto the Agent's DID, shown
 * read-only on the passport screen. Off unless the build sets `EXPO_PUBLIC_SOUL_CORE_IDENTITY_VC_ENABLED=1`; the server
 * answers 404 while `SOUL_CORE_IDENTITY_VC_ENABLED` is off (and to anyone but the owner), and then nothing shows.
 *
 * `GET /agent-accounts/:id/identity-credential` → `{ success, data: { did, credential, verified } }`, decoded with the
 * shared contract (shared/types/agent-identity-credential.ts, the same decoder as the Web): type AgentIdentityCredential,
 * subject id equals the DID, ownerVerified true, issuedOn a day; anything else is unreadable. Issuing stays on the Web.
 * No React Native import: the transport and token are injected (TwinIdentityCredential.tsx binds them).
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { parseApiErrorBodyV1 } from '../../shared/types/api-error';
import { needsStepUp } from './stepUp';
import {
  agentIdentityCredentialPathV1,
  decodeIdentityCredentialStateV1,
  type IdentityCredentialStateV1,
} from '../../shared/types/agent-identity-credential';

export {
  decodeIdentityCredentialV1,
  decodeIdentityCredentialStateV1 as decodeIdentityCredentialState,
  type IdentityCredentialStateV1,
  type IdentityCredentialSubjectV1,
  type IdentityCredentialV1,
} from '../../shared/types/agent-identity-credential';

type Copy = { zh: string; en: string };

export function identityCredentialEnabled(value: unknown): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const IDENTITY_CREDENTIAL_ENABLED = identityCredentialEnabled(process.env.EXPO_PUBLIC_SOUL_CORE_IDENTITY_VC_ENABLED);

const SAFE_ID = /^[0-9a-zA-Z_-]{8,80}$/;

export const identityCredentialPath = agentIdentityCredentialPathV1;

export type IdentityCredentialRead =
  | { kind: 'ready'; state: IdentityCredentialStateV1 }
  /** 404: the server switch is off, or the Agent is not the caller's (the same answer). Nothing shows. */
  | { kind: 'hidden' }
  /** Nobody is signed in on this phone: nothing is requested. */
  | { kind: 'signed_out' }
  | { kind: 'unreadable' };

export interface MobileIdentityCredentialClientV0 {
  read(agentAccountId: string): Promise<IdentityCredentialRead>;
}

export function createMobileIdentityCredentialClient(deps: {
  transport: HttpTransportV1;
  baseUrl: string;
  token: () => string | null | undefined;
}): MobileIdentityCredentialClientV0 {
  const base = deps.baseUrl.replace(/\/+$/, '');
  return {
    async read(agentAccountId) {
      if (!SAFE_ID.test(agentAccountId)) return { kind: 'unreadable' };
      const token = deps.token();
      if (!token) return { kind: 'signed_out' };
      let response: HttpResponseV1;
      try {
        response = await deps.transport.request({
          method: 'GET',
          path: `${base}${identityCredentialPath(agentAccountId)}`,
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        });
      } catch {
        return { kind: 'unreadable' };
      }
      if (response.status === 404) return { kind: 'hidden' };
      if (response.status !== 200) return { kind: 'unreadable' };
      const state = decodeIdentityCredentialStateV1(response.body);
      return state ? { kind: 'ready', state } : { kind: 'unreadable' };
    },
  };
}

// ── T-21 (R13): issue, present, revoke on the phone ─────────────────────────────────────

export type IdentityCredentialActionFailureV1 =
  | 'no_wallet'
  | 'revoked'
  | 'not_active'
  | 'issuer_unavailable'
  | 'step_up_required'
  | 'step_up_cancelled'
  | 'step_up_again'
  | 'already_revoked'
  | 'not_found'
  | 'unavailable'
  | 'unreadable'
  | 'no_session';

/** What the owner hands to someone else: the credential and the issuer addresses it must verify against. */
export interface IdentityCredentialPresentationV1 {
  did: string;
  credential: IdentityCredentialV1Shape;
  issuerKeyHistory: Array<{ version: string; address: string }>;
  howToVerify: string;
}
type IdentityCredentialV1Shape = NonNullable<IdentityCredentialStateV1['credential']>;

const ISSUER_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function failureOfAction(status: number, body: unknown): IdentityCredentialActionFailureV1 {
  if (needsStepUp(status, body)) return 'step_up_required';
  const { code } = parseApiErrorBodyV1(body);
  if (status === 404) return 'not_found';
  if (status === 400) return 'no_wallet';
  if (status === 409 && code === 'did_revoked') return 'revoked';
  if (status === 409 && code === 'did_already_revoked') return 'already_revoked';
  if (status === 409 && code === 'agent_not_active') return 'not_active';
  if (status === 503 && code === 'identity_issuer_unavailable') return 'issuer_unavailable';
  return 'unavailable';
}

export type IdentityCredentialIssueOutcomeV1 = { ok: true; presentation: IdentityCredentialPresentationV1 } | { ok: false; failure: IdentityCredentialActionFailureV1 };

/**
 * `POST …/identity-credential`: issues it the first time, and answers the same credential every later time (created=false),
 * with the issuer's published addresses. So it is also how the phone gets what to present. A revoked DID gets none (409).
 */
export async function issueIdentityCredentialV1(deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined }, agentAccountId: string): Promise<IdentityCredentialIssueOutcomeV1> {
  if (!SAFE_ID.test(agentAccountId)) return { ok: false, failure: 'not_found' };
  const token = deps.token();
  if (!token) return { ok: false, failure: 'no_session' };
  let response: HttpResponseV1;
  try {
    response = await deps.transport.request({
      method: 'POST',
      path: `${deps.baseUrl.replace(/\/+$/, '')}${identityCredentialPath(agentAccountId)}`,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
      body: {},
    });
  } catch {
    return { ok: false, failure: 'unavailable' };
  }
  if (response.status !== 200 && response.status !== 201) return { ok: false, failure: failureOfAction(response.status, response.body) };
  const body = response.body as Record<string, unknown> | null;
  const data = body && typeof body === 'object' && body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : body;
  const state = decodeIdentityCredentialStateV1({ success: true, data: { did: data?.did, credential: data?.credential, verified: data?.verified } });
  const keys = Array.isArray(data?.issuerKeyHistory)
    ? (data!.issuerKeyHistory as unknown[]).filter((k): k is { version: string; address: string } => !!k && typeof k === 'object' && typeof (k as any).version === 'string' && typeof (k as any).address === 'string' && ISSUER_ADDRESS.test((k as any).address))
    : [];
  if (!state || !state.did || !state.credential || keys.length === 0) return { ok: false, failure: 'unreadable' };
  return {
    ok: true,
    presentation: {
      did: state.did,
      credential: state.credential,
      issuerKeyHistory: keys.map((k) => ({ version: k.version, address: k.address })),
      howToVerify: typeof data?.howToVerify === 'string' ? data.howToVerify.slice(0, 1000) : '',
    },
  };
}

/** The text the share sheet sends: plain lines, then the credential JSON. Nothing about the owner beyond the credential itself. */
export function identityCredentialShareText(p: IdentityCredentialPresentationV1): string {
  return [
    'Agentrix 身份凭证 / Agentrix identity credential',
    `DID: ${p.did}`,
    `签发地址 / Issuer addresses: ${p.issuerKeyHistory.map((k) => `${k.address} (${k.version})`).join(', ')}`,
    '验证：用上面的签发地址离线验签；不用登录 Agentrix。 / Verify offline against the issuer addresses above; no Agentrix sign-in needed.',
    p.howToVerify,
    '',
    JSON.stringify(p.credential, null, 2),
    '',
  ].join('\n');
}

export type IdentityCredentialRevokeOutcomeV1 = { ok: true; revokedAt: string } | { ok: false; failure: IdentityCredentialActionFailureV1 };

/**
 * `POST …/did/revoke` (one way). The server asks for a recent sign-in (403 STEP_UP_REQUIRED): `confirmStepUp` opens the
 * sheet, then the same request is sent once more; asked again → stop. A DID already revoked reads as done-before.
 */
export async function revokeIdentityDidV1(
  deps: { transport: HttpTransportV1; baseUrl: string; token: () => string | null | undefined },
  agentAccountId: string,
  confirmStepUp: () => Promise<boolean>,
): Promise<IdentityCredentialRevokeOutcomeV1> {
  if (!SAFE_ID.test(agentAccountId)) return { ok: false, failure: 'not_found' };
  const send = async (): Promise<IdentityCredentialRevokeOutcomeV1> => {
    const token = deps.token();
    if (!token) return { ok: false, failure: 'no_session' };
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method: 'POST',
        path: `${deps.baseUrl.replace(/\/+$/, '')}/agent-accounts/${encodeURIComponent(agentAccountId)}/did/revoke`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        body: { reason: 'other' },
      });
    } catch {
      return { ok: false, failure: 'unavailable' };
    }
    if (response.status !== 200 && response.status !== 201) return { ok: false, failure: failureOfAction(response.status, response.body) };
    const body = response.body as Record<string, unknown> | null;
    const data = body && typeof body === 'object' && body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : body;
    return typeof data?.revokedAt === 'string' ? { ok: true, revokedAt: data.revokedAt } : { ok: false, failure: 'unreadable' };
  };
  const first = await send();
  if (first.ok === true || first.failure !== 'step_up_required') return first;
  let confirmed = false;
  try {
    confirmed = await confirmStepUp();
  } catch {
    confirmed = false;
  }
  if (!confirmed) return { ok: false, failure: 'step_up_cancelled' };
  const second = await send();
  if (second.ok === false && second.failure === 'step_up_required') return { ok: false, failure: 'step_up_again' };
  return second;
}

export const IDENTITY_CREDENTIAL_ACTION_COPY = {
  issue: { zh: '签发身份凭证', en: 'Issue identity credential' },
  issuing: { zh: '正在签发…', en: 'Issuing…' },
  present: { zh: '出示给别人验证', en: 'Show to someone to verify' },
  revoke: { zh: '撤销', en: 'Revoke' },
  revokeTitle: { zh: '撤销这只 Agent 的 DID？', en: "Revoke this Agent's DID?" },
  // The server revokes the wallet address, so every Agent on the same address loses its credential too (say so).
  revokeBody: {
    zh: '撤销以后，它的身份凭证不再通过验证，也不能再签发；用同一个钱包地址的其他 Agent 也一样。这一步不能撤回。',
    en: 'After this its identity credential no longer verifies and none can be issued again; the same goes for every other Agent on the same wallet address. This cannot be undone.',
  },
  revokeConfirm: { zh: '确认撤销', en: 'Revoke' },
  cancel: { zh: '取消', en: 'Cancel' },
  revoked: { zh: '已撤销。', en: 'Revoked.' },
  stepUpTitle: { zh: '确认撤销身份', en: 'Confirm the revocation' },
  stepUpWhy: { zh: '撤销以后不能撤回。', en: 'A revocation cannot be undone.' },
} as const;

export const IDENTITY_CREDENTIAL_ACTION_FAILURE_COPY: Readonly<Record<IdentityCredentialActionFailureV1, Copy>> = {
  no_wallet: { zh: '这只 Agent 还没有钱包，先建钱包。', en: 'This Agent has no wallet yet; create one first.' },
  revoked: { zh: '这个 DID 已撤销，不能再签发或出示。', en: 'This DID is revoked; nothing can be issued or shown.' },
  not_active: { zh: '这只 Agent 停用了，先恢复它。', en: 'This Agent is paused; resume it first.' },
  issuer_unavailable: { zh: '平台签发钥匙暂时用不了，没有签发。', en: 'The platform signing key is unavailable; nothing was issued.' },
  step_up_required: { zh: '要再确认一次是你本人。', en: 'Confirm it is you first.' },
  step_up_cancelled: { zh: '没有确认身份，什么都没变。', en: 'Identity not confirmed; nothing changed.' },
  step_up_again: { zh: '还是需要确认是你本人。请重新登录后再试。', en: 'Your identity still needs confirming. Sign in again and retry.' },
  already_revoked: { zh: '这个 DID 之前已经撤销了。', en: 'This DID was already revoked.' },
  not_found: { zh: '这只 Agent 现在不能这样做。', en: 'This cannot be done for this Agent right now.' },
  unavailable: { zh: '没有成功，什么都没变。请稍后再试。', en: 'That did not work and nothing changed. Try again later.' },
  unreadable: { zh: '读不懂服务器的回答，请重新读取。', en: 'The answer could not be read. Read again.' },
  no_session: { zh: '请先登录。', en: 'Sign in first.' },
};

// ── What the passport screen shows ──────────────────────────────────────────────────────

export type IdentityCredentialSignature = 'checks_out' | 'does_not_check_out';

export interface IdentityCredentialView {
  headline: Copy;
  /** Only for an issued credential: whether its signature checks out against the platform's published address. */
  signature: IdentityCredentialSignature | null;
  /** The Agent's DID, when it has one. */
  did: string | null;
  notes: Copy[];
}

export const IDENTITY_CREDENTIAL_SIGNATURE_COPY: Readonly<Record<IdentityCredentialSignature, Copy>> = {
  checks_out: { zh: '验签通过', en: 'Signature checks out' },
  does_not_check_out: { zh: '验签没通过，先别拿去用', en: 'Signature does not check out; do not use it' },
};

/** Same wording as the Web panel: it is about who asked, not an ID check. */
export const IDENTITY_CREDENTIAL_OWNER_VERIFIED_MEANS: Copy = {
  zh: '「主人已验证」是指签发时是你本人登录后来要的，不是实名认证。',
  en: '"Owner verified" means you asked for it while signed in. It is not an ID check.',
};

/** A read as the passport screen shows it; `null` shows nothing (server switch off, not yours, signed out). */
/**
 * fix7 F-7: in a build with the wallet card (`EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED=1`) the card right above can make the
 * wallet, so a missing wallet says 「先在上面建钱包」; without it, the web as before.
 */
export const IDENTITY_CREDENTIAL_NO_WALLET_NOTE = {
  web: { zh: '先在网页上创建或绑定钱包。', en: 'Create or link a wallet on the Web first.' },
  walletCardAbove: { zh: '先在上面建钱包。', en: 'Create the wallet above first.' },
} as const;

export function identityCredentialView(read: IdentityCredentialRead | 'loading', walletCardAbove = false): IdentityCredentialView | null {
  if (read === 'loading') return { headline: { zh: '正在读取身份凭证…', en: 'Reading the identity credential…' }, signature: null, did: null, notes: [] };
  if (read.kind === 'hidden' || read.kind === 'signed_out') return null;
  if (read.kind === 'unreadable') {
    return { headline: { zh: '身份凭证暂时读不到，请稍后再看。', en: 'The identity credential cannot be read right now.' }, signature: null, did: null, notes: [] };
  }
  const { did, credential, verified, revoked } = read.state;
  if (did !== null && revoked) {
    // L8 B7: the owner revoked this DID; the credential no longer counts.
    return {
      headline: { zh: `已吊销 · ${revoked.revokedAt.slice(0, 10)}`, en: `Revoked · ${revoked.revokedAt.slice(0, 10)}` },
      signature: null,
      did,
      notes: [{ zh: '这个 DID 不再有效，身份凭证也不再通过验证。', en: 'This DID is no longer valid and its identity credential no longer verifies.' }],
    };
  }
  if (did === null) {
    return {
      headline: { zh: '这只 Agent 还没有钱包，所以没有 DID，也没有身份凭证。', en: 'This Agent has no wallet yet, so it has no DID and no identity credential.' },
      signature: null,
      did: null,
      notes: [walletCardAbove ? IDENTITY_CREDENTIAL_NO_WALLET_NOTE.walletCardAbove : IDENTITY_CREDENTIAL_NO_WALLET_NOTE.web],
    };
  }
  if (!credential) {
    return {
      headline: { zh: '还没签发', en: 'Not issued yet' },
      signature: null,
      did,
      notes: [
        {
          zh: '点下面的「签发身份凭证」，或者在网页的元神控制台里签发：平台会用签发钥匙给这只 Agent 的 DID 签一张身份凭证，写明公开编号和「主人已验证」。',
          en: 'Tap Issue identity credential below, or issue it in the Soul Core console on the Web: the platform signing key signs an identity credential onto this Agent\u2019s DID, with its public ID and "owner verified".',
        },
        IDENTITY_CREDENTIAL_OWNER_VERIFIED_MEANS,
      ],
    };
  }
  const subject = credential.credentialSubject;
  return {
    headline: { zh: `已签发 · ${subject.issuedOn}`, en: `Issued · ${subject.issuedOn}` },
    signature: verified ? 'checks_out' : 'does_not_check_out',
    did,
    notes: [
      { zh: `公开编号 ${subject.agentRef} · 护照号 ${subject.passportNumber}`, en: `Public ID ${subject.agentRef} · Passport ${subject.passportNumber}` },
      IDENTITY_CREDENTIAL_OWNER_VERIFIED_MEANS,
      { zh: '任何人可凭这张凭证和平台公开的签发地址离线验签；点「出示给别人验证」把它发给对方。', en: 'Anyone can verify it offline against the platform\u2019s published signing address; tap Show to someone to verify to send it.' },
    ],
  };
}
