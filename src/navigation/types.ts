// ---- Navigation Types for Agentrix Mobile ----
//
// 2026-05-10 Refactor (MOBILE_REFACTOR_AND_ECOSYSTEM_PLAN_2026-05 Sprint A):
//   4 new canonical tabs → Home / Summon / Plaza / Me
//   Legacy tab names (Today/Agent/Pet/Team/Wallet/Discover) are kept as
//   hidden aliases so existing `navigate('Agent', ...)` call sites still
//   work while we migrate incrementally. See legacyRouteTable.ts for the
//   deep-link mapping.

export type AuthStackParamList = {
  Login: undefined;
  AuthCallback: { code?: string; token?: string; provider?: string; state?: string; error?: string };
  WalletConnect: { walletId?: string } | undefined;
};

export type OnboardingStackParamList = {
  DeploySelect: undefined;
  CloudDeploy: undefined;
  ConnectExisting: undefined;
  LocalDeploy: { directScan?: boolean } | undefined;
  SocialBind: { instanceId: string; platform?: 'telegram' };
};

// ── Legacy AgentStack (still used by many screens, pointed at from new Home/Summon)
export type AgentStackParamList = {
  AgentConsole: undefined;
  AgentChat: { instanceId?: string; instanceName?: string; voiceMode?: boolean; duplexMode?: boolean };
  WearableHub: undefined;
  WearableMonitor: { deviceId?: string };
  OpenClawBind: undefined;
  /** Deep-link target for the desktop installer QR code: agentrix://connect?instanceId=...&token=...&host=...&port=... */
  LocalConnect: { instanceId?: string; token?: string; host?: string; port?: string };
  Scan: undefined;
  SkillInstall: { skillId: string; skillName: string };
  SkillPack: undefined;
  StoragePlan: undefined;
  AgentLogs: undefined;
  DesktopControl: undefined;
  MemoryManagement: undefined;
  AgentMemory: undefined;
  AcpSessions: undefined;
  WorkflowList: undefined;
  WorkflowDetail: { workflowId?: string };
  AgentAccount: undefined;
  AgentBalance: { agentAccountId: string; agentName: string };
  AgentPermissions: { agentAccountId?: string } | undefined;
  AgentTools: { instanceId?: string };
  // Agent Space (collaboration rooms)
  AgentSpace: { spaceId: string; spaceName: string };
  // Layer 2
  VoiceChat: { instanceId?: string; instanceName?: string };
  TeamSpace: undefined;
  TeamInvite: { workspaceId: string; workspaceName: string };
  // From Onboarding reuse
  DeploySelect: undefined;
  CloudDeploy: undefined;
  ConnectExisting: undefined;
  LocalDeploy: { directScan?: boolean } | undefined;
  SocialBind: { instanceId: string; platform?: 'telegram' };
  // OpenClaw 4.5 features
  DreamingDashboard: undefined;
  PluginHub: undefined;
  MemoryWiki: undefined;
  McpManager: undefined;
};

export type ShareCardRouteParams = {
  shareUrl: string;
  title?: string;
  userName?: string;
  subtitle?: string;
  headerEmoji?: string;
  /** Optional hero/cover image URL — when set the poster shows the real cover art. */
  imageUrl?: string;
  categoryLabel?: string;
  priceLabel?: string;
  statsLabel?: string;
  /** Caption override for the priceLabel metric (e.g. "比分/Score" for matches). */
  priceCaption?: string;
  /** Caption override for the statsLabel metric (e.g. "赔率/Odds" for matches). */
  statsCaption?: string;
  /**
   * Optional structured odds list (1X2). When present, the poster renders a
   * dedicated full-width "赔率 / Odds" panel so every outcome stays legible
   * (no truncation). Used by the sports/World Cup match share flow.
   */
  oddsList?: Array<{ label: string; value: string; impliedPct?: string; highlight?: boolean }>;
  description?: string;
  tags?: string[];
  ctaLabel?: string;
  accentFrom?: string;
  accentTo?: string;
  /** Optional pair of small images (e.g. home/away team flags) shown as a VS strip. */
  leftImageUrl?: string;
  rightImageUrl?: string;
  /** Set when the card shares an AI twin: draws the twin mark (owner photo or initial, ring, AI 分身 label) at the top. */
  twin?: { name?: string | null; photoUrl?: string | null };
};

