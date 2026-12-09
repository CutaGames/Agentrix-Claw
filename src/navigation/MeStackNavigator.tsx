import React from 'react';
import { Platform, Text, TouchableOpacity } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { MeStackParamList } from './types';
import { colors } from '../theme/colors';
import { ProfileScreen } from '../screens/me/ProfileScreen';
import { ReferralDashboardScreen } from '../screens/me/ReferralDashboardScreen';
import { ClawSettingsScreen } from '../screens/me/ClawSettingsScreen';
import { CompanionSettingsScreen } from '../screens/me/CompanionSettingsScreen';
import { ApiKeysScreen } from '../screens/me/ApiKeysScreen';
import { AccountScreen } from '../screens/AccountScreen';
import { MySkillsScreen } from '../screens/me/MySkillsScreen';
import { MyOrdersScreen } from '../screens/me/MyOrdersScreen';
import { NotificationCenterScreen } from '../screens/notifications/NotificationCenterScreen';
import { ShareCardScreen } from '../screens/ShareCardScreen';
import { WalletBackupScreen } from '../screens/me/WalletBackupScreen';
import { WalletSetupScreen } from '../screens/me/WalletSetupScreen';
import { SocialListenerScreen } from '../screens/social/SocialListenerScreen';
import { ScanScreen } from '../screens/me/ScanScreen';
import { LocalAiModelScreen } from '../screens/me/LocalAiModelScreen';
import { WearableHubScreen } from '../screens/agent/WearableHubScreen';
import { SubscribePlanScreen } from '../screens/me/SubscribePlanScreen';
import { AxpCenterScreen } from '../screens/me/AxpCenterScreen';
import { AxpRewardShopScreen } from '../screens/me/AxpRewardShopScreen';
import { PetEarningsScreen } from '../screens/me/PetEarningsScreen';
import { DigestPosterScreen } from '../screens/me/DigestPosterScreen';
import { OnchainAuthScreen } from '../screens/me/OnchainAuthScreen';
import { SovereigntyControlPlaneScreen } from '../screens/me/SovereigntyControlPlaneScreen';
import { ToyBindingScreen } from '../screens/me/ToyBindingScreen';
import { MyConnectionsScreen } from '../screens/four-zone/MyConnectionsScreen';
import { MyImportScreen } from '../screens/four-zone/MyImportScreen';
import { COMPOSIO_CONNECT_MOBILE_ENABLED } from '../services/composioConnect';
import { MOBILE_M0_ENABLED } from '../services/mobileM0';
// P-9 Q1 — re-home orphaned pet screens (T6.7). These exist as components
// but were not mounted in any navigator after the legacy PetStack was
// deleted, so PetDetailSheet navigation to them crashed at runtime.
import { WardrobeScreen } from '../screens/pet/WardrobeScreen';
import { SoulPickerScreen } from '../screens/pet/SoulPickerScreen';
import { BreedScreen } from '../screens/pet/BreedScreen';
import { PetPlaygroundScreen } from '../screens/pet/PetPlaygroundScreen';
import { SkinMarketplaceScreen } from '../screens/pet/SkinMarketplaceScreen';
import { MemoryManagementScreen } from '../screens/agent/MemoryManagementScreen';
import { AgentOpsHubScreen } from '../screens/agent-ops/AgentOpsHubScreen';
import { DueDiligenceScreen } from '../screens/agent-ops/DueDiligenceScreen';
import { MonitorsScreen } from '../screens/agent-ops/MonitorsScreen';
import { DeliverablesScreen } from '../screens/agent-ops/DeliverablesScreen';
import { ReliabilityScreen } from '../screens/agent-ops/ReliabilityScreen';
import { AgentEconomicStatusScreen } from '../screens/agent-ops/AgentEconomicStatusScreen';
import { SoulCoreViewScreen } from '../screens/soul-core/SoulCoreViewScreen';
import { AgentOwnWalletScreen } from '../screens/agent/AgentOwnWalletScreen';
import { ownWalletMobileEnabledV1, OWN_WALLET_MOBILE_COPY_V1 } from '../services/ownWallet';
import { useI18n } from '../stores/i18nStore';
import { MyHomeScreen } from '../screens/four-zone/MyHomeScreen';
import { tabPageLayout } from '../components/ScreenShell';
import { AppearanceScreen } from '../screens/four-zone/AppearanceScreen';
import { MyDevicesScreen } from '../screens/four-zone/MyDevicesScreen';
import { MyWalletScreen } from '../screens/four-zone/MyWalletScreen';
import { DeviceRentalScreen } from '../screens/four-zone/DeviceRentalScreen';
import { DEVICE_RENTAL_COPY, DEVICE_RENTAL_MOBILE_ENABLED } from '../services/deviceRental';
import { MyThingsScreen } from '../screens/four-zone/MyThingsScreen';
import { AddThingScreen } from '../screens/four-zone/AddThingScreen';
import { ThingDetailScreen } from '../screens/four-zone/ThingDetailScreen';
import { DisclosureCardsScreen } from '../screens/four-zone/DisclosureCardsScreen';
import { WantedScreen } from '../screens/four-zone/WantedScreen';
import { DEVICE_ASSETS_MOBILE_ENABLED } from '../services/deviceAssets';
import { MachineMarketScreen } from '../screens/four-zone/MachineMarketScreen';
import { MachineOfferScreen } from '../screens/four-zone/MachineOfferScreen';
import { MACHINE_MARKET_COPY, MACHINE_MARKET_MOBILE_ENABLED } from '../services/machineMarket';
import { accountOnlyLayout } from './accountOnly';
import { TwinPageBack } from './four-zone/TwinPageBack';
import { jsBackScreenOptions } from './JsHeaderBack';
import { navF4StackOverrides } from './navF4Probe';
import { navZone, type NavLabel } from './navCatalog';

