/**
 * A5 part 4: a referral the client agreed to waits on 需要你 → 待我处理 and counts once on the tab; a referral push and the
 * referral follow-ups open 转介 on the phone (mattersPending.ts, referralSteps.ts and the wiring of the tab and the page).
 */
import * as fs from 'fs';
import * as path from 'path';
import { buildMattersPending } from '../mattersPending';
import { needsYouCount } from '../serverNotifications';
import { referralWaitingCard } from '../introductionWords';
import { isReferralApprovalNotice, opensReferrals, referralPagesWaiting } from '../referralSteps';
import { INTRODUCTION_LANDING_COPY } from '../introductionLanding';

const ROOT = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ID = '0f3c2a4e-1b2c-4d5e-8f60-112233445566';
const ISO = '2026-11-23T10:00:00.000Z';

function row(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    id: ID,
    agentId: 'AGT-1',
    role: 'introducer',
    status: 'c_consented',
    b: { kind: 'guest', displayName: '测试同行乙' },
    needCard: { category: 'education', region: 'online', window: 'two_weeks', note: '每周两次' },
    createdAt: ISO,
    expiresAt: '2026-12-07T10:00:00.000Z',
    consentedAt: ISO,
    approvedAt: null,
    noticeSentAt: null,
    decidedAt: null,
    notice: 'none',
    contactAvailable: false,
    ...overrides,
  } as never;
}

describe('A5 referrals on 需要你', () => {
  it('only a referral waiting for my approval makes a card, opening 转介 on it', () => {
    const items = buildMattersPending({ twinReferrals: [row(), row({ id: 'other', status: 'a_approved' }), row({ id: 'theirs', role: 'introduced' })], now: Date.parse(ISO) });
    expect(items.map((item) => item.key)).toEqual([`twin_referral:${ID}`]);
    expect(items[0]).toMatchObject({ kind: 'twin_referral', dueAt: '2026-12-07T10:00:00.000Z', card: { page: { screen: 'TwinReferrals', params: { id: ID } } } });
    expect(items[0].card?.title.zh).toBe('有一个转介等你批准');
    expect(items[0].card?.lines).toEqual([
      { zh: '教育辅导 · 线上 · 两周内', en: 'Education and tutoring · Online · Within two weeks' },
      { zh: '转给：测试同行乙', en: 'To: 测试同行乙' },
    ]);
    expect(referralWaitingCard(row({ b: { kind: 'guest', displayName: null } })).lines[1]).toEqual({ zh: '转给：一位同行', en: 'To: A peer' });
    expect(buildMattersPending({ twinReferrals: null })).toEqual([]);
  });

  it('counts each waiting referral once on the tab; its notice does not count as well once the list is read', () => {
    const pages = referralPagesWaiting([row(), row({ id: 'x', status: 'active' })] as never);
    expect(pages).toEqual([{ screen: 'TwinReferrals', params: { id: ID } }]);
    expect(referralPagesWaiting(null)).toBeNull();
    const notices = [{ read: false, title: '有一个转介等你批准', alertKind: 'introduction_approval' }, { read: false, title: '别的' }];
    expect(isReferralApprovalNotice(notices[0])).toBe(true);
    // A5-12: a referral sent my way that waits for my answer is a card too, so its notice is left out the same way.
    expect(isReferralApprovalNotice({ alertKind: 'introduction_received' })).toBe(true);
    expect(isReferralApprovalNotice({ alertKind: 'introduction_replied' })).toBe(false);
    // Without the list (not read yet, or a build without referrals) the notice counts as before.
    expect(needsYouCount(0, notices, null, null, [])).toBe(2);
    // With it, the page counts and its notice is left out (useNeedsYouBadge filters it).
    expect(needsYouCount(0, notices.filter((notice) => !isReferralApprovalNotice(notice)), null, null, pages)).toBe(2);
  });

  it('the push landing offers 转介 in the app for an owner who has it, the web otherwise', () => {
    expect(INTRODUCTION_LANDING_COPY.bodyInApp.zh).not.toContain('网页');
    expect(INTRODUCTION_LANDING_COPY.openInApp.zh).toBe('去转介');
    const home = read('src/screens/four-zone/MattersHomeScreen.tsx');
    expect(home).toContain('t(referrals.shown ? INTRODUCTION_LANDING_COPY.bodyInApp : INTRODUCTION_LANDING_COPY.body)');
    expect(home).toContain("params: { screen: 'TwinReferrals', params: { back: TWIN_BACK_TO_NEEDS_YOU }, initial: false }");
    expect(home).toContain('twinReferrals: referrals.list,');
    expect(home).toContain('...(INTRODUCTIONS_ENABLED ? [REFERRALS_KEY] : []),');
    expect(home).toContain("if (item.kind === 'twin_referral') {");
    expect(home).toContain("return lang === 'zh' ? '转介' : 'Referral';");
  });

  it('the tab reads the referral list and counts its pages', () => {
    const badge = read('src/navigation/four-zone/useNeedsYouBadge.ts');
    expect(badge).toContain('const referrals = useReferralsEntry();');
    expect(badge).toContain('[...waiting.pages, ...(referralPages ?? [])]');
    expect(badge).toContain("if (state === 'active' && INTRODUCTIONS_ENABLED) void readAgain(queryClient, [REFERRALS_KEY]);");
  });

  it('a referral notice on 通知 opens 转介, with its tap hint', () => {
    expect(opensReferrals({ alertKind: 'introduction_approval' })).toBe(true);
    expect(opensReferrals({ alertKind: 'introduction_replied' })).toBe(true);
    expect(opensReferrals({ alertKind: 'introduction_received' })).toBe(true);
    expect(opensReferrals({ alertKind: 'twin_lead' })).toBe(false);
    expect(opensReferrals({})).toBe(false);
    const page = read('src/screens/notifications/NotificationCenterScreen.tsx');
    expect(page).toContain("} else if (INTRODUCTIONS_ENABLED && opensReferrals(row) && isMobileV6FeatureEnabled('mobile.four_zone_ia')) {");
    expect(page).toContain("{ screen: 'Twin', params: { screen: 'TwinReferrals', params: { back }, initial: false } }, { pop: true }");
    expect(page).toContain("referrals: { zh: '点一下去看转介。', en: 'Tap to see your referrals.' },");
  });

  it('转介 lists the rows as the web does, and sends the peer side to the web', () => {
    const page = read('src/screens/four-zone/TwinReferralsScreen.tsx');
    expect(page).toContain("const mine = cfItems.filter((item) => item.role === 'introduced' || inCohort);");
    // A5-12: a row sent my way is answered in the App now (referralsAsPeer.test.ts), no web button.
    expect(page).toContain('testID={`referral-cf-accept-${item.id}`}');
  });

  it('the referral follow-ups on 需要你 open 转介, and the kind has its label', () => {
    const section = read('src/components/NeedsYouSection.tsx');
    expect(section).toContain("INTRODUCTIONS_ENABLED && (card.kind === 'b_no_reply' || card.kind === 'client_no_booking')");
    expect(section).toContain("twin_referral: { zh: '转介', en: 'Referral' }");
    expect(read('src/screens/notifications/NotificationCenterScreen.tsx')).toContain('TwinReferrals: INTRODUCTIONS_ENABLED,');
  });
});
