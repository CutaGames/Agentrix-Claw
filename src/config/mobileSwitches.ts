/**
 * O-29 (1.5.4): the phone's build switch registry. Every `process.env.EXPO_PUBLIC_*` name the app code reads is here,
 * with the feature it belongs to, what the code does when the build sets nothing, the value
 * .github/workflows/build-apk.yml gives the formal package (build/mobile-release-film-*) and the staging preview
 * (build/mobile-four-zone-staging-*), and when the switch should go.
 *
 * Readings (src/services/buildSwitchDefaults.ts):
 * - 'switch': off unless the build says exactly '1' (`switchedOn`, or a helper that returns `value === '1'`);
 * - 'default-on': on unless the build says '0' or 'false' (`onUnlessSwitchedOff`, O-05);
 * - 'test': a test-build or local-debugging switch, also exactly '1', never set on a formal package;
 * - 'setting': not a switch, a value (an address, a key, a word list, a number); read as is.
 *
 * `release` / `staging`: the string the build job env gives that ref ('' = set but empty, which is off); null when the
 * workflow does not set the name at all, so the code default applies. `filmSince`: the first released phone version
 * whose formal package had it at '1' (from build-apk.yml at the 1.5.0–1.5.3 release commits).
 *
 * src/services/__tests__/mobileSwitchRegistry.test.ts checks that every read is listed, that every read uses its
 * entry's reading, and that `release` / `staging` match build-apk.yml. A new EXPO_PUBLIC_* name needs a row here,
 * with code default off (common.md); one the workflow sets also needs its value in both columns.
 */

export type MobileSwitchKind = 'switch' | 'default-on' | 'test' | 'setting';

export interface MobileSwitchEntry {
  name: string;
  /** 属于哪个功能 */
  feature: string;
  kind: MobileSwitchKind;
  /** 什么都不设时 */
  codeDefault: string;
  /** build-apk.yml, build/mobile-release-film-* */
  release: string | null;
  /** build-apk.yml, build/mobile-four-zone-staging-* */
  staging: string | null;
  /** 第一个正式包里是 '1' 的版本 */
  filmSince?: string;
  /** 计划什么时候删 */
  removal: string;
}

const OFF = '关';
const ON = '开';
const AFTER_ONE_VERSION = '在生产开满一个版本（1.5.2 起），可以改成代码默认开、删掉开关（第二波或以后）';
const AFTER_154 = '1.5.3 才在正式包打开；1.5.4 发出、开满一个版本后改成代码默认开、删掉开关';
const STAGING_ONLY = '只在预发布打开；正式包打开并开满一个版本后再删';
const NEVER_SET = '没有任何包设过：功能要上就在 build-apk.yml 两列写值；不要了就连同读它的代码一起删（O-26）';
const WITH_O27 = '和 O-27（只留四区导航、停掉 baseline 包）一起删';
const SETTING = '是一个值，不是开关；不删';

