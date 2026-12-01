/**
 * A5: the owner's side of referrals (牵线) on the phone, the same requests as the web pages under 分身 → 公开状态
 * (`frontend/lib/introductions/*`, `frontend/lib/peers/client.ts`, `frontend/lib/twin-prechat/client.ts`).
 *
 * - The L9 list first (`GET /l9/cohort/me`): outside it, with nothing waiting for the owner, the phone shows no entry at all.
 * - 需要你: customer-first referrals the client agreed to, waiting for the owner's approval, and the follow-up cards.
 * - 先问客户的转介: the owner starts one with a need card; the client's consent link comes back once.
 * - 转介账: one book per peer, the result each side records, a mute the other side never sees.
 * - 转介 (the older kind): accept with a tier, confirm, end, mute.
 * - 信得过的同行: the owner's list (each person agrees through a link first), the two referral switches, the drafts the twin
 *   made, a draft message to a peer.
 * - 分身先聊: the owner's switches and one round on an approval card.
 *
 * The client's consent page, the peer's answer and the client's progress page stay on the web: the links open there.
 * Money (shares, deposits, income, receipts) is not here. Only in builds with `EXPO_PUBLIC_INTRODUCTIONS=1`; the routes
 * answer 404 while their server switch is off or the owner is outside the L9 list, and every answer goes through the
 * shared decoder (an answer that does not decode is `unreadable`, never half a page). No React Native import: the
 * transport, token and web origin are injected (introductionsSession.ts binds them).
 */
import type { HttpResponseV1, HttpTransportV1 } from '../../shared/client/transport';
import { AGENT_PASS_TIER_PRESETS_V1, type AgentPassTierPresetV1 } from '../../shared/types/agent-pass';
import {
  INTRODUCTION_CUSTOMER_FIRST_ROUTES_V1,
  INTRODUCTION_PAGE_PATHS_V1,
  INTRODUCTION_SCHEMA_VERSION_V1,
  L9_COHORT_ROUTE_V1,
  introductionContactPathV1,
  decodeIntroductionApproveResultV1,
  decodeIntroductionCfListV1,
  decodeIntroductionCfProposeResultV1,
  decodeIntroductionCfViewV1,
  decodeIntroductionContactViewV1,
  decodeIntroductionV1,
  decodeL9CohortStatusV1,
  type IntroductionApproveResultV1,
  type IntroductionCfProposeResultV1,
  type IntroductionCfViewV1,
  type IntroductionContactV1,
  type IntroductionContactViewV1,
  type IntroductionNeedCardV1,
  type IntroductionV1,
  type L9CohortStatusV1,
} from '../../shared/types/introduction';
import {
  INTRODUCTION_LEDGER_ROUTES_V1,
  decodeIntroductionLedgerEntryV1,
  decodeIntroductionLedgerV1,
  decodeIntroductionMuteReplyV1,
  decodeIntroductionRecipientRowsV1,
  type IntroductionLedgerEntryV1,
  type IntroductionLedgerV1,
  type IntroductionRecipientRowV1,
  type IntroductionResultV1,
} from '../../shared/types/introduction-ledger';
import { L9_REGULATED_ROUTE_V1, decodeL9RegulatedStatusV1 } from '../../shared/types/l9-orders';
import {
  TWIN_PEER_SCHEMA_VERSION_V1,
  TWIN_PEER_TOKEN_PATTERN_V1,
  decodeTwinPeerCreateCommandV1,
  decodeTwinPeerEntryViewV1,
  decodeTwinPeerSettingsV1,
  type TwinPeerCreateCommandV1,
  type TwinPeerEntryViewV1,
  type TwinPeerPriceBandV1,
  type TwinPeerSettingsV1,
  type TwinPeerUpdateCommandV1,
} from '../../shared/types/twin-peer';
import {
  decodeTwinPeerIntroduceInputV1,
  decodeTwinPeerIntroduceResultV1,
  decodeTwinPeerProposalViewV1,
  twinPeerIntroducePathV1,
  type TwinPeerProposalViewV1,
} from '../../shared/types/twin-proposal';
import {
  TWIN_REFERRAL_SCHEMA_VERSION_V1,
  decodeTwinReferralStartResultV1,
  type InquiryFitV1,
  type PeerShadowDraftV1,
  type TwinReferralLanguageV1,
} from '../../shared/types/twin-referral';
import type { IntroductionNeedCategoryV1, IntroductionNeedRegionV1 } from '../../shared/types/introduction';
import { INTRODUCTION_BUILD_CARD_ROUTES_V1, decodeIntroductionBuildCardOfferV1, introductionBuildCardHrefV1 } from '../../shared/types/introduction-build-card';
import { decodeIntroductionReceiptViewV1, introductionReceiptViewPathV1, type IntroductionReceiptViewV1 } from '../../shared/types/introduction-receipt-view';
import {
  decodeIntroductionLinkedOrdersResponseV1,
  decodeIntroductionShareOptinRequestV1,
  decodeIntroductionShareOptinStatusV1,
  type IntroductionLinkedOrdersResponseV1,
  type IntroductionShareCategoryV1,
  type IntroductionShareOptinStatusV1,
} from '../../shared/types/l9-orders';

