/**
 * T-21 (R13): issue, present and revoke the identity credential on the phone (identityCredential.ts).
 */
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import { identityCredentialShareText, issueIdentityCredentialV1, revokeIdentityDidV1 } from '../identityCredential';

const AGENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DID = 'did:pkh:eip155:97:0x2bee00000000000000000000000000000002b8f3';
const ISSUER = '0x1550e70000000000000000000000000000000001';
const credential = {
  '@context': ['https://www.w3.org/2018/credentials/v1'],
  type: ['VerifiableCredential', 'AgentIdentityCredential'],
  issuer: `did:pkh:eip155:97:${ISSUER}`,
  issuanceDate: '2026-10-03T12:00:00.000Z',
  credentialSubject: { id: DID, kind: 'identity', agentRef: 'agx_agent_0001', passportNumber: 'AGX-0001-ABCD', ownerVerified: true, ownerVerification: 'signed_in_owner', issuedOn: '2026-10-03' },
  proof: { type: 'EcdsaSecp256k1Signature2019', jws: 'eyJhbGciOiJFUzI1NksifQ..c2ln', verificationMethod: `did:pkh:eip155:97:${ISSUER}#controller` },
};

function deps(answers: HttpResponseV1[], token: string | null = 'tok') {
  const seen: HttpRequestV1[] = [];
  const transport: HttpTransportV1 = { request: jest.fn(async (req) => (seen.push(req), answers.shift() ?? { status: 500, headers: {}, body: null })) };
  return { d: { transport, baseUrl: 'https://api.example.test/api', token: () => token }, seen };
}
const res = (status: number, body: unknown): HttpResponseV1 => ({ status, headers: {}, body });
const issued = res(200, { success: true, data: { did: DID, created: true, verified: true, credential, issuerKeyHistory: [{ version: 'v1', address: ISSUER }], howToVerify: 'verifyMessage(...)' } });

describe('identity credential actions (T-21)', () => {
  it('issue: POST the credential route with the owner token; the answer carries what to present', async () => {
    const { d, seen } = deps([issued]);
    const out = await issueIdentityCredentialV1(d, AGENT);
    expect(seen[0]).toMatchObject({ method: 'POST', path: `https://api.example.test/api/agent-accounts/${AGENT}/identity-credential` });
    expect(out).toMatchObject({ ok: true, presentation: { did: DID, issuerKeyHistory: [{ version: 'v1', address: ISSUER }] } });
    const text = identityCredentialShareText((out as any).presentation);
    expect(text).toContain(DID);
    expect(text).toContain(ISSUER);
    expect(text).toContain('AGX-0001-ABCD');
    expect(text).not.toMatch(/Bearer|tok\b/);
  });

  it('issue refusals: no wallet, revoked, paused, no key, not yours, broken answer, signed out', async () => {
    const cases: Array<[HttpResponseV1, string]> = [
      [res(400, { message: 'AGENT_HAS_NO_WALLET' }), 'no_wallet'],
      [res(409, { code: 'did_revoked' }), 'revoked'],
      [res(409, { code: 'agent_not_active' }), 'not_active'],
      [res(503, { code: 'identity_issuer_unavailable' }), 'issuer_unavailable'],
      [res(404, {}), 'not_found'],
      [res(200, { success: true, data: { did: DID, credential, verified: true, issuerKeyHistory: [] } }), 'unreadable'],
      [res(200, { success: true, data: { did: DID, credential: { ...credential, type: ['VerifiableCredential'] }, verified: true, issuerKeyHistory: [{ version: 'v1', address: ISSUER }] } }), 'unreadable'],
    ];
    for (const [answer, failure] of cases) {
      const { d } = deps([answer]);
      await expect(issueIdentityCredentialV1(d, AGENT)).resolves.toEqual({ ok: false, failure });
    }
    const { d, seen } = deps([issued], null);
    await expect(issueIdentityCredentialV1(d, AGENT)).resolves.toEqual({ ok: false, failure: 'no_session' });
    await expect(issueIdentityCredentialV1(d, '../x')).resolves.toEqual({ ok: false, failure: 'not_found' });
    expect(seen).toHaveLength(0);
  });

  it('revoke: a step-up request opens the sheet once and retries once; done', async () => {
    const stepUp = res(403, { code: 'STEP_UP_REQUIRED', reasonCode: 'recent_sign_in_required' });
    const { d, seen } = deps([stepUp, res(200, { success: true, data: { did: DID, reason: 'other', revokedAt: '2026-12-03T00:00:00.000Z' } })]);
    const confirm = jest.fn(async () => true);
    await expect(revokeIdentityDidV1(d, AGENT, confirm)).resolves.toEqual({ ok: true, revokedAt: '2026-12-03T00:00:00.000Z' });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(seen.map((r) => [r.method, r.path, r.body])).toEqual([
      ['POST', `https://api.example.test/api/agent-accounts/${AGENT}/did/revoke`, { reason: 'other' }],
      ['POST', `https://api.example.test/api/agent-accounts/${AGENT}/did/revoke`, { reason: 'other' }],
    ]);
  });

  it('revoke: cancelling the sheet sends nothing more; asked again stops; already revoked is its own answer', async () => {
    const stepUp = res(403, { code: 'STEP_UP_REQUIRED', reasonCode: 'recent_sign_in_required' });
    const a = deps([stepUp]);
    await expect(revokeIdentityDidV1(a.d, AGENT, async () => false)).resolves.toEqual({ ok: false, failure: 'step_up_cancelled' });
    expect(a.seen).toHaveLength(1);
    const b = deps([stepUp, stepUp]);
    await expect(revokeIdentityDidV1(b.d, AGENT, async () => true)).resolves.toEqual({ ok: false, failure: 'step_up_again' });
    expect(b.seen).toHaveLength(2);
    const c = deps([res(409, { code: 'did_already_revoked' })]);
    await expect(revokeIdentityDidV1(c.d, AGENT, async () => true)).resolves.toEqual({ ok: false, failure: 'already_revoked' });
    const e = deps([res(404, {})]);
    await expect(revokeIdentityDidV1(e.d, AGENT, async () => true)).resolves.toEqual({ ok: false, failure: 'not_found' });
  });
});
