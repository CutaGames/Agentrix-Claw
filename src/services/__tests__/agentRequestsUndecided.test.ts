/**
 * M-28: another Agent's request on the phone, from its notice to a decided tier. The notice opens the request's card,
 * 需要你 and the number on its tab keep only the undecided ones, and the tiers are buttons a finger can hit, written
 * only after a confirm.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { AgentCollaborationRelationshipViewV0, AgentCollaborationRequestViewV0 } from '../../../shared/types/agent-collaboration';
import { AGENT_COLLABORATION_TIER_CHOICES, agentTierConfirmWords, agentTierDoneWords } from '../agentCollaboration';
import { needsYouAgentRequestCount, undecidedAgentRequests } from '../needsYou';
import { isPushOnlyBody, needsYouCount, opensAgentRequest } from '../serverNotifications';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8').replace(/\r\n/g, '\n');
const NOW = Date.parse('2026-11-22T05:00:00Z');
const iso = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const request = (receiptId: string, domain: string, receivedMinAgo = 5) =>
  ({
    receiptId, kind: 'book', audience: 'stranger', status: 'pending_owner', verification: 'verified', verifiedBy: 'dns', receivedAt: iso(-receivedMinAgo),
    counterpartName: "Daniel's Agent", identity: { kind: 'domain', value: domain }, message: '30 minutes on Tuesday?', proposedStartAt: null, amountMinor: null, currency: null, fileUrl: null,
  }) as unknown as AgentCollaborationRequestViewV0;
const tiered = (domain: string): AgentCollaborationRelationshipViewV0 => ({ identity: { kind: 'domain', value: domain }, tier: 'client', updatedAt: iso(-1) });

describe("M-28 another Agent's request: from its notice to a decided tier", () => {
  it('需要你 keeps only the requests still waiting: a sender with a tier, or one left a stranger on this phone, is decided', () => {
    const requests = [request('r1', 'daniel.studio'), request('r2', 'amy.design'), request('r3', 'kim.dev'), request('r4', 'daniel.studio', 30)];
    expect(undecidedAgentRequests(requests, [tiered('daniel.studio')], { r3: NOW - 60_000 }).map((r) => r.receiptId)).toEqual(['r2']);
    expect(undecidedAgentRequests(requests, [], {}).map((r) => r.receiptId)).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  it('the number on the tab counts the request cards 需要你 shows, in the same seven days', () => {
    const requests = [request('r1', 'daniel.studio'), request('r2', 'amy.design'), request('r_old', 'kim.dev', 60 * 24 * 8)];
    expect(needsYouAgentRequestCount(requests, [], {}, NOW)).toBe(2);
    expect(needsYouAgentRequestCount(requests, [tiered('amy.design')], {}, NOW)).toBe(1);
    expect(needsYouAgentRequestCount(requests, [tiered('amy.design')], { r1: NOW }, NOW)).toBe(0);
  });

  it('a request counts once: its notice gives way to the request while the requests can be read', () => {
    const rows = [
      { read: false, title: 'Agent request', type: 'system', alertKind: 'agent_request' },
      { read: false, title: 'A visitor left a contact', type: 'system', alertKind: 'twin_lead' },
      { read: false, title: 'Agent request', type: 'agent_request' },
      { read: true, title: 'Agent request', type: 'system', alertKind: 'agent_request' },
    ];
    expect(needsYouCount(1, rows, 2)).toBe(1 + 2 + 1);
    expect(needsYouCount(1, rows, 0)).toBe(1 + 1);
    // Requests closed or not read: the notices are the only sign of them, so they still count.
    expect(needsYouCount(1, rows, null)).toBe(1 + 3);
    expect(needsYouCount(1, rows)).toBe(1 + 3);
  });

  it('knows a request notice by its alert kind or its type, and the push-only sentence', () => {
    expect(opensAgentRequest({ type: 'system', alertKind: 'agent_request' })).toBe(true);
    expect(opensAgentRequest({ type: 'agent_request' })).toBe(true);
    expect(opensAgentRequest({ type: 'system', alertKind: 'twin_lead' })).toBe(false);
    expect(isPushOnlyBody('打开 Agentrix 查看。')).toBe(true);
    expect(isPushOnlyBody('  打开 Agentrix 查看 ')).toBe(true);
    expect(isPushOnlyBody('Daniel 想约周二 30 分钟')).toBe(false);
  });

  it('the confirm button says what will be written: 定为 the first time, 改成 for a change, and the stranger choice too', () => {
    expect(AGENT_COLLABORATION_TIER_CHOICES[0]).toBe('stranger');
    expect(agentTierConfirmWords('client', null).zh).toBe('确定：定为「客户」');
    expect(agentTierConfirmWords('client', 'stranger').zh).toBe('确定：定为「客户」');
    expect(agentTierConfirmWords('family', 'client')).toEqual({ zh: '确定：改成「家人」', en: 'Confirm: change to Family' });
    expect(agentTierConfirmWords('stranger', null).zh).toBe('确定：就当陌生人');
    expect(agentTierConfirmWords('stranger', 'client').zh).toBe('确定：改回陌生人');
    expect(agentTierDoneWords("Daniel's Agent", 'stranger').zh).toBe("已把「Daniel's Agent」当陌生人：只能提问。");
    expect(agentTierDoneWords("Daniel's Agent", 'collaborator')).toEqual({ zh: "已把「Daniel's Agent」定为「合作者」。", en: "Daniel's Agent is now Collaborator." });
  });

  it('the tiers are buttons a finger can hit, the one in force marked, and nothing written before the confirm', () => {
    const choice = read('components/AgentTierChoice.tsx');
    expect(choice).toContain('choice: { minHeight: 44,');
    expect(choice).toContain('confirm: { minHeight: 44,');
    expect(choice).toContain('cancel: { minHeight: 44,');
    expect(choice).toContain("style={[styles.choice, choice === props.current ? styles.choiceCurrent : null, on ? styles.choiceOn : null]}");
    expect(choice).toContain('onPress={() => setPicked(choice === props.current ? null : choice)}');
    expect(choice).toMatch(/onPress=\{\(\) => \{\n\s+props\.onConfirm\(picked\);\n\s+setPicked\(null\);/);
    expect(choice).toContain('{agentTierConfirmWords(picked, props.current)[props.lang]}');
    for (const file of ['components/AgentRequestsCard.tsx', 'components/NeedsYouSection.tsx']) {
      expect(read(file)).toMatch(/<AgentTierChoice\n\s+choices=\{AGENT_COLLABORATION_TIER_CHOICES\}/);
    }
  });

  it("需要你 reads the passport's requests, shows only the undecided, and says what was decided with a way to change it", () => {
    const section = read('components/NeedsYouSection.tsx');
    expect(section).toContain('const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0 });');
    expect(section).toContain('undecidedAgentRequests(requests.data.requests, requests.data.relationships, kept)');
    expect(section).toContain('keepStranger(request.receiptId);');
    expect(section).toContain('await queryClient.invalidateQueries({ queryKey: AGENT_REQUESTS_QUERY_KEY });');
    expect(section).toContain('setNotice(agentTierDoneWords(request.counterpartName, choice)[lang]);');
    expect(section).toContain('testID="needs-you-tier-change"');
    expect(section).toContain('noticeButton: { minHeight: 44, minWidth: 44,');
  });

  it("a request notice opens its card: 需要你 in M0 builds, scrolled to it, and the passport's requests otherwise", () => {
    const page = read('screens/notifications/NotificationCenterScreen.tsx');
    expect(page).toContain('} else if (opensAgentRequest(row) && requestsOpen()) {');
    expect(page).toMatch(
      /useNeedsYouLanding\.getState\(\)\.land\(\);\r?\n\s+navigation\.navigate\('Main', \{ screen: 'Matters', params: \{ screen: 'MattersHome' \} \}, \{ pop: true \}\);/,
    );
    expect(page).toContain(
      "navigation.navigate('Main', { screen: 'Twin', params: { screen: 'TwinPassport', params: { focus: 'requests', back }, initial: false } }, { pop: true });",
    );
    expect(page).toContain('hint={hintFor(item)}');
    const matters = read('screens/four-zone/MattersHomeScreen.tsx');
    // Not a route param: 需要你 reads only `ref` from its params (introductionLanding.test.ts).
    expect(matters).toContain('const landing = useNeedsYouLanding((state) => state.at);');
    expect(matters).toContain("React.useEffect(() => navigation.addListener('blur', () => useNeedsYouLanding.getState().done()), [navigation]);");
    expect(matters).toContain('if (landing === 0 || ownerScrolled.current) return;');
    expect(matters).toMatch(/onRequestsLayout=\{\(y\) => \{\n\s+requestsAt\.current = y;\n\s+landOnRequests\(\);/);
    expect(read('components/NeedsYouSection.tsx')).toContain('onLayout={card.key === firstRequest && props.onRequestsLayout ?');
  });

  it('a new request shows without pulling to refresh: on coming back to 需要你 or to the app, or with a newer notice', () => {
    const hook = read('navigation/four-zone/useNeedsYouBadge.ts');
    expect(hook).toContain('const requests = useQuery({ queryKey: AGENT_REQUESTS_QUERY_KEY, queryFn: readAgentRequests, retry: 0, enabled: on });');
    expect(hook).toContain(
      'if (seenRequestNotice.current !== 0 && newestRequestNotice > seenRequestNotice.current) void readAgain(queryClient, [AGENT_REQUESTS_QUERY_KEY]);',
    );
    expect(read('screens/four-zone/MattersHomeScreen.tsx')).toContain('DESKTOP_STATE_KEY, AGENT_REQUESTS_QUERY_KEY, NEEDS_YOU_QUERY_KEY] : []),');
  });
});