const Stack = createNativeStackNavigator<MeStackParamList>();

// A page opened from a 我的 row is titled with that row's words, which live in the shared catalog (C-14).
function myRowTitle(row: string): NavLabel {
  return navZone('my').tabs.find((tab) => tab.id === row)?.label ?? navZone('my').label;
}

/** A guest (「先逛逛」) can open settings kept on the phone, scanning (the guest trial) and the notice list. */
const meAccountOnly = accountOnlyLayout(['Appearance', 'Settings', 'Scan', 'NotificationCenter']);
/** C-85 #3 ④: 设备 opened from 需要你's 「先做这几件事」 carries `back` and goes back there, like a 分身 page (M-21). */
const meScreenLayout = ({ route, children }: { route: { name: string }; children: React.ReactElement }) =>
  meAccountOnly({ route, children: <TwinPageBack>{children}</TwinPageBack> });

/**
 * `initialRouteName` lets the four-zone IA (M1-d) open 我的 on the
 * catalog-driven MyHome instead of the legacy Profile menu, while keeping
 * every Me route registered so existing in-screen navigation still resolves.
 */
export function MeStackNavigator({ initialRouteName }: { initialRouteName?: keyof MeStackParamList } = {}) {
  const { t } = useI18n();

  return (
    <Stack.Navigator id={undefined}
      initialRouteName={initialRouteName}
      screenLayout={meScreenLayout}
      screenOptions={({ navigation, route }) => ({
        headerStyle: { backgroundColor: colors.bgSecondary },
        headerTintColor: colors.textPrimary,
        contentStyle: { backgroundColor: colors.bgPrimary },
        headerShadowVisible: false,
        // C-80 #4 ③: iOS wrote the previous page's route name (「MyHome」) next to the back arrow of a page opened from a page with no title.
        headerBackButtonDisplayMode: 'minimal',
        // C-103 #3: on iOS every pushed page goes back with a JS goBack, else to 我的 (jsBack.ts); Android keeps the native back.
        // A5-26: the home is the stack's first page (MyHome in the four-zone build, Profile where the stack is mounted bare).
        ...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback: initialRouteName ?? 'Profile', label: t({ en: 'Back', zh: '返回' }), color: colors.textPrimary }),
        // fix8 F-4: nothing unless a Metro run sets EXPO_PUBLIC_NAV_F4_* (navF4Probe.ts).
        ...navF4StackOverrides(),
      })}
    >
      {/* O-22: the old 我的 menu and the pages only it opened, and the second copies of the notice list and the scanner:
          not registered in M0 builds (mobileM0.ts MOBILE_M0_MERGED_ME_SCREENS); their links open what replaced them. */}
      {MOBILE_M0_ENABLED ? null : (
        <>
          <Stack.Screen name="Profile" component={ProfileScreen} options={{ title: t({ en: 'Me', zh: '我的' }) }} />
          <Stack.Screen name="Scan" component={ScanScreen} options={{ title: t({ en: 'Scan & Create', zh: '扫描与生成' }) }} />
          <Stack.Screen name="ReferralDashboard" component={ReferralDashboardScreen} options={{ title: t({ en: 'Referrals & Earnings', zh: '推广与收益' }) }} />
          <Stack.Screen name="Account" component={AccountScreen} options={{ title: t({ en: 'Account', zh: '账户' }) }} />
          <Stack.Screen name="MySkills" component={MySkillsScreen} options={{ title: t({ en: 'My Skills', zh: '我的技能' }) }} />
          <Stack.Screen name="MyOrders" component={MyOrdersScreen} options={{ title: t({ en: 'My Orders', zh: '我的订单' }) }} />
          <Stack.Screen name="WalletSetup" component={WalletSetupScreen} options={{ title: t({ en: 'Wallet Setup', zh: '钱包设置' }) }} />
          <Stack.Screen name="WalletBackup" component={WalletBackupScreen} options={{ title: t({ en: 'Wallet Backup', zh: '钱包备份' }) }} />
          <Stack.Screen name="NotificationCenter" component={NotificationCenterScreen} options={{ title: t({ en: 'Notifications', zh: '通知' }) }} />
          <Stack.Screen name="SocialListener" component={SocialListenerScreen} options={{ title: t({ en: 'Social Listener', zh: '社交监听' }) }} />
        </>
      )}
      {/* M-01: no header, so the shell keeps the page below the status bar. */}
      <Stack.Screen name="MyHome" component={MyHomeScreen} options={{ headerShown: false }} layout={tabPageLayout} />
      <Stack.Screen name="Appearance" component={AppearanceScreen} options={{ title: t(myRowTitle('appearance')) }} />
      <Stack.Screen name="MyDevices" component={MyDevicesScreen} options={{ title: t(myRowTitle('devices')) }} />
      {/* L9 S16 "My things": registered only in builds with EXPO_PUBLIC_DEVICE_ASSETS_ENABLED=1 (deviceAssets.ts). */}
      {DEVICE_ASSETS_MOBILE_ENABLED ? (
        <>
          <Stack.Screen name="MyThings" component={MyThingsScreen} options={{ title: t({ en: 'My things', zh: '我的东西' }) }} />
          <Stack.Screen name="AddThing" component={AddThingScreen} options={{ title: t({ en: 'Add a thing', zh: '加一件' }) }} />
          <Stack.Screen name="ThingDetail" component={ThingDetailScreen} options={{ title: t({ en: 'Thing', zh: '这件东西' }) }} />
          <Stack.Screen name="DisclosureCards" component={DisclosureCardsScreen} options={{ title: t({ en: 'Places and times', zh: '地点和时间' }) }} />
          <Stack.Screen name="Wanted" component={WantedScreen} options={{ title: t({ en: "I'm looking for", zh: '我在找' }) }} />
        </>
      ) : null}
      {/* Machine economy stage 1: registered only in builds with EXPO_PUBLIC_MACHINE_MARKET_ENABLED=1 (machineMarket.ts). */}
      {MACHINE_MARKET_MOBILE_ENABLED ? (
        <>
          <Stack.Screen name="MachineMarket" component={MachineMarketScreen} options={{ title: t(MACHINE_MARKET_COPY.marketTitle) }} />
          <Stack.Screen name="MachineOffer" component={MachineOfferScreen} options={{ title: t(MACHINE_MARKET_COPY.offerTitle) }} />
        </>
      ) : null}
      {/* C-94 #4 ①: its own JS back is now the stack's (screenOptions, C-103 #3), testID my-import-back kept. */}
      <Stack.Screen name="MyImport" component={MyImportScreen} options={{ title: t(myRowTitle('import')) }} />
      {COMPOSIO_CONNECT_MOBILE_ENABLED ? (
        <Stack.Screen name="MyConnections" component={MyConnectionsScreen} options={{ title: t(myRowTitle('connections')) }} />
      ) : null}
      <Stack.Screen name="Settings" component={ClawSettingsScreen} options={{ title: t(myRowTitle('settings')) }} />
      <Stack.Screen name="CompanionSettings" component={CompanionSettingsScreen} options={{ title: t({ en: 'Companion Settings', zh: '陪伴设置' }) }} />
      <Stack.Screen name="ApiKeys" component={ApiKeysScreen} options={{ title: t({ en: 'AI accounts & keys', zh: 'AI 账号与密钥' }) }} />
      {/* R13 (inventory 3.1 #2): the sign-in page's 连接钱包 is not in this stack: a signature there
          signs in as the wallet's account. 我的 → 钱包 is MyWallet, which never signs and never changes who is signed in. */}
      <Stack.Screen name="MyWallet" component={MyWalletScreen} options={{ title: t(myRowTitle('wallet')) }} />
      {DEVICE_RENTAL_MOBILE_ENABLED ? (
        <Stack.Screen name="DeviceRental" component={DeviceRentalScreen} options={{ title: t(DEVICE_RENTAL_COPY.title) }} />
      ) : null}
      <Stack.Screen name="ShareCard" component={ShareCardScreen} options={{ title: t({ en: 'Share', zh: '分享' }) }} />
      <Stack.Screen name="LocalAiModel" component={LocalAiModelScreen} options={{ title: t({ en: 'On-device models', zh: '本机模型' }) }} />
      <Stack.Screen name="WearableHub" component={WearableHubScreen} options={{ title: t({ en: 'Wearable Devices', zh: '可穿戴设备' }) }} />
      <Stack.Screen name="Subscribe" component={SubscribePlanScreen} options={{ title: t(myRowTitle('plan')) }} />
      <Stack.Screen name="OnchainAuth" component={OnchainAuthScreen} options={{ title: t({ en: 'On-chain Authorization', zh: '链上授权' }) }} />
      {/* C-85 #3 ① / C-89 #6 (iOS): the native back arrow and the swipe popped this page natively while the JS route stayed,
          so the page came straight back, scrolled to the top; a JS pop (tapping the 我的 tab) worked. Its JS back (FIX-5) is now
          the stack's (screenOptions, C-103 #3), testID permissions-back kept. */}
      <Stack.Screen name="SovereigntyControlPlane" component={SovereigntyControlPlaneScreen} options={{ title: t(myRowTitle('permissions')) }} />
      <Stack.Screen name="ToyBinding" component={ToyBindingScreen} options={{ title: t({ en: 'Devices', zh: '设备管理' }) }} />

      {/* Old directions (AXP points, pet earnings, the digest, the re-homed pet screens from P-9 Q1): not registered in M0 builds (mobileM0.ts). */}
      {MOBILE_M0_ENABLED ? null : (
        <>
          <Stack.Screen name="AxpCenter" component={AxpCenterScreen} options={{ title: t({ en: 'AXP Center', zh: 'AXP 中心' }) }} />
          <Stack.Screen name="PetEarnings" component={PetEarningsScreen} options={{ title: t({ en: 'Earnings Center', zh: '收益中心' }) }} />
          <Stack.Screen name="DigestPoster" component={DigestPosterScreen} options={{ title: t({ en: 'Daily Digest', zh: '机会日报' }) }} />
          <Stack.Screen name="AxpRewardShop" component={AxpRewardShopScreen} options={{ title: t({ en: 'Redeem Shop', zh: '兑换中心' }) }} />
          <Stack.Screen name="PetWardrobe" component={WardrobeScreen} options={{ title: t({ en: 'Wardrobe', zh: '衣柜' }) }} />
          <Stack.Screen name="SoulPicker" component={SoulPickerScreen} options={{ title: t({ en: 'Soul', zh: '灵魂' }) }} />
          <Stack.Screen name="PetBreed" component={BreedScreen} options={{ title: t({ en: 'Breed', zh: '繁育' }) }} />
          <Stack.Screen name="PetPlayground" component={PetPlaygroundScreen} options={{ title: t({ en: 'Playground', zh: '玩乐' }) }} />
          <Stack.Screen name="PetSkinMarketplace" component={SkinMarketplaceScreen} options={{ title: t({ en: 'Skin Market', zh: '皮肤市场' }) }} />
        </>
      )}
      <Stack.Screen name="MemoryManagement" component={MemoryManagementScreen} options={{ title: t(myRowTitle('identity')) }} />

      {/* Crypto-Native Agent Ops (Agent 自运营) */}
      <Stack.Screen name="AgentOpsHub" component={AgentOpsHubScreen} options={{ title: t({ en: 'Agent Ops', zh: 'Agent 自运营' }) }} />
      <Stack.Screen name="AgentOpsDueDiligence" component={DueDiligenceScreen} options={{ title: t({ en: 'Due Diligence', zh: '尽职调查' }) }} />
      <Stack.Screen name="AgentOpsMonitors" component={MonitorsScreen} options={{ title: t({ en: 'Monitors', zh: '监控告警' }) }} />
      <Stack.Screen name="AgentOpsDeliverables" component={DeliverablesScreen} options={{ title: t({ en: 'Deliverables', zh: '交付物' }) }} />
      <Stack.Screen name="AgentOpsReliability" component={ReliabilityScreen} options={{ title: t({ en: 'Reliability', zh: '可靠性指标' }) }} />
      <Stack.Screen name="AgentOpsEconomicStatus" component={AgentEconomicStatusScreen} options={{ title: t({ en: 'Economic Status', zh: '经济身份状态' }) }} />
      <Stack.Screen
        name="SoulCoreView"
        component={SoulCoreViewScreen}
        options={({ navigation }) => ({
          title: t({ en: 'Trust & reputation', zh: '信任与信誉' }),
          headerBackVisible: false,
          headerLeft: () => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t({ en: 'Back to Me', zh: '返回我的' })}
              testID="soul-core-back"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              onPress={() => {
                if (navigation.canGoBack()) navigation.goBack();
                // O-22: the 我的 home; the old Profile menu is not registered in M0 builds.
                else navigation.navigate('MyHome');
              }}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '600' }}>
                ‹ {t({ en: 'Back', zh: '返回' })}
              </Text>
            </TouchableOpacity>
          ),
        })}
      />
      {/* L8-6 S11b: the landing of the wallet origin's address-check deep link; only with the phone switch on. */}
      {ownWalletMobileEnabledV1() ? (
        <Stack.Screen name="AgentOwnWallet" component={AgentOwnWalletScreen} options={{ title: t(OWN_WALLET_MOBILE_COPY_V1.verifyTitle) }} />
      ) : null}
    </Stack.Navigator>
  );
}
