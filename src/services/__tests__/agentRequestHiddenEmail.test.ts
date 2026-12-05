/**
 * fix7 F-9 (C-121): the 别人的 Agent 发来的请求 card showed the other account's login e-mail. The server now sends an
 * e-mail claim as a stand-in; the phone and the web show only the name for it.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { agentCollaborationIdentityLabelV1, isAgentCollaborationHiddenEmailV1 } from '../../../shared/types/agent-collaboration';

const read = (file: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', file), 'utf8');
const standIn = { kind: 'email' as const, value: `h${'a1'.repeat(10)}@hidden.agentrix.invalid` };

describe('a request from another Agent shows no e-mail', () => {
  it('the stand-in is known and shows nothing; a passport or domain shows as it is', () => {
    expect(isAgentCollaborationHiddenEmailV1(standIn)).toBe(true);
    expect(agentCollaborationIdentityLabelV1(standIn)).toBeNull();
    expect(agentCollaborationIdentityLabelV1({ kind: 'domain', value: 'studio.example.org' })).toBe('studio.example.org');
    expect(agentCollaborationIdentityLabelV1({ kind: 'passport', value: 'agt-1700000000000-abc' })).toBe('agt-1700000000000-abc');
    expect(isAgentCollaborationHiddenEmailV1({ kind: 'domain', value: standIn.value })).toBe(false);
  });

  it('the phone card and the web section print the label, not identity.value', () => {
    const card = read('src/components/AgentRequestsCard.tsx');
    expect(card).toContain('agentCollaborationIdentityLabelV1(request.identity)');
    expect(card).not.toContain('${request.identity.value}');
    const web = read('frontend/components/settings/AgentCollaborationSection.tsx');
    expect(web).toContain('agentCollaborationIdentityLabelV1(request.identity)');
    expect(web).not.toContain('{request.identity.value}');
  });
});