export const MOBILE_SWITCHES: readonly MobileSwitchEntry[] = [
  // ── navigation and builds ────────────────────────────────────────────────────────────────────────────
  // O-27 (1.5.4, debt2): EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA, EXPO_PUBLIC_MOBILE_AGENT_FIRST_IA and
  // EXPO_PUBLIC_MAESTRO_DISABLE_COMPANION are deleted with the old navigators; the four-zone IA is the only one.
  { name: 'EXPO_PUBLIC_MOBILE_M0', feature: 'M0（需要你、旧方向没有入口），O-05 起代码默认开', kind: 'default-on', codeDefault: ON, release: '1', staging: '1', filmSince: '1.5.0', removal: WITH_O27 },
  { name: 'EXPO_PUBLIC_MOBILE_AGENT_ECONOMY_V1', feature: '旧 v6 导航的 Agent 经济开关（只有 baseline 包设）', kind: 'switch', codeDefault: OFF, release: '0', staging: '0', removal: WITH_O27 },
  { name: 'EXPO_PUBLIC_MOBILE_V6_IA', feature: '旧 v6 导航', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_MOBILE_TRUST_LOOP', feature: '旧 v6 导航的信任环', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_MOBILE_SOUL_CARD_NFC', feature: '旧 v6 导航的 NFC 卡', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_STAGING_SWITCH', feature: '「连接预发布」开关（REQ-mobile-080），正式包由 CI 拒绝', kind: 'test', codeDefault: OFF, release: '', staging: '1', removal: '预发布包一直要用；不删' },
  { name: 'EXPO_PUBLIC_MAESTRO_E2E', feature: 'Maestro 界面测试包（自动登录、停动画）', kind: 'test', codeDefault: OFF, release: '0', staging: '0', removal: '测试包一直要用；不删' },
  { name: 'EXPO_PUBLIC_NAV_F4_ANIMATION', feature: 'F-4 排查：返回动画换成 none / fade（只在模拟器上用）', kind: 'setting', codeDefault: '不改动画', release: null, staging: null, removal: 'F-4 在真机上查完就删（O-34）' },
  { name: 'EXPO_PUBLIC_NAV_F4_FREEZE', feature: 'F-4 排查：不在屏幕上的页冻结（只在模拟器上用）', kind: 'test', codeDefault: OFF, release: null, staging: null, removal: 'F-4 在真机上查完就删（O-34）' },
  { name: 'EXPO_PUBLIC_NAV_F4_TOUCH_LOG', feature: 'F-4 排查：记下每次点击（只在模拟器上用）', kind: 'test', codeDefault: OFF, release: null, staging: null, removal: 'F-4 在真机上查完就删（O-34）' },
  { name: 'EXPO_PUBLIC_PHONE_DEVICE_KEY', feature: '这台手机自己的设备钥匙（REQ-mobile-097），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },

  // ── film and owner features ─────────────────────────────────────────────────────────────────────────
  { name: 'EXPO_PUBLIC_MOBILE_GLOBAL_PTT', feature: '各页签的按住说话', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_OWNER_FOLLOW_UPS', feature: '需要你里的跟进卡', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_OWNER_GOALS', feature: '「进行中」的目标卡（L6-3）', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_STANDING_GOALS', feature: '后台目标（L8 C1）', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_SHARE_PAGES', feature: '分享页（报价、计划、笔记做成链接，L6-2）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_SPEND_BUDGET_CARD', feature: '花钱上限卡（D1）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_SPEND_APPROVAL_CARD', feature: '付款批准卡（D2），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_TRUST_LADDER', feature: '信任阶梯（L6-6），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_SEED_INVITES', feature: '种子邀请（L6-11），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_MOBILE_PLAN_DECISION', feature: '伙伴计划的批准 / 拒绝（T-30），等 DESK-7，正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_COMPOSIO_CONNECT', feature: '连接的应用（Composio，O-12）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.3', removal: AFTER_154 },
  { name: 'EXPO_PUBLIC_AGENT_AUTOMATIONS', feature: '自动化列表和运行记录（O-12）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.3', removal: AFTER_154 },
  { name: 'EXPO_PUBLIC_SKILL_DISTILL', feature: '自动化长出来的技能草稿（L8 C2）', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_AGENT_MAILBOX', feature: 'Agent 邮箱，缺 AgentMail 钥匙、隐私页、名单门，正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_CHANNEL_INBOX', feature: '渠道收件箱（A2），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_AGENT_COLLABORATION', feature: '别人的 Agent 发来的请求（L6-1），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: STAGING_ONLY },
  { name: 'EXPO_PUBLIC_AGENT_COLLABORATION_PASS_PRESETS', feature: '协作请求里的通行证预设', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_AGENTRIX_OAUTH', feature: '用 Agentrix 登录过的应用（L8 3A）', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_MEMORY_PROPOSALS', feature: 'Agent 想记下的记忆（L8 1b）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_MEMORY_BROUGHT_IN', feature: '记忆中心「带进来的」（T-20）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.1', removal: AFTER_ONE_VERSION },

  // ── twin, pass, relationships ──────────────────────────────────────────────────────────────────────
  { name: 'EXPO_PUBLIC_AGENT_PASS', feature: '通行证（Agent 名片的分享）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_AGENT_PASS_ISSUE', feature: '在手机上新建通行证（T-23），要通行证开着', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.1', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_RELATIONSHIP_BOOK', feature: '关系簿', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_CARD_EXCHANGE', feature: '交换名片，要关系簿开着', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE', feature: '约个时间；邀请链接加朋友也看它', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE_SERIES', feature: '约个时间：每周固定', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE_PLACES', feature: '约个时间：地点', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE_MONEY', feature: '约个时间：账单卡（测试模式）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: '涉及钱：真钱放开（owner 批）以后再删' },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE_MONEY_CAP', feature: '约个时间：账单上限', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: '涉及钱：真钱放开（owner 批）以后再删' },
  { name: 'EXPO_PUBLIC_TWIN_HUDDLE_FILL', feature: '约个时间：人不够时带人来', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_ASK', feature: '分身帮你问一圈', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_ASK_DEVICE_PROOF', feature: '问一圈：在自己手机上确认答案；要设备钥匙，正式包不带钥匙，所以开着也不起作用', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: '和设备钥匙（EXPO_PUBLIC_PHONE_DEVICE_KEY）一起定：钥匙上正式包、开满一个版本后两者一起删' },
  { name: 'EXPO_PUBLIC_TWIN_FIND', feature: '分身帮你找人', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_FIND_DATING', feature: '找人：交友条件', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_FIND_CARD', feature: '找人：交友条件卡', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_FIND_MEET', feature: '找人：介绍以后见面', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_TELEGRAM', feature: 'Telegram 按钮（服务器没配机器人时不显示）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_TELEGRAM_GROUP', feature: 'Telegram 群卡，要 Telegram 开着', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_INTRODUCTIONS', feature: '转介（主人这边，A5）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_PRECHAT', feature: '转介前两个分身先聊，要转介开着', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_FAST_PATH_V1_ENABLED', feature: '分身快速创建的只读进度（L9 包 3）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_TWIN_VOICE_ELEVENLABS_ENABLED', feature: '分身的声音（ElevenLabs），盘点第 36 条这次不开', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },

  // ── account, devices, money ─────────────────────────────────────────────────────────────────────────
  { name: 'EXPO_PUBLIC_ACCOUNT_EXPORT', feature: '导出账号数据；读它的设置页（src/screens/SettingsScreen.tsx）没有注册，开着也看不到', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: '先给它一个能走到的入口（或和那一页一起删，O-26），再改成代码默认、删开关' },
  { name: 'EXPO_PUBLIC_ACCOUNT_EXPORT_BUSINESS_V1', feature: '导出生意数据，要账号导出开着；同一页，开着也看不到', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: '同 EXPO_PUBLIC_ACCOUNT_EXPORT' },
  { name: 'EXPO_PUBLIC_DEVICE_ASSETS_ENABLED', feature: '「我的东西」（L9 S16）', kind: 'switch', codeDefault: OFF, release: '1', staging: '1', filmSince: '1.5.0', removal: AFTER_ONE_VERSION },
  { name: 'EXPO_PUBLIC_DEVICE_MESH_ENABLED', feature: '设备和出租收入（只读），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '机器经济阶段 1 上线（O-21，owner 批）后再定' },
  { name: 'EXPO_PUBLIC_DEVICE_MARKET_ENABLED', feature: '设备护照（只读），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '机器经济阶段 1 上线（O-21，owner 批）后再定' },
  { name: 'EXPO_PUBLIC_MACHINE_MARKET_ENABLED', feature: '机器市场（me1e，E317），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '机器经济阶段 1 上线（O-21，owner 批）后再定' },
  { name: 'EXPO_PUBLIC_DEVICE_RENTAL_ENABLED', feature: '设备出租，正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '真钱和设备出租放开（owner 批）后再定' },
  { name: 'EXPO_PUBLIC_DEVICE_RENTAL_PAYMENT_ENABLED', feature: '设备出租付款（测试卡、测试网），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '真钱和设备出租放开（owner 批）后再定' },
  { name: 'EXPO_PUBLIC_AGENT_VAULT_SETUP_V1_ENABLED', feature: 'Agent 钱包设置（T-22），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '真钱放开（owner 批）后再定' },
  { name: 'EXPO_PUBLIC_SOUL_CORE_IDENTITY_VC_ENABLED', feature: '身份凭证（要钱包），正式包由 CI 拒绝', kind: 'switch', codeDefault: OFF, release: '', staging: '1', removal: '和钱包一起定' },
  { name: 'EXPO_PUBLIC_AGENT_OWN_WALLET_V1_ENABLED', feature: 'Agent 自己的钱包（L8-6）', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_AGENT_SHARE_GATE_V1_ENABLED', feature: '自己的钱包里的分享门，要钱包开着', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },
  { name: 'EXPO_PUBLIC_PRIVATE_VAULT_ENABLED', feature: '私密保险箱（手机缺 AES-GCM 库，开着也是关）', kind: 'switch', codeDefault: OFF, release: null, staging: null, removal: NEVER_SET },

  // ── values ───────────────────────────────────────────────────────────────────────────────────────────
  // O-26 (1.5.4, debt2): EXPO_PUBLIC_API_URL is deleted with the four old Agent pages that read it (plugins, MCP,
  // memory wiki, dreaming).
  { name: 'EXPO_PUBLIC_AGENT_WALLET_ORIGIN', feature: 'Agent 自己的钱包页的地址', kind: 'setting', codeDefault: '空（不显示钱包链接）', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_SENTRY_DSN', feature: '崩溃上报地址', kind: 'setting', codeDefault: '空（不上报）', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_REVENUECAT_API_KEY_IOS', feature: 'iOS 应用内购买的公开钥匙', kind: 'setting', codeDefault: '空（不开应用内购买）', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID', feature: '安卓应用内购买的公开钥匙', kind: 'setting', codeDefault: '空（不开应用内购买）', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_WAKE_WORD_ENABLED', feature: '唤醒词，先看 app.json extra.wakeWord', kind: 'setting', codeDefault: '开（app.json 写的）', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_WAKE_WORD_LABEL', feature: '唤醒词显示的名字', kind: 'setting', codeDefault: 'app.json 写的', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_WAKE_WORD_FALLBACK_PHRASES', feature: '唤醒词的备用说法', kind: 'setting', codeDefault: 'app.json 写的', release: null, staging: null, removal: SETTING },
  { name: 'EXPO_PUBLIC_WAKE_WORD_SENSITIVITY', feature: '唤醒词灵敏度', kind: 'setting', codeDefault: '0.65（app.json 写的）', release: null, staging: null, removal: SETTING },
];

export function mobileSwitch(name: string): MobileSwitchEntry | undefined {
  return MOBILE_SWITCHES.find((entry) => entry.name === name);
}
