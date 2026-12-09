import { APP_URL } from '../config/env';

/**
 * Web handoff URLs (pure builders, no react-native import).
 *
 * Product doc 1.9: until the native twin surface lands, the phone's 分身 empty
 * state opens the Web flow (`/twin` intro, or the owner's
 * `/agents/:agentId/twin` workspace). D16: content editing and loosening
 * actions stay on Web.
 */
const SAFE_AGENT_ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;

export function joinWebUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const rel = path.startsWith('/') ? path : `/${path}`;
  return `${base}${rel}`;
}

export const TWIN_INTRO_WEB_PATH = '/twin';

export function getTwinWebPath(agentAccountId?: string | null): string {
  if (typeof agentAccountId === 'string' && SAFE_AGENT_ID.test(agentAccountId)) {
    return `/agents/${encodeURIComponent(agentAccountId)}/twin`;
  }
  return TWIN_INTRO_WEB_PATH;
}

export function getTwinWebUrl(agentAccountId?: string | null, baseUrl: string = APP_URL): string {
  return joinWebUrl(baseUrl, getTwinWebPath(agentAccountId));
}

/**
 * Passport editing and new shares are Web-only (D16: loosening needs an exact
 * preview + step-up). Route from web's zone map (REQ-mobile-011 reply):
 * twin/passport → `/agents/:id/twin?card=passport`.
 */
export function getPassportWebPath(agentAccountId?: string | null): string {
  if (typeof agentAccountId === 'string' && SAFE_AGENT_ID.test(agentAccountId)) {
    return `/agents/${encodeURIComponent(agentAccountId)}/twin?card=passport`;
  }
  return TWIN_INTRO_WEB_PATH;
}

/** The web page where the authorizations' settlement limits are still changed (o16 review MEDIUM-1). */
export const AGENT_ACCOUNT_WEB_PATH = '/agent-account';
export function getAgentAccountWebUrl(baseUrl: string = APP_URL): string {
  return joinWebUrl(baseUrl, AGENT_ACCOUNT_WEB_PATH);
}
export function getPassportWebUrl(agentAccountId?: string | null, baseUrl: string = APP_URL): string {
  return joinWebUrl(baseUrl, getPassportWebPath(agentAccountId));
}

/**
 * Catalog tabs the phone has not built yet but Web already serves (M1-j),
 * per web's route map (`frontend/lib/navigation/nav-catalog.ts`, integration
 * 497f362a). The phone's "not on the phone yet" notice offers these on Web
 * through the shared zone link `/go/<zone>/<tab>` (8.1, REQ-mobile-011), so
 * the phone never copies Web's internal routes. `APP_URL` is
 * www.agentrix.top, which the Android intent filter does not claim, so the
 * link opens the browser instead of looping back into the app.
 */
export const WEB_SERVED_UNBUILT_TABS: Readonly<Record<string, readonly string[]>> = {
  companion: ['activity'],
  my: ['connections', 'trust'],
};

/**
 * A6 (IOS-4, IOS-5): tabs the phone has a page for, whose big step is done on Web: 日程 (connecting the calendar: its sign-in
 * return page only works in the browser tab that started it) and 带入与备份 (upload, preview and confirm). The page opens the
 * same `/go/<zone>/<tab>` link. They left WEB_SERVED_UNBUILT_TABS when the phone built them.
 */
export const WEB_SERVED_PHONE_PAGE_TABS: Readonly<Record<string, readonly string[]>> = {
  matters: ['schedule'],
  my: ['import'],
};

export function getZoneWebPath(zone: string, tab: string): string | null {
  for (const list of [WEB_SERVED_UNBUILT_TABS, WEB_SERVED_PHONE_PAGE_TABS]) {
    if (!Object.prototype.hasOwnProperty.call(list, zone)) continue;
    const tabs = list[zone];
    if (Array.isArray(tabs) && tabs.includes(tab)) return `/go/${zone}/${tab}`;
  }
  return null;
}

export function getZoneWebUrl(zone: string, tab: string, baseUrl: string = APP_URL): string | null {
  const path = getZoneWebPath(zone, tab);
  return path ? joinWebUrl(baseUrl, path) : null;
}

/**
 * C-121 F1 item 5 (inventory 3.2 item 7): tabs the phone has no page for, whose web page sits under the owner's own Agent
 * (web's `/go/` link has no route for them: `frontend/lib/navigation/nav-catalog.ts` maps twin/bookings to null). The
 * `booking_new` push (guest bookings, `visitor-booking-guest.service.ts`) lands on twin/bookings; the landing offers
 * `/agents/:id/twin/bookings` (the page the web owner digest links, `owner-digest-narrative.ts`). The Agent id is the
 * signed-in user's own, never one taken from a push or a link.
 */