/** A5-23: right after I accept, the web page where I make my own card, and the category its first sample question is for. */
export interface IntroductionBuildCardLinkV1 {
  url: string;
  seedCategory: IntroductionNeedCategoryV1 | null;
}

export function isIntroductionsMobileEnabled(value: string | undefined): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const INTRODUCTIONS_ENABLED = isIntroductionsMobileEnabled(process.env.EXPO_PUBLIC_INTRODUCTIONS);

/**
 * What went wrong, for the page. `not_found` is the server switch or the L9 list (the block is then not drawn);
 * `no_session` a phone without an account; the HTTP status and the server's code stay on the error for the sentences.
 */
export type IntroductionsFailure = 'no_session' | 'not_found' | 'not_allowed' | 'invalid' | 'conflict' | 'too_many' | 'unavailable' | 'unreadable';

export class IntroductionsError extends Error {
  readonly failure: IntroductionsFailure;
  /** 0 when no answer came back or it could not be read. */
  readonly status: number;
  readonly code: string | null;
  readonly reasonCode: string | null;
  constructor(failure: IntroductionsFailure, status = 0, code: string | null = null, reasonCode: string | null = null) {
    super(failure);
    this.name = 'IntroductionsError';
    this.failure = failure;
    this.status = status;
    this.code = code;
    this.reasonCode = reasonCode;
  }
}

export function introductionsFailureOf(status: number): IntroductionsFailure {
  if (status === 400 || status === 422) return 'invalid';
  if (status === 401 || status === 403) return 'not_allowed';
  if (status === 404) return 'not_found';
  if (status === 409 || status === 410) return 'conflict';
  if (status === 429) return 'too_many';
  return 'unavailable';
}

/**
 * Whether the twin home shows the 转介 row (M-07, like the friend entries): never in a build without the switch; once the
 * L9 list answered, when the owner is on it or something waits for them; after a failure, unless it was the server
 * switch or the list (404) or a phone without an account. Nothing while the answer is on its way.
 */
export function referralsEntryShownV1(input: { built: boolean; cohort: L9CohortStatusV1 | undefined; error: unknown }): boolean {
  if (!input.built) return false;
  if (input.cohort) return input.cohort.inCohort === true || input.cohort.hasIncoming === true;
  if (input.error === null || input.error === undefined) return false;
  if (!(input.error instanceof IntroductionsError)) return true;
  return input.error.failure !== 'not_found' && input.error.failure !== 'no_session';
}

/** The older kind of referral, with the viewer's side (`role`) the list adds to each row. */
export type IntroductionRoleV1 = 'introducer' | 'introduced' | 'invited';
export type IntroductionCardV1 = IntroductionV1 & { role: IntroductionRoleV1 };

