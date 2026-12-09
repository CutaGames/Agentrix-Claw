import { onUnlessSwitchedOff } from './buildSwitchDefaults';
/**
 * M0 of the phone redesign (briefs/mobile-redesign-v1.md, owner 10-07: "pocket front desk + remote"). On: 事项 becomes
 * 需要你 and opens first, it leads with the decision cards (NeedsYouSection), 分身 can show the card's QR code full
 * screen, and the old directions have no way in (below). Off, the four-zone build is as before M0.
 * O-05 (1.5.3): on unless the build sets EXPO_PUBLIC_MOBILE_M0=0 (or 'false'), so a bundle made without the
 * release-film env keeps the film; build-apk.yml sets '0' on every ref outside the film (buildSwitchDefaults.ts).
 */
export function mobileM0Enabled(value: unknown): boolean {
  return onUnlessSwitchedOff(value);
}

// Read as a literal member expression so the Expo build inlines it.
export const MOBILE_M0_ENABLED = mobileM0Enabled(process.env.EXPO_PUBLIC_MOBILE_M0);

export const MOBILE_M0_NEEDS_YOU_LABEL = { zh: '需要你', en: 'Needs you' } as const;

/**
 * M-13: the 需要你 tab as a screen reader says it. The number on it is only drawn, so it is said here. C-103 #4 (A5-19 甲):
 * it counts what is new, as the line on 需要你 says (「另有 N 件新的」), so it says 「有 N 件新的」.
 */
export function mobileM0NeedsYouTabLabel(count: number): { zh: string; en: string } {
  if (count <= 0) return MOBILE_M0_NEEDS_YOU_LABEL;
  return {
    zh: `${MOBILE_M0_NEEDS_YOU_LABEL.zh}，有 ${count} 件新的`,
    en: `${MOBILE_M0_NEEDS_YOU_LABEL.en}, ${count} new`,
  };
}

/**
 * M0 tab icons (brief section 7: an icon set instead of emoji and text glyphs): Ionicons names from
 * @expo/vector-icons, which ships with Expo. Filled on the focused tab, outline otherwise; other builds keep the glyphs.
 */
export const MOBILE_M0_TAB_ICONS = {
  Companion: { focused: 'chatbubble-ellipses', idle: 'chatbubble-ellipses-outline' },
  Matters: { focused: 'checkmark-done-circle', idle: 'checkmark-done-circle-outline' },
  Twin: { focused: 'person-circle', idle: 'person-circle-outline' },
  My: { focused: 'grid', idle: 'grid-outline' },
} as const;

/**
 * The old directions (world / creation, plaza and its markets, pets, AXP points, the opportunity digest) get no entry in
 * M0 builds (brief section 3: "旧方向在 Yowo 版里不再有任何入口，代码先不删", D7). Their screens stay in the code base;
 * an M0 build does not register them, hides the buttons that led there and sends their old links to the
 * "link no longer works" notice.
 */
export const MOBILE_M0_RETIRED_HIDDEN_TABS = ['World', 'Plaza'] as const;
export const MOBILE_M0_RETIRED_ME_SCREENS = [
  'AxpCenter',
  'AxpRewardShop',
  'PetEarnings',
  'DigestPoster',
  'PetWardrobe',
  'SoulPicker',
  'PetBreed',
  'PetPlayground',
  'PetSkinMarketplace',
] as const;

/**
 * O-22 (1.5.4): the old 我的 menu (`Profile`) and the pages only it opened, plus the second copies of pages the four
 * zones already have. An M0 build does not register them; their old links open the page that replaced them or the
 * notice (fourZoneLegacyLinks.ts `FOUR_ZONE_MERGED_LEGACY_LINKS`):
 * - `NotificationCenter` → the one notice list, `Inbox` (it renders the same NotificationCenterScreen);
 * - `Scan` → the root `Scan` (GlobalScanScreen wraps the same ScanScreen);
 * - `MyOrders` (the old /user/orders list) → 分身 → 我下的单 (`BuyerOrders`, /order-escrow/orders);
 * - `Account` → 我的 → 设置与隐私; `WalletSetup`, `WalletBackup` (the old MPC wallet) → 我的 → 钱包与预算;
 * - `ReferralDashboard` (the old referral page, 「分享…，赚取 30%」), `MySkills`, `SocialListener` → the notice.
 */
export const MOBILE_M0_MERGED_ME_SCREENS = [
  'Profile',
  'NotificationCenter',
  'Scan',
  'MyOrders',
  'Account',
  'WalletSetup',
  'WalletBackup',
  'ReferralDashboard',
  'MySkills',
  'SocialListener',
] as const;

/** Notification types that only ever opened an old direction (airdrops). */
export const MOBILE_M0_RETIRED_NOTIFICATION_TYPES = ['airdrop_available', 'airdrop_claimed'] as const;

/** False for a retired route in an M0 build; every route stays registered in other builds. */
export function mobileM0Registers(route: string, m0: boolean = MOBILE_M0_ENABLED): boolean {
  if (!m0) return true;
  return (
    !(MOBILE_M0_RETIRED_HIDDEN_TABS as readonly string[]).includes(route) &&
    !(MOBILE_M0_RETIRED_ME_SCREENS as readonly string[]).includes(route) &&
    !(MOBILE_M0_MERGED_ME_SCREENS as readonly string[]).includes(route)
  );
}

export function mobileM0RetiresNotification(type: unknown, m0: boolean = MOBILE_M0_ENABLED): boolean {
  return m0 && (MOBILE_M0_RETIRED_NOTIFICATION_TYPES as readonly unknown[]).includes(type);
}

/**
 * release-1203 polish-m2: entries on screens an M0 build still shows that would call an old-direction route the
 * backend closes under LEGACY_DIRECTIONS_API_DISABLED_V1 (404). An M0 build does not show them and does not call
 * them; other builds keep every one. Revoking an on-chain mandate is not here: it protects the user and stays.
 */
export const MOBILE_M0_RETIRED_ENTRIES = [
  'scan_pet_mode', // 扫描页的六视角宠物扫描（pet-generation/*）
  'onchain_mandate_create', // 链上授权的「新增授权」（POST v1/pet-earnings/onchain/mandates）
  'voice_switch_skin', // 语音换皮肤（v1/pet/skins, v1/pet/skin/activate）
  'pet_detail_skins', // 伙伴宠物详情的皮肤栏（GET v1/pet/skins）
  'lsm_order', // 赌球卡片的下注（POST lsm/orders, lsm/orders/preview）
  'onboarding_plots', // 新手引导查「圈过地没有」（v1/aeon/*）
  'voice_create_pet', // 语音生成宠物（PetCreator，在 World 里）
  'voice_market_search', // 语音搜市场（皮肤、技能、任务市场，M0 都不注册）
  'voice_world_scan', // 语音开世界扫描（WorldEngineScanner）
  'voice_enter_dungeon', // 语音进副本（WorldDungeonExplorer）
] as const;
export type MobileM0RetiredEntry = (typeof MOBILE_M0_RETIRED_ENTRIES)[number];

/** False in an M0 build for every retired entry; true in other builds. */
export function mobileM0KeepsEntry(_entry: MobileM0RetiredEntry, m0: boolean = MOBILE_M0_ENABLED): boolean {
  return !m0;
}

/** What an M0 build says when an old-direction voice intent arrives. */
export const MOBILE_M0_RETIRED_FEATURE_TEXT = '这个功能已下线';