export type MarketStackParamList = {
  Marketplace: undefined;
  SkillDetail: { skillId: string; skillName: string };
  Checkout: { skillId: string; skillName?: string };
  TaskMarket: undefined;
  TaskDetail: { taskId: string };
  PublishTask: undefined;
  PostTask: undefined;
  CreateLink: { skillId: string; skillName: string; skillPrice?: number; skillPriceUnit?: string };
  SkillInstall: { skillId: string; skillName: string };
  ShareCard: ShareCardRouteParams;
};

export type SocialStackParamList = {
  // Agent Showcase Feed
  Feed: undefined;
  PostDetail: { postId: string };
  ShowcaseDetail: { postId: string };
  UserProfile: { userId: string };
  // Agent Social Bridge
  SocialListener: undefined;
  ChatList: undefined;
  DMList: undefined;
  DirectMessage: { userId: string; userName: string; userAvatar?: string };
  DMChat: { userId: string; userName: string; userAvatar?: string };
  GroupChat: { groupId: string; groupName: string };
};

export type ChatStackParamList = {
  ChatList: undefined;
  DirectMessage: { userId: string; userName: string; userAvatar?: string };
  GroupChat: { groupId: string; groupName: string };
};

export type MeStackParamList = {
  Profile: undefined;
  /** M1-d four-zone 我的 root (catalog-driven). */
  MyHome: { tab?: string; ref?: string } | undefined;
  /** M1-e 外观 (D11). */
  Appearance: { tab?: string; ref?: string } | undefined;
  /** `back`: opened from 需要你's 「先做这几件事」; back goes there (TwinPageBack, M-21). */
  MyDevices: { tab?: string; ref?: string; back?: import('./four-zone/twinBackTo').TwinBackTo } | undefined;
  /** L9 S16 "My things", behind EXPO_PUBLIC_DEVICE_ASSETS_ENABLED (not registered with it off). */
  MyThings: undefined;
  AddThing: undefined;
  ThingDetail: { assetRef: string };
  DisclosureCards: undefined;
  Wanted: undefined;
  /** Machine economy stage 1, behind EXPO_PUBLIC_MACHINE_MARKET_ENABLED (not registered with it off). */
  MachineMarket: undefined;
  MachineOffer: { offerRef: string; workload?: import('../../shared/types/machine-market').MachineWorkloadV1 | null };
  /** A9 / M1: connected apps (Composio), behind EXPO_PUBLIC_COMPOSIO_CONNECT. */
  MyConnections: { tab?: string; ref?: string } | undefined;
  /** A6 (IOS-5): 带入与备份 — what bringing memory over is, and the way into the web page that does it. */
  MyImport: { tab?: string; ref?: string } | undefined;
  Scan: undefined;
  ReferralDashboard: undefined;
  Settings: undefined;
  CompanionSettings: undefined;
  ApiKeys: undefined;
  Account: undefined;
  MySkills: undefined;
  MyOrders: undefined;
  /** R13: 我的 → 钱包与预算 (the Agent's wallet and spending budget); never the sign-in wallet page. */
  MyWallet: { tab?: string; ref?: string } | undefined;
  /** R13 T-24: device rental and machine tasks, behind EXPO_PUBLIC_DEVICE_RENTAL_ENABLED (not registered with it off). */
  DeviceRental: undefined;
  WalletSetup: undefined;
  WalletBackup: undefined;
  NotificationCenter: undefined;
  ShareCard: ShareCardRouteParams;
  SocialListener: undefined;
  LocalAiModel: undefined;
  WearableHub: undefined;
  // Refactor additions (Sprint A/D):
  Subscribe: undefined;
  AxpCenter: undefined;
  AxpRewardShop: undefined;
  /** Pet Earning Flywheel — 萌宠收益中心（聚合 AXP + USDT 集市收入 + 分类/走势/明细）。 */
  PetEarnings: undefined;
  /** 全网机会日报 · 可转发海报（拉 /aggregation/digest/today，竖版长图 + 系统分享）。 */
  DigestPoster: undefined;
  /** 萌宠链上授权（Agent Protocol Stack 需求 6.1/6.2）：AP2 mandate 授权/撤销 + 链上动作记录。 */
  OnchainAuth: undefined;
  /** Agent 主权 · 授权中枢（S1）：权限档/限额/能力开关/模型音色/审计（env 门控，默认关）。
   *  agentAccountId 可省略 → 屏内经链上授权总览自动解析绑定的主宠 AgentAccount。 */
  SovereigntyControlPlane: { agentAccountId?: string } | undefined;
  // Sprint 4: Toy Binding
  ToyBinding: undefined;
  // P-9 Q1: re-home the orphaned pet screens here (T6.7). PetDetailSheet's
  // companion-action grid + several legacy call sites navigate to these;
  // before Q1 they pointed at unregistered route names and crashed at
  // runtime. Registered under Me so the 4-tab IA can reach them.
  PetWardrobe: undefined;
  SoulPicker: undefined;
  PetBreed: undefined;
  PetPlayground: undefined;
  PetSkinMarketplace: undefined;
  MemoryManagement: undefined;
  // Crypto-Native Agent Ops (Agent 自运营) — consumer + monitoring slice.
  AgentOpsHub: undefined;
  AgentOpsDueDiligence: undefined;
  AgentOpsMonitors: undefined;
  AgentOpsDeliverables: { taskId?: string } | undefined;
  AgentOpsReliability: undefined;
  AgentOpsEconomicStatus: { agentId?: string } | undefined;
  /** 元神 Soul Core L0 视图（六锚 + enforcedBy 诚实标记，flag 门控，默认关）。 */
  SoulCoreView: { agentId?: string } | undefined;
  /** L8-6 S11b: where `agentrix://wallet-verified?state=…&account=…&chainId=…` lands (the wallet origin's address check). */
  AgentOwnWallet: { state?: string; account?: string; chainId?: string } | undefined;
};