/** A peer's invitation: the link is the web page with the token after `#` (a fragment is never sent to a server). */
export interface PeerInviteLinkV1 {
  url: string;
  expiresAt: string;
}

export interface PeerShadowRequestV1 {
  inquiry: string;
  inquiryFit: Exclude<InquiryFitV1, 'ok'>;
  subjects: string[];
  regions: IntroductionNeedRegionV1[];
  language: TwinReferralLanguageV1;
}

/** The form of one entry on the trusted list, as the web form holds it (`PeerForm.tsx`). */
export interface PeerFormValues {
  displayName: string;
  categories: IntroductionNeedCategoryV1[];
  subjectsText: string;
  regions: IntroductionNeedRegionV1[];
  priceBand: TwinPeerPriceBandV1 | '';
  contactKind: 'email' | 'phone' | '';
  contactValue: string;
}

export const EMPTY_PEER_FORM: PeerFormValues = { displayName: '', categories: [], subjectsText: '', regions: [], priceBand: '', contactKind: '', contactValue: '' };

export function peerFormFromEntry(entry: TwinPeerEntryViewV1): PeerFormValues {
  return {
    displayName: entry.displayName,
    categories: [...entry.categories],
    subjectsText: entry.subjects.join(', '),
    regions: [...entry.regions],
    priceBand: entry.priceBand ?? '',
    contactKind: '',
    contactValue: '',
  };
}