export const WEB_OWN_AGENT_PAGE_TABS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  twin: { bookings: 'twin/bookings' },
};

export function getZoneOwnAgentWebUrl(zone: string, tab: string, agentAccountId: string | null | undefined, baseUrl: string = APP_URL): string | null {
  if (!Object.prototype.hasOwnProperty.call(WEB_OWN_AGENT_PAGE_TABS, zone)) return null;
  const page = Object.prototype.hasOwnProperty.call(WEB_OWN_AGENT_PAGE_TABS[zone], tab) ? WEB_OWN_AGENT_PAGE_TABS[zone][tab] : null;
  if (!page || typeof agentAccountId !== 'string' || !SAFE_AGENT_ID.test(agentAccountId)) return null;
  return joinWebUrl(baseUrl, `/agents/${encodeURIComponent(agentAccountId)}/${page}`);
}

/** What the landing for a web-served page says instead of 「这部分还没有上线到手机」. */
export const ZONE_OWN_AGENT_PAGE_WORDS: Readonly<Record<string, Readonly<Record<string, { zh: string; en: string }>>>> = {
  twin: {
    bookings: {
      zh: '新预约和预约记录在网页的「预约」页里看和处理：谁约的、约在什么时候、确认或改期。',
      en: 'New and past bookings are on the Bookings page on the web: who booked, when, and confirming or moving them.',
    },
  },
};

/**
 * T7 orders (`order_update` push, REQ-backend-036): the phone has no order page yet, so a
 * push that names an order offers Web: the seller's view under 分身 → 收入与回执
 * (`/agents/:id/twin/income/:orderId`) or the buyer's `/orders/:orderId`. Web decides
 * access; a caller who is neither party gets its 404.
 */
export const ORDER_REF_PATTERN = /^ord_[A-Za-z0-9_-]{1,120}$/;

export function isOrderRef(value: unknown): value is string {
  return typeof value === 'string' && ORDER_REF_PATTERN.test(value);
}

export function getSellerOrderWebUrl(agentAccountId: string | null | undefined, orderId: string, baseUrl: string = APP_URL): string | null {
  if (!isOrderRef(orderId) || typeof agentAccountId !== 'string' || !SAFE_AGENT_ID.test(agentAccountId)) return null;
  return joinWebUrl(baseUrl, `/agents/${encodeURIComponent(agentAccountId)}/twin/income/${encodeURIComponent(orderId)}`);
}

/** A6 (IOS-6): the web income page, where the withdrawal box lives (`/agents/:id/twin/income`). */
export function getTwinIncomeWebUrl(agentAccountId: string | null | undefined, baseUrl: string = APP_URL): string | null {
  if (typeof agentAccountId !== 'string' || !SAFE_AGENT_ID.test(agentAccountId)) return null;
  return joinWebUrl(baseUrl, `/agents/${encodeURIComponent(agentAccountId)}/twin/income`);
}
export function getBuyerOrderWebUrl(orderId: string, baseUrl: string = APP_URL): string | null {
  return isOrderRef(orderId) ? joinWebUrl(baseUrl, `/orders/${encodeURIComponent(orderId)}`) : null;
}

/**
 * L9 package 3 C3 (referral alerts): the three referral alerts ride one push type,
 * `introduction_update`, whose ref is `int_<referral id>` (`PUSH_INTRODUCTION_REF_PREFIX`).
 * The phone has no referral page, so the landing offers the web twin status page, the same
 * path the web notification uses for all three kinds (`frontend/lib/notification/owner-alert-display.ts`,
 * `ownerAlertWebHref`): `/agents/:agentId/twin/status`. The Agent id is the signed-in user's own,
 * never one taken from a push payload.
 */
export const INTRODUCTION_REF_PATTERN = /^int_[A-Za-z0-9_-]{1,120}$/;

export function isIntroductionRef(value: unknown): value is string {
  return typeof value === 'string' && INTRODUCTION_REF_PATTERN.test(value);
}

export function getTwinStatusWebPath(agentAccountId?: string | null): string | null {
  if (typeof agentAccountId === 'string' && SAFE_AGENT_ID.test(agentAccountId)) {
    return `/agents/${encodeURIComponent(agentAccountId)}/twin/status`;
  }
  return null;
}

export function getTwinStatusWebUrl(agentAccountId?: string | null, baseUrl: string = APP_URL): string | null {
  const path = getTwinStatusWebPath(agentAccountId);
  return path ? joinWebUrl(baseUrl, path) : null;
}