export type DiscoverStackParamList = {
  DiscoverHome: undefined;
  Predict: undefined;
  // Market screens
  Marketplace: undefined;
  SkillDetail: { skillId: string; skillName: string };
  Checkout: { skillId: string; skillName?: string };
  TaskMarket: undefined;
  TaskDetail: { taskId: string };
  PublishTask: undefined;
  PostTask: undefined;
  CreateLink: { skillId: string; skillName: string; skillPrice?: number; skillPriceUnit?: string };
  SkillInstall: { skillId: string; skillName: string };
  ShareCard: ShareCardRouteParams;
  // Social screens
  Feed: undefined;
  PostDetail: { postId: string };
  ShowcaseDetail: { postId: string };
  UserProfile: { userId: string };
  SocialListener: undefined;
};

export type TeamStackParamList = {
  TeamDashboard: undefined;
  TeamApprovalDetail: { notificationId: string; title: string };
  TeamSpace: undefined;
  TeamInvite: { workspaceId: string; workspaceName: string };
  TeamAgentAccounts: undefined;
  TaskBoard: undefined;
  TaskDetail: { taskId: string };
  AgentProfile: {
    agentId: string;
    codename: string;
    name: string;
    status: string;
    modelTier: string;
  };
};

// ── New 4-Tab Stacks (Sprint A) ────────────────────────────────────────────