/** Reads the form into the create command, like the web (`buildPeerCreateCommand`); the shared decoder is the judge. */
export function buildPeerCreateCommand(form: PeerFormValues): { ok: true; value: TwinPeerCreateCommandV1 } | { ok: false; reasonCode: string; field: string } {
  const subjects = form.subjectsText
    .split(/[,，、;；\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const contact = form.contactKind && form.contactValue.trim() ? { kind: form.contactKind, value: form.contactValue } : null;
  return decodeTwinPeerCreateCommandV1({
    schemaVersion: TWIN_PEER_SCHEMA_VERSION_V1,
    displayName: form.displayName,
    categories: form.categories,
    subjects,
    regions: form.regions,
    priceBand: form.priceBand === '' ? null : form.priceBand,
    contact,
  });
}

/** A one-off reference for a peer typed by hand (the web's `newGuestRef`). */
export function newGuestRef(random: (bytes: Uint8Array) => void): string {
  const bytes = new Uint8Array(12);
  random(bytes);
  return `manual-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export interface MobileIntroductionsClient {
  /** Am I on the L9 list, and does something wait for my answer. */
  cohort(): Promise<L9CohortStatusV1>;
  /** A licensed-trade account refers only to an agreed entry of its own list. An answer that cannot be read is `false`. */
  regulated(): Promise<boolean>;
  /** The older kind. Rows the phone cannot read are left out. */
  list(): Promise<IntroductionCardV1[]>;
  decide(id: string, decision: 'accept' | 'decline', tierPreset?: AgentPassTierPresetV1): Promise<void>;
  confirmAccount(id: string): Promise<void>;
  close(id: string): Promise<void>;
  customerFirst(): Promise<IntroductionCfViewV1[]>;
  /** The consent link comes back once; the owner hands it to the client. */
  propose(input: { agentId: string; peerName: string; peerContact: IntroductionContactV1; needCard: IntroductionNeedCardV1; guestRef: string }): Promise<IntroductionCfProposeResultV1>;
  /** A licensed-trade account: one agreed entry of its own list; the server reads the peer from the entry. */
  introducePeer(peerId: string, needCard: IntroductionNeedCardV1): Promise<{ consentUrl: string }>;
  approve(id: string): Promise<IntroductionApproveResultV1>;
  declineApproval(id: string): Promise<IntroductionCfViewV1>;
  /** A new link for the peer; the old one stops working. */
  renewReceiveLink(id: string): Promise<IntroductionApproveResultV1>;
  markNoticeSent(id: string): Promise<IntroductionCfViewV1>;
  /** A peer with an account answers a customer-first referral sent to them (the tier on accept is the web's: client). */
  respond(id: string, decision: 'accept' | 'decline'): Promise<IntroductionCfViewV1>;
  /** After accepting: the contact the client chose, and the client's progress page for the first message. */
  contact(id: string): Promise<IntroductionContactViewV1>;
  /**
   * A5-23 (L9 P1-7, the web's IntroductionBuildCardPrompt): right after I accept, whether to offer "make a card of your
   * own". The server decides (404 while its switch is off); anything but an offer it makes is `null`, never an error.
   */
  buildCardOffer(id: string): Promise<IntroductionBuildCardLinkV1 | null>;
  /** A-5 (T-17): the platform-signed receipt of an introduction that started, as the web's /introductions/receipt page. */
  receiptView(id: string): Promise<IntroductionReceiptViewV1>;
  /** A-5 (T-18, test mode): where the two 「我要分成」 clicks stand; click; withdraw (the web's L9OrdersPanel ShareBlock). */
  shareStatus(id: string): Promise<IntroductionShareOptinStatusV1>;
  shareWant(id: string, bps: number, category: IntroductionShareCategoryV1): Promise<IntroductionShareOptinStatusV1>;
  shareWithdraw(id: string): Promise<IntroductionShareOptinStatusV1>;
  /** A-5 (T-18): the orders attributed to the introduction and the share each one recorded (the web's LinkedOrdersBlock). */
  linkedOrders(id: string): Promise<IntroductionLinkedOrdersResponseV1>;
  ledger(): Promise<IntroductionLedgerV1>;
  /** A peer outside the L9 list: the referrals they accepted and their own result, nothing about the other side (no ledger). */
  recipientRows(): Promise<IntroductionRecipientRowV1[]>;
  recordResult(id: string, result: IntroductionResultV1): Promise<IntroductionLedgerEntryV1>;
  setMute(id: string, muted: boolean): Promise<boolean>;
  peers(): Promise<TwinPeerEntryViewV1[]>;
  createPeer(command: TwinPeerCreateCommandV1): Promise<{ entry: TwinPeerEntryViewV1; invite: PeerInviteLinkV1 }>;
  updatePeer(id: string, command: TwinPeerUpdateCommandV1): Promise<TwinPeerEntryViewV1>;
  removePeer(id: string): Promise<void>;
  reissueInvite(id: string): Promise<PeerInviteLinkV1>;
  peerSettings(): Promise<TwinPeerSettingsV1>;
  savePeerSettings(next: { referralOfferEnabled: boolean; capacityFull: boolean }): Promise<TwinPeerSettingsV1>;
  proposals(): Promise<TwinPeerProposalViewV1[]>;
  /** The client's consent page, once; `null` on a repeat or when the answer cannot be read. */
  approveProposal(id: string): Promise<{ consentUrl: string | null }>;
  dismissProposal(id: string): Promise<void>;
  /** Nothing is sent and nothing is stored. */
  shadowDraft(request: PeerShadowRequestV1): Promise<PeerShadowDraftV1>;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorCodes(body: unknown): { code: string | null; reasonCode: string | null } {
  if (!isRecord(body)) return { code: null, reasonCode: null };
  return { code: typeof body.code === 'string' ? body.code : null, reasonCode: typeof body.reasonCode === 'string' ? body.reasonCode : null };
}

/** `items`, each through its decoder; an item that does not decode is left out, a missing list is unreadable. */
function readItems<T>(value: unknown, decode: (item: unknown) => { ok: true; value: T } | { ok: false }): T[] {
  const items = isRecord(value) ? value.items : undefined;
  if (!Array.isArray(items)) throw new IntroductionsError('unreadable');
  const out: T[] = [];
  for (const item of items) {
    const decoded = decode(item);
    if (decoded.ok === true) out.push(decoded.value);
  }
  return out;
}

export function createMobileIntroductionsClient(deps: {
  transport: HttpTransportV1;
  baseUrl: string;
  /** Web origin the consent and invitation pages open on. */
  webOrigin: string;
  token: () => string | null | undefined;
}): MobileIntroductionsClient {
  const base = deps.baseUrl.replace(/\/+$/, '');
  const web = deps.webOrigin.replace(/\/+$/, '');
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<unknown> => {
    const token = deps.token();
    if (!token) throw new IntroductionsError('no_session');
    let response: HttpResponseV1;
    try {
      response = await deps.transport.request({
        method,
        path: `${base}${path}`,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Agentrix-Surface': 'mobile' },
        ...(body === undefined ? {} : { body }),
      });
    } catch {
      throw new IntroductionsError('unavailable');
    }
    if (response.status < 200 || response.status >= 300) {
      const { code, reasonCode } = errorCodes(response.body);
      throw new IntroductionsError(introductionsFailureOf(response.status), response.status, code, reasonCode);
    }
    return response.body;
  };
  const read = <T>(decoded: { ok: true; value: T } | { ok: false }): T => {
    if (decoded.ok === false) throw new IntroductionsError('unreadable');
    return decoded.value;
  };
  const id = (value: string): string => {
    if (!ID_PATTERN.test(value)) throw new IntroductionsError('not_found');
    return encodeURIComponent(value);
  };
  /** The consent page on this app's web origin, with the token after `#` (the web keeps its own host the same way). */
  const consentPage = (consentUrl: string): string | null => {
    const hash = /#.+$/.exec(consentUrl)?.[0];
    return hash ? `${web}${INTRODUCTION_PAGE_PATHS_V1.consent}${hash}` : null;
  };
  /** A share answer about another introduction, or one that cannot be read, is a failure (the web's loadReceiptShareChoice). */
  const shareRead = (introductionId: string, value: unknown): IntroductionShareOptinStatusV1 => {
    const status = decodeIntroductionShareOptinStatusV1(value);
    if (!status || status.introductionId !== introductionId) throw new IntroductionsError('unreadable');
    return status;
  };
  const invite = (value: unknown): PeerInviteLinkV1 => {
    if (!isRecord(value)) throw new IntroductionsError('unreadable');
    const { token, path, expiresAt } = value;
    if (typeof token !== 'string' || !TWIN_PEER_TOKEN_PATTERN_V1.test(token)) throw new IntroductionsError('unreadable');
    if (typeof path !== 'string' || !path.startsWith('/peers/invite#') || typeof expiresAt !== 'string') throw new IntroductionsError('unreadable');
    return { url: `${web}${path}`, expiresAt };
  };
  return {
    async cohort() {
      return read(decodeL9CohortStatusV1(await call('GET', L9_COHORT_ROUTE_V1)));
    },
    async regulated() {
      try {
        return decodeL9RegulatedStatusV1(await call('GET', L9_REGULATED_ROUTE_V1))?.regulated === true;
      } catch {
        return false;
      }
    },
    async list() {
      return readItems(await call('GET', '/introductions'), (item) => {
        const { role, ...view } = isRecord(item) ? (item as { role?: unknown }) : ({} as { role?: unknown });
        const decoded = decodeIntroductionV1(view);
        if (decoded.ok === false || (role !== 'introducer' && role !== 'introduced' && role !== 'invited')) return { ok: false as const };
        return { ok: true as const, value: { ...decoded.value, role } };
      });
    },
    async decide(introductionId, decision, tierPreset) {
      await call('POST', '/introductions/decision', {
        schemaVersion: INTRODUCTION_SCHEMA_VERSION_V1,
        introductionId,
        decision,
        ...(decision === 'accept' ? { tierPreset: tierPreset ?? AGENT_PASS_TIER_PRESETS_V1[0] } : {}),
      });
    },
    async confirmAccount(introductionId) {
      await call('POST', `/introductions/${id(introductionId)}/confirm-account`);
    },
    async close(introductionId) {
      await call('POST', `/introductions/${id(introductionId)}/close`);
    },
    async customerFirst() {
      return read(decodeIntroductionCfListV1(await call('GET', INTRODUCTION_CUSTOMER_FIRST_ROUTES_V1.list))).items;
    },
    async propose(input) {
      const body = {
        schemaVersion: INTRODUCTION_SCHEMA_VERSION_V1,
        agentId: input.agentId,
        b: { kind: 'guest', ref: input.guestRef, displayName: input.peerName, contact: input.peerContact },
        needCard: input.needCard,
      };
      return read(decodeIntroductionCfProposeResultV1(await call('POST', INTRODUCTION_CUSTOMER_FIRST_ROUTES_V1.propose, body)));
    },
    async introducePeer(peerId, needCard) {
      const body = decodeTwinPeerIntroduceInputV1({ schemaVersion: TWIN_PEER_SCHEMA_VERSION_V1, needCard });
      if (body.ok === false) throw new IntroductionsError('invalid', 400, null, body.reasonCode);
      id(peerId);
      const decoded = read(decodeTwinPeerIntroduceResultV1(await call('POST', twinPeerIntroducePathV1(peerId), body.value)));
      const consentUrl = consentPage(decoded.consentUrl);
      if (!consentUrl) throw new IntroductionsError('unreadable');
      return { consentUrl };
    },
    async approve(introductionId) {
      return read(decodeIntroductionApproveResultV1(await call('POST', `/introductions/${id(introductionId)}/approve`, {})));
    },
    async declineApproval(introductionId) {
      return read(decodeIntroductionCfViewV1(await call('POST', `/introductions/${id(introductionId)}/decline`, {})));
    },
    async renewReceiveLink(introductionId) {
      return read(decodeIntroductionApproveResultV1(await call('POST', `/introductions/${id(introductionId)}/b-link`, {})));
    },
    async markNoticeSent(introductionId) {
      return read(decodeIntroductionCfViewV1(await call('POST', `/introductions/${id(introductionId)}/notice-sent`, {})));
    },
    async respond(introductionId, decision) {
      id(introductionId);
      const body = { schemaVersion: INTRODUCTION_SCHEMA_VERSION_V1, introductionId, decision, ...(decision === 'accept' ? { tierPreset: 'client' } : {}) };
      return read(decodeIntroductionCfViewV1(await call('POST', INTRODUCTION_CUSTOMER_FIRST_ROUTES_V1.respond, body)));
    },
    async contact(introductionId) {
      id(introductionId);
      // A5-35: asks for the introducer's name too (only clients that read the key ask; an older server ignores it).
      const view = read(decodeIntroductionContactViewV1(await call('GET', introductionContactPathV1(introductionId))));
      if (view.introductionId !== introductionId) throw new IntroductionsError('unreadable');
      return view;
    },
    async buildCardOffer(introductionId) {
      try {
        id(introductionId);
        const decoded = decodeIntroductionBuildCardOfferV1(await call('GET', INTRODUCTION_BUILD_CARD_ROUTES_V1.offer(introductionId)));
        if (decoded.ok === false) return null;
        const href = introductionBuildCardHrefV1(decoded.value);
        return href ? { url: `${web}${href}`, seedCategory: decoded.value.seedCategory } : null;
      } catch {
        return null;
      }
    },
    async receiptView(introductionId) {
      id(introductionId);
      const view = decodeIntroductionReceiptViewV1(await call('GET', introductionReceiptViewPathV1(introductionId)));
      if (!view || view.introductionId !== introductionId) throw new IntroductionsError('unreadable');
      return view;
    },
    async shareStatus(introductionId) {
      return shareRead(introductionId, await call('GET', `/introductions/${id(introductionId)}/share-optin`));
    },
    async shareWant(introductionId, bps, category) {
      const body = decodeIntroductionShareOptinRequestV1({ schemaVersion: 1, bps, category });
      if (body.ok === false) throw new IntroductionsError('invalid', 400, null, body.reasonCode);
      return shareRead(introductionId, await call('POST', `/introductions/${id(introductionId)}/share-optin`, body.value));
    },
    async shareWithdraw(introductionId) {
      return shareRead(introductionId, await call('POST', `/introductions/${id(introductionId)}/share-optin/withdraw`, {}));
    },
    async linkedOrders(introductionId) {
      const orders = decodeIntroductionLinkedOrdersResponseV1(await call('GET', `/introductions/${id(introductionId)}/orders`));
      if (!orders) throw new IntroductionsError('unreadable');
      return orders;
    },
    async ledger() {
      return read(decodeIntroductionLedgerV1(await call('GET', INTRODUCTION_LEDGER_ROUTES_V1.ledger)));
    },
    async recipientRows() {
      return read(decodeIntroductionRecipientRowsV1(await call('GET', INTRODUCTION_LEDGER_ROUTES_V1.asRecipient))).items;
    },
    async recordResult(introductionId, result) {
      id(introductionId);
      return read(decodeIntroductionLedgerEntryV1(await call('POST', INTRODUCTION_LEDGER_ROUTES_V1.result(introductionId), { schemaVersion: INTRODUCTION_SCHEMA_VERSION_V1, result })));
    },
    async setMute(introductionId, muted) {
      id(introductionId);
      const route = muted ? INTRODUCTION_LEDGER_ROUTES_V1.mute(introductionId) : INTRODUCTION_LEDGER_ROUTES_V1.unmute(introductionId);
      return read(decodeIntroductionMuteReplyV1(await call('POST', route))).muted;
    },
    async peers() {
      return readItems(await call('GET', '/peers'), decodeTwinPeerEntryViewV1);
    },
    async createPeer(command) {
      const body = await call('POST', '/peers', command);
      const entry = read(decodeTwinPeerEntryViewV1(isRecord(body) ? body.entry : undefined));
      return { entry, invite: invite(isRecord(body) ? body.invite : undefined) };
    },
    async updatePeer(peerId, command) {
      return read(decodeTwinPeerEntryViewV1(await call('PUT', `/peers/${id(peerId)}`, command)));
    },
    async removePeer(peerId) {
      await call('DELETE', `/peers/${id(peerId)}`);
    },
    async reissueInvite(peerId) {
      const body = await call('POST', `/peers/${id(peerId)}/reissue-invite`);
      return invite(isRecord(body) ? body.invite : undefined);
    },
    async peerSettings() {
      return read(decodeTwinPeerSettingsV1(await call('GET', '/peers/settings')));
    },
    async savePeerSettings(next) {
      return read(decodeTwinPeerSettingsV1(await call('PUT', '/peers/settings', { schemaVersion: TWIN_PEER_SCHEMA_VERSION_V1, ...next })));
    },
    async proposals() {
      return readItems(await call('GET', '/peers/proposals'), decodeTwinPeerProposalViewV1);
    },
    async approveProposal(proposalId) {
      const body = await call('POST', `/peers/proposals/${id(proposalId)}/approve`);
      const raw = isRecord(body) ? body.consentUrl : undefined;
      if (typeof raw !== 'string') return { consentUrl: null };
      const decoded = decodeTwinReferralStartResultV1({ schemaVersion: TWIN_REFERRAL_SCHEMA_VERSION_V1, consentUrl: raw });
      return { consentUrl: decoded.ok === true ? consentPage(decoded.value.consentUrl) : null };
    },
    async dismissProposal(proposalId) {
      await call('POST', `/peers/proposals/${id(proposalId)}/dismiss`);
    },
    async shadowDraft(request) {
      const draft = await call('POST', '/peers/shadow/draft', {
        schemaVersion: TWIN_REFERRAL_SCHEMA_VERSION_V1,
        inquiry: request.inquiry,
        inquiryFit: request.inquiryFit,
        peer: { subjects: request.subjects, regions: request.regions },
        language: request.language,
      });
      if (!isRecord(draft) || typeof draft.text !== 'string' || draft.text.length === 0 || draft.containsContact !== false || draft.sent !== false) {
        throw new IntroductionsError('unreadable');
      }
      return draft as unknown as PeerShadowDraftV1;
    },
  };
}