/**
 * 🏠 Home Stack — 主宠陪伴仪表（Pet-as-Agent home dashboard）
 * Contains: HomeScreen + pet drawer entries (Wallet/Memory/Skills/Play/Wardrobe/Soul/Breed/Identity/Creator/Permissions/Space)
 * Plus Co-Raising (共养) multiplayer entries.
 */
export type HomeStackParamList = {
  HomeRoot: undefined;
  // Pet drawer (10 entries)
  PetCompanion: undefined;
  PetSkills: undefined;
  PetTasks: undefined;
  PetWallet: undefined;
  PetWalletBalance: { agentAccountId: string; agentName: string };
  PetMemory: undefined;
  PetMemoryDreaming: undefined;
  PetMemoryLogs: undefined;
  PetPlay: undefined;
  PetWardrobe: undefined;
  PetSoul: undefined;
  PetBreed: undefined;
  PetIdentity: undefined;
  PetCreator: undefined;
  PetCameraScan: undefined;
  NftMint: undefined;
  PetPermissions: { agentAccountId?: string } | undefined;
  PetSpace: { spaceId: string; spaceName: string };
  PetTeam: undefined;
  PetWorkflow: undefined;
  PetWorkflowDetail: { workflowId?: string };
  // Co-Raising (multiplayer Phase 1 α)
  CoRaisingInvite: undefined;
  CoRaisingLanding: { token?: string };
  CoRaisingActivity: undefined;
  // Plan Approval (legacy reused)
  PlanApproval: undefined;
};

/**
 * 🔮 Summon Stack — 多宠 × 场景会话中心
 * The conversational Agent is called "Summon" here — "召唤主宠对话".
 * Multi-session tabs handled inside SummonScreen, not via stack.
 */
export type SummonStackParamList = {
  SummonRoot: { sessionId?: string } | undefined;
  VoiceChat: { instanceId?: string; instanceName?: string };
};

/**
 * 🎪 Plaza Stack — 单层交易市场(集市)。
 *
 * 根屏 `MarketplaceScreen` 同屏切 5 段(赛事预测/技能/任务/宠物/资源),
 * 其余路由为各段二级详情/结算屏。
 *
 * 广场(Feed/Messaging/GreetingCard)与玩乐(Play/Predict/PredictionMarket/
 * EventsCenter/PhotoMimic/CoRaising)已整体下线 —— 移除其集市内路由
 * (agentrix-marketplace-tab-refactor task 10)。
 */
export type PlazaStackParamList = {
  PlazaRoot: undefined;
  // Skills market
  Skills: undefined;
  SkillDetail: { skillId: string; skillName: string };
  Checkout: { skillId: string; skillName?: string };
  SkillInstall: { skillId: string; skillName: string };
  // Tasks market
  Tasks: undefined;
  TaskDetail: { taskId: string };
  PostTask: undefined;
  // Pets market (Phase 1 MVP = Skin Auction)
  Pets: undefined;
  PetsSkins: undefined;
  SkinAuctionDetail: { auctionId: string };
  PetAuctionDetail: { auctionId: string };
  // Share card generator
  ShareCard: ShareCardRouteParams;
  CreateLink: { skillId: string; skillName: string; skillPrice?: number; skillPriceUnit?: string };
  // Toy custom
  ToyCustom: undefined;
};

// ── Main Tab (P-9 Companion Redesign T2.2: 4 visible only, no hidden legacies) ──

export type MainTabParamList = {
  // 🌍 World — World Engine + create digital character (default initial route)
  World: undefined;
  // 🔮 Summon — multi-session conversation surface
  Summon: undefined;
  // 🎪 Plaza — feed / market / messaging / play
  Plaza: undefined;
  // 👤 Me — user, wallet, settings, companion settings, etc.
  Me: undefined;
};

// Re-export WorldStackParamList from the navigator file for cross-tab nav typing.
export type { WorldStackParamList } from './WorldStackNavigator';

export type RootStackParamList = {
  Auth: undefined;
  InvitationGate: undefined;
  Onboarding: undefined;
  Main: undefined;
};
