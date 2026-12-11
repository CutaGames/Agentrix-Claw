/**
 * FourZoneTabNavigator — M1 skeleton of the 伙伴 / 事项 / 分身 / 我的 IA
 * (D3 / D14, product doc 5.3). The only navigator since 1.5.4 (O-27; no switch).
 *
 * - Tab and screen names match `fourZoneRoutes.ts` (tests check it).
 * - Labels come from the navigation catalog so every surface uses the same
 *   names (8.1).
 * - World / Summon / Plaza / Me stay as hidden routes so existing in-app
 *   calls and links keep resolving during rollout (D7: moved out of the
 *   default IA, not deleted).
 */
import React from 'react';
import { Platform, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useTheme';
import { useI18n } from '../../stores/i18nStore';
import { useNotificationStore } from '../../stores/notificationStore';
import { useAuthStore } from '../../stores/authStore';
import { SummonStackNavigator } from '../SummonStackNavigator';
import { WorldStackNavigator } from '../WorldStackNavigator';
import { PlazaStackNavigator } from '../PlazaStackNavigator';
import { MeStackNavigator } from '../MeStackNavigator';
import { NAV_CATALOG } from '../navCatalog';
import { FOUR_ZONE_HIDDEN_TAB_OPTIONS, FOUR_ZONE_TAB_BACK_BEHAVIOR } from './fourZoneRoutes';
import { DesktopControlScreen } from '../../screens/agent/DesktopControlScreen';
import { MattersHomeScreen } from '../../screens/four-zone/MattersHomeScreen';
import { MattersScheduleScreen } from '../../screens/four-zone/MattersScheduleScreen';
import { TwinHomeScreen } from '../../screens/four-zone/TwinHomeScreen';
import { TwinIncomeScreen } from '../../screens/four-zone/TwinIncomeScreen';
import { TwinPassportScreen } from '../../screens/four-zone/TwinPassportScreen';
import { TwinStatusScreen } from '../../screens/four-zone/TwinStatusScreen';
import { TwinChannelsScreen } from '../../screens/four-zone/TwinChannelsScreen';
import { TwinChannelMessagesScreen } from '../../screens/four-zone/TwinChannelMessagesScreen';
import { CHANNEL_INBOX_ENABLED } from '../../services/channelInbox';
import { TwinAutomationsScreen } from '../../screens/four-zone/TwinAutomationsScreen';
import { AGENT_AUTOMATIONS_ENABLED } from '../../services/agentAutomations';
import { TwinVoiceScreen } from '../../screens/four-zone/TwinVoiceScreen';
import { TWIN_VOICE_ENABLED } from '../../services/twinVoice';
import { TwinQrScreen, type TwinQrParams } from '../../screens/four-zone/TwinQrScreen';
import { TwinShareScreen, type TwinShareParams } from '../../screens/four-zone/TwinShareScreen';
import { TwinAnswersScreen } from '../../screens/four-zone/TwinAnswersScreen';
import { BuyerOrdersScreen } from '../../screens/four-zone/BuyerOrdersScreen';
import { TwinEveryoneEditScreen } from '../../screens/four-zone/TwinEveryoneEditScreen';
import { TwinEveryoneReviewScreen } from '../../screens/four-zone/TwinEveryoneReviewScreen';
import { TwinEveryonePublishScreen } from '../../screens/four-zone/TwinEveryonePublishScreen';
import { TwinLeadsScreen } from '../../screens/four-zone/TwinLeadsScreen';
import { TwinBookingsScreen } from '../../screens/four-zone/TwinBookingsScreen';
import {
  MOBILE_M0_ENABLED,
  MOBILE_M0_NEEDS_YOU_LABEL,
  MOBILE_M0_TAB_ICONS,
  mobileM0NeedsYouTabLabel,
  mobileM0Registers,
} from '../../services/mobileM0';
import { GLOBAL_PTT_ENABLED } from '../../services/pushToTalk';
import { AGENT_MAILBOX_ENABLED } from '../../services/agentMailbox';
import { TwinMailboxScreen } from '../../screens/four-zone/TwinMailboxScreen';
import { TwinRelationshipsScreen } from '../../screens/four-zone/TwinRelationshipsScreen';
import { RELATIONSHIP_BOOK_ENABLED } from '../../services/relationshipBook';
import { TwinCardExchangeScreen } from '../../screens/four-zone/TwinCardExchangeScreen';
import { CARD_EXCHANGE_ENABLED } from '../../services/cardExchange';
import { TwinHuddleDetailScreen } from '../../screens/four-zone/TwinHuddleDetailScreen';
import { TwinHuddleListScreen } from '../../screens/four-zone/TwinHuddleListScreen';
import { TwinHuddleSettingsScreen } from '../../screens/four-zone/TwinHuddleSettingsScreen';
import { TwinHuddleStartScreen } from '../../screens/four-zone/TwinHuddleStartScreen';
import { TwinFriendInviteScreen } from '../../screens/four-zone/TwinFriendInviteScreen';
import { TWIN_HUDDLE_ENABLED } from '../../services/twinHuddle';
import { TWIN_FRIENDS_ENABLED } from '../../services/twinFriends';
import type { TwinHuddleStartPreset } from '../../services/twinHuddleView';
import { TwinHuddleSeriesDetailScreen } from '../../screens/four-zone/TwinHuddleSeriesDetailScreen';
import { TwinHuddleSeriesStartScreen } from '../../screens/four-zone/TwinHuddleSeriesStartScreen';
import { TWIN_HUDDLE_SERIES_ENABLED } from '../../services/twinHuddleSeries';
import { TwinHuddleFillInviteScreen } from '../../screens/four-zone/TwinHuddleFillInviteScreen';
import { TWIN_HUDDLE_FILL_ENABLED } from '../../services/twinHuddleFill';
import { TwinAskListScreen } from '../../screens/four-zone/TwinAskListScreen';
import { TwinAskStartScreen } from '../../screens/four-zone/TwinAskStartScreen';
import { TwinAskDetailScreen } from '../../screens/four-zone/TwinAskDetailScreen';
import { TwinAskSettingsScreen } from '../../screens/four-zone/TwinAskSettingsScreen';
import { TWIN_ASK_ENABLED } from '../../services/twinAsk';
import { TwinFindListScreen } from '../../screens/four-zone/TwinFindListScreen';
import { TwinFindStartScreen } from '../../screens/four-zone/TwinFindStartScreen';
import { TwinFindDetailScreen } from '../../screens/four-zone/TwinFindDetailScreen';
import { TwinFindIntroScreen } from '../../screens/four-zone/TwinFindIntroScreen';
import { TWIN_FIND_ENABLED } from '../../services/twinFind';
import { TwinReferralsScreen } from '../../screens/four-zone/TwinReferralsScreen';
import { TwinReferralStartScreen } from '../../screens/four-zone/TwinReferralStartScreen';
import { TwinPeersScreen } from '../../screens/four-zone/TwinPeersScreen';
import { TwinPrechatSettingsScreen } from '../../screens/four-zone/TwinPrechatSettingsScreen';
import { TWIN_PRECHAT_ENABLED } from '../../services/twinPrechat';
import { INTRODUCTIONS_ENABLED } from '../../services/introductions';
import { GlobalPushToTalk } from '../../components/GlobalPushToTalk';
import { tabPageLayout } from '../../components/ScreenShell';
import { accountOnlyLayout } from '../accountOnly';
import { TwinPageBack } from './TwinPageBack';
import { jsBackScreenOptions } from '../JsHeaderBack';
import { navF4StackOverrides } from '../navF4Probe';
import { useNeedsYouBadge } from './useNeedsYouBadge';
import type { TwinBackTo } from './twinBackTo';

type FourZoneTabParamList = {
  Companion: undefined;
  Matters: undefined;
  Twin: undefined;
  My: undefined;
  World: undefined;
  Summon: undefined;
  Plaza: undefined;
};
type CompanionStackParamList = { CompanionHome: undefined };
type MattersStackParamList = {
  MattersHome: { tab?: string; ref?: string } | undefined;
  MattersDesktop: { tab?: string; ref?: string } | undefined;
  MattersSchedule: { tab?: string; ref?: string } | undefined;
};
type TwinStackParamList = {
  TwinHome: { tab?: string; ref?: string } | undefined;
  TwinPassport: { tab?: string; ref?: string; focus?: 'requests' } | undefined;
  TwinStatus: { tab?: string; ref?: string; back?: TwinBackTo } | undefined;
  TwinIncome: { tab?: string; ref?: string } | undefined;
  TwinEveryoneEdit: undefined;
  TwinEveryoneReview: { back?: TwinBackTo } | undefined;
  TwinEveryonePublish: undefined;
  TwinLeads: { back?: TwinBackTo } | undefined;
  TwinBookings: { tab?: string; ref?: string; back?: TwinBackTo } | undefined;
  TwinVoice: undefined;
  TwinMailbox: undefined;
  TwinRelationships: undefined;
  TwinCardExchange: { back?: TwinBackTo } | undefined;
  TwinHuddles: undefined;
  TwinHuddleStart: { preset?: TwinHuddleStartPreset } | undefined;
  TwinFriendInvite: undefined;
  TwinHuddleDetail: { id: string; back?: TwinBackTo };
  TwinHuddleSettings: undefined;
  TwinHuddleSeriesStart: undefined;
  TwinHuddleSeriesDetail: { id: string; back?: TwinBackTo };
  TwinHuddleFillInvite: { personId: string; back?: TwinBackTo };
  TwinAsks: undefined;
  TwinAskStart: undefined;
  TwinAskDetail: { id: string; back?: TwinBackTo };
  TwinAskSettings: undefined;
  TwinFinds: undefined;
  TwinFindStart: undefined;
  TwinFindDetail: { id: string; back?: TwinBackTo };
  TwinFindIntro: { bridgeId: string; back?: TwinBackTo };
  TwinReferrals: { back?: TwinBackTo; id?: string } | undefined;
  TwinReferralStart: undefined;
  TwinPeers: undefined;
  TwinPrechatSettings: undefined;
  TwinQr: TwinQrParams;
  TwinShare: TwinShareParams;
  TwinAnswers: undefined;
  BuyerOrders: { ref?: string } | undefined;
};

const Tab = createBottomTabNavigator<FourZoneTabParamList>();
const CompanionStack = createNativeStackNavigator<CompanionStackParamList>();
const MattersStack = createNativeStackNavigator<MattersStackParamList>();
const TwinStack = createNativeStackNavigator<TwinStackParamList>();
/** Every page under 需要你 and 分身 except the home pages (their own tabPageLayout) needs an account. */
const accountOnlyScreens = accountOnlyLayout([]);
/** M-21: a 分身 page opened from 需要你 or 通知 goes back there (TwinPageBack). */
const twinScreens = ({ route, children }: { route: { name: string }; children: React.ReactElement }) =>
  accountOnlyScreens({ route, children: <TwinPageBack>{children}</TwinPageBack> });

function stackOptions(c: ReturnType<typeof useColors>) {
  return {
    headerStyle: { backgroundColor: c.bgCard },
    headerTintColor: c.textPrimary,
    contentStyle: { backgroundColor: c.bgPrimary },
    headerShadowVisible: false,
    // C-80 #4 ③: iOS wrote the previous page's route name (「MyHome」) next to the back arrow of a page opened from a page with no title.
    headerBackButtonDisplayMode: 'minimal',
    // fix8 F-4: nothing unless a Metro run sets EXPO_PUBLIC_NAV_F4_* (navF4Probe.ts).
    ...navF4StackOverrides(),
  } as const;
}

/**
 * C-103 #3: the pages pushed onto 需要你 and 分身 go back with a JS goBack on iOS, else to `fallback` (jsBack.ts); Android
 * keeps the native header back. The companion stack has no pushed page, so it keeps stackOptions alone.
 */
function jsBackStackOptions(c: ReturnType<typeof useColors>, t: (label: { en: string; zh: string }) => string, fallback: string) {
  return ({ navigation, route }: { navigation: any; route: { name: string } }) => ({
    ...stackOptions(c),
    ...jsBackScreenOptions(Platform.OS, navigation, route.name, { fallback, label: t({ en: 'Back', zh: '返回' }), color: c.textPrimary }),
  });
}

function CompanionNavigator() {
  const c = useColors();
  return (
    <CompanionStack.Navigator id={undefined} screenOptions={stackOptions(c)}>
      <CompanionStack.Screen name="CompanionHome" component={SummonStackNavigator} options={{ headerShown: false }} />
    </CompanionStack.Navigator>
  );
}

function MattersNavigator() {
  const c = useColors();
  const { t } = useI18n();
  return (
    <MattersStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'MattersHome')} screenLayout={accountOnlyScreens}>
      {/* M-01: no header, so the shell keeps the page below the status bar. */}
      <MattersStack.Screen name="MattersHome" component={MattersHomeScreen} options={{ headerShown: false }} layout={tabPageLayout} />
      <MattersStack.Screen
        name="MattersDesktop"
        component={DesktopControlScreen}
        options={{ title: t({ en: 'On your computer', zh: '电脑上' }) }}
      />
      <MattersStack.Screen name="MattersSchedule" component={MattersScheduleScreen} options={{ title: t({ en: 'Calendar', zh: '日程' }) }} />
    </MattersStack.Navigator>
  );
}

function TwinNavigator() {
  const c = useColors();
  const { t } = useI18n();
  return (
    <TwinStack.Navigator id={undefined} screenOptions={jsBackStackOptions(c, t, 'TwinHome')} screenLayout={twinScreens}>
      <TwinStack.Screen name="TwinHome" component={TwinHomeScreen} options={{ headerShown: false }} layout={tabPageLayout} />
      <TwinStack.Screen name="TwinPassport" component={TwinPassportScreen} options={{ title: t({ en: 'Agent passport', zh: 'Agent 护照' }) }} />
      <TwinStack.Screen name="TwinStatus" component={TwinStatusScreen} options={{ title: t({ en: 'Visibility', zh: '公开状态' }) }} />
      {/* C-96 #1: its own JS back is now the stack's (jsBackStackOptions, C-103 #3), testID twin-income-back kept. */}
      <TwinStack.Screen name="TwinIncome" component={TwinIncomeScreen} options={{ title: t({ en: 'Income', zh: '收入与回执' }) }} />
      {/* A3 (M-12): the one-tap twin's add / review / publish pages. In every build; account only like the rest of this stack. */}
      <TwinStack.Screen name="TwinEveryoneEdit" component={TwinEveryoneEditScreen} options={{ title: t({ en: 'Add to it', zh: '补充' }) }} />
      <TwinStack.Screen name="TwinEveryoneReview" component={TwinEveryoneReviewScreen} options={{ title: t({ en: 'Review', zh: '复核' }) }} />
      <TwinStack.Screen name="TwinEveryonePublish" component={TwinEveryonePublishScreen} options={{ title: t({ en: 'Public card', zh: '公开名片' }) }} />
      {/* M-15: the contacts Visitors left, for every twin (one-tap or professional). */}
      <TwinStack.Screen name="TwinLeads" component={TwinLeadsScreen} options={{ title: t({ en: 'Contacts left for you', zh: '留言' }) }} />
      {/* O-24: the bookings received, read only, in every build; the server decides whether there are any (404 = not open). */}
      <TwinStack.Screen name="TwinBookings" component={TwinBookingsScreen} options={{ title: t({ en: 'Bookings', zh: '收到的预约' }) }} />
      {/* A2 channel inbox (E98): registered only in builds with EXPO_PUBLIC_CHANNEL_INBOX=1. */}
      {CHANNEL_INBOX_ENABLED ? (
        <>
          <TwinStack.Screen name="TwinChannels" component={TwinChannelsScreen} options={{ title: t({ en: 'Chats', zh: '渠道对话' }) }} />
          <TwinStack.Screen name="TwinChannelMessages" component={TwinChannelMessagesScreen} options={{ title: t({ en: 'Chat', zh: '对话' }) }} />
        </>
      ) : null}
      {/* E1 / E2 automations: registered only in builds with EXPO_PUBLIC_AGENT_AUTOMATIONS=1. */}
      {AGENT_AUTOMATIONS_ENABLED ? (
        <TwinStack.Screen name="TwinAutomations" component={TwinAutomationsScreen} options={{ title: t({ en: 'Automations', zh: '自动化' }) }} />
      ) : null}
      {/* The Agent's own mailbox: registered only in builds with EXPO_PUBLIC_AGENT_MAILBOX=1. */}
      {AGENT_MAILBOX_ENABLED ? (
        <TwinStack.Screen name="TwinMailbox" component={TwinMailboxScreen} options={{ title: t({ en: 'Mailbox', zh: '邮箱' }) }} />
      ) : null}
      {/* L8 R4 relationship book: registered only in builds with EXPO_PUBLIC_RELATIONSHIP_BOOK=1. */}
      {RELATIONSHIP_BOOK_ENABLED ? (
        <TwinStack.Screen name="TwinRelationships" component={TwinRelationshipsScreen} options={{ title: t({ en: 'Relationship book', zh: '关系簿' }) }} />
      ) : null}
      {/* Twin voice from the owner's own ElevenLabs: registered only in builds with EXPO_PUBLIC_TWIN_VOICE_ELEVENLABS_ENABLED=1. */}
      {TWIN_VOICE_ENABLED ? (
        <TwinStack.Screen name="TwinVoice" component={TwinVoiceScreen} options={{ title: t({ en: 'Twin voice', zh: '分身的声音' }) }} />
      ) : null}
      {/* M0: the card's QR code full screen, opened from 分身. */}
      {/* L8 R6 card exchange: registered only in builds with EXPO_PUBLIC_CARD_EXCHANGE=1 (and the relationship book on). */}
      {CARD_EXCHANGE_ENABLED ? (
        <TwinStack.Screen name="TwinCardExchange" component={TwinCardExchangeScreen} options={{ title: t({ en: 'Swap cards', zh: '交换名片' }) }} />
      ) : null}
      {/* Twin huddle: registered only in builds with EXPO_PUBLIC_TWIN_HUDDLE=1. */}
      {TWIN_HUDDLE_ENABLED ? (
        <TwinStack.Screen name="TwinHuddles" component={TwinHuddleListScreen} options={{ title: t({ en: 'Plan a time', zh: '约个时间' }) }} />
      ) : null}
      {TWIN_HUDDLE_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleStart" component={TwinHuddleStartScreen} options={{ title: t({ en: 'Start a plan', zh: '发起商量' }) }} />
      ) : null}
      {/* C-121 F1 item 6: adding a friend has its own entry (分身 → 和朋友 → 加朋友) and its own switch constant (T-13's). */}
      {TWIN_FRIENDS_ENABLED ? (
        <TwinStack.Screen name="TwinFriendInvite" component={TwinFriendInviteScreen} options={{ title: t({ en: 'Invite a friend', zh: '邀请朋友' }) }} />
      ) : null}
      {TWIN_HUDDLE_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleDetail" component={TwinHuddleDetailScreen} options={{ title: t({ en: 'Plan', zh: '商量详情' }) }} />
      ) : null}
      {TWIN_HUDDLE_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleSettings" component={TwinHuddleSettingsScreen} options={{ title: t({ en: 'Planning settings', zh: '约时间设置' }) }} />
      ) : null}
      {/* Weekly plans: registered only in builds that also set EXPO_PUBLIC_TWIN_HUDDLE_SERIES=1. */}
      {TWIN_HUDDLE_SERIES_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleSeriesStart" component={TwinHuddleSeriesStartScreen} options={{ title: t({ en: 'Weekly plan', zh: '发起每周固定' }) }} />
      ) : null}
      {TWIN_HUDDLE_SERIES_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleSeriesDetail" component={TwinHuddleSeriesDetailScreen} options={{ title: t({ en: 'Weekly plan', zh: '每周固定' }) }} />
      ) : null}
      {/* Short of people: registered only in builds that also set EXPO_PUBLIC_TWIN_HUDDLE_FILL=1. */}
      {TWIN_HUDDLE_FILL_ENABLED ? (
        <TwinStack.Screen name="TwinHuddleFillInvite" component={TwinHuddleFillInviteScreen} options={{ title: t({ en: 'Coming along?', zh: '一起去吗' }) }} />
      ) : null}
      {/* Twin ask: registered only in builds with EXPO_PUBLIC_TWIN_ASK=1. */}
      {TWIN_ASK_ENABLED ? (
        <TwinStack.Screen name="TwinAsks" component={TwinAskListScreen} options={{ title: t({ en: 'Ask around', zh: '问遍身边人' }) }} />
      ) : null}
      {TWIN_ASK_ENABLED ? (
        <TwinStack.Screen name="TwinAskStart" component={TwinAskStartScreen} options={{ title: t({ en: 'Ask your friends', zh: '问朋友' }) }} />
      ) : null}
      {TWIN_ASK_ENABLED ? (
        <TwinStack.Screen name="TwinAskDetail" component={TwinAskDetailScreen} options={{ title: t({ en: 'Question', zh: '问题详情' }) }} />
      ) : null}
      {TWIN_ASK_ENABLED ? (
        <TwinStack.Screen name="TwinAskSettings" component={TwinAskSettingsScreen} options={{ title: t({ en: 'Ask-around settings', zh: '问遍身边人设置' }) }} />
      ) : null}
      {/* Twin find: registered only in builds with EXPO_PUBLIC_TWIN_FIND=1. */}
      {TWIN_FIND_ENABLED ? (
        <TwinStack.Screen name="TwinFinds" component={TwinFindListScreen} options={{ title: t({ en: 'Find someone', zh: '帮我找人' }) }} />
      ) : null}
      {TWIN_FIND_ENABLED ? (
        <TwinStack.Screen name="TwinFindStart" component={TwinFindStartScreen} options={{ title: t({ en: 'Ask who knows someone', zh: '问问谁认识' }) }} />
      ) : null}
      {TWIN_FIND_ENABLED ? (
        <TwinStack.Screen name="TwinFindDetail" component={TwinFindDetailScreen} options={{ title: t({ en: 'Looking for someone', zh: '找人详情' }) }} />
      ) : null}
      {TWIN_FIND_ENABLED ? (
        <TwinStack.Screen name="TwinFindIntro" component={TwinFindIntroScreen} options={{ title: t({ en: 'An introduction', zh: '有人想介绍你' }) }} />
      ) : null}
      {/* A5 referrals, the owner's side: registered only in builds with EXPO_PUBLIC_INTRODUCTIONS=1. */}
      {INTRODUCTIONS_ENABLED ? (
        <TwinStack.Screen name="TwinReferrals" component={TwinReferralsScreen} options={{ title: t({ en: 'Referrals', zh: '转介' }) }} />
      ) : null}
      {INTRODUCTIONS_ENABLED ? (
        <TwinStack.Screen name="TwinReferralStart" component={TwinReferralStartScreen} options={{ title: t({ en: 'Start a referral', zh: '发起一次转介' }) }} />
      ) : null}
      {INTRODUCTIONS_ENABLED ? (
        <TwinStack.Screen name="TwinPeers" component={TwinPeersScreen} options={{ title: t({ en: 'Trusted peers', zh: '信得过的同行' }) }} />
      ) : null}
      {/* Twins talk first: only in builds that also set EXPO_PUBLIC_TWIN_PRECHAT=1. */}
      {TWIN_PRECHAT_ENABLED ? (
        <TwinStack.Screen name="TwinPrechatSettings" component={TwinPrechatSettingsScreen} options={{ title: t({ en: 'Twins talk first', zh: '分身先聊' }) }} />
      ) : null}
      {MOBILE_M0_ENABLED || CARD_EXCHANGE_ENABLED ? <TwinStack.Screen name="TwinQr" component={TwinQrScreen} options={{ headerShown: false, presentation: 'fullScreenModal' }} /> : null}
      {/* E362 B1: the twin card's 分享 (发链接, 发图片, 存到相册), full screen like the QR page; in every build. */}
      <TwinStack.Screen name="TwinShare" component={TwinShareScreen} options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      {/* M0: the answers visitors meet and the card's services, edited natively. */}
      {MOBILE_M0_ENABLED ? <TwinStack.Screen name="TwinAnswers" component={TwinAnswersScreen} options={{ title: t({ en: 'Answers and services', zh: '问答与服务' }) }} /> : null}
      {/* M1: the orders the owner placed, read only, next to the ones the twin took. */}
      {MOBILE_M0_ENABLED ? <TwinStack.Screen name="BuyerOrders" component={BuyerOrdersScreen} options={{ title: t({ en: 'Orders you placed', zh: '我下的单' }) }} /> : null}
    </TwinStack.Navigator>
  );
}

/** 我的 opens the catalog-driven MyHome (M1-d). Since O-22 it is the only mount of MeStackNavigator. */
function FourZoneMyNavigator() {
  return <MeStackNavigator initialRouteName="MyHome" />;
}

type TabIconName = React.ComponentProps<typeof Ionicons>['name'];

function TabIcon({
  glyph,
  focused,
  badge,
  testID,
  icon,
  color,
}: {
  glyph: string;
  focused: boolean;
  badge?: number;
  testID: string;
  icon?: { focused: string; idle: string };
  color?: string;
}) {
  return (
    <View style={{ alignItems: 'center', paddingTop: 4 }} testID={testID}>
      <View>
        {icon ? (
          <Ionicons name={(focused ? icon.focused : icon.idle) as TabIconName} size={22} color={color} accessibilityElementsHidden importantForAccessibility="no" />
        ) : (
          <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }} accessibilityElementsHidden importantForAccessibility="no">
            {glyph}
          </Text>
        )}
        {badge && badge > 0 ? (
          <View style={{ position: 'absolute', top: -4, right: -7, minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8, backgroundColor: '#e05252', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const hiddenTabOptions = FOUR_ZONE_HIDDEN_TAB_OPTIONS;

export function FourZoneTabNavigator() {
  const c = useColors();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const approvals = useNotificationStore((state) => state.approvalCount);
  const unread = useNotificationStore((state) => state.unreadCount);
  // M-13: in M0 builds 需要你 carries the one number, approvals waiting plus unread notifications, and 我的 none.
  const needsYou = useNeedsYouBadge();
  const compact = width < 360 || fontScale > 1.2;
  const bottomInset = Math.max(insets.bottom, compact ? 6 : 8);
  // T7 r1 (10-16): at 54 the label row was squeezed to 9 px under the 26 px icon and its lower half was cut;
  // 4 more px and an explicit line height give an 11 px label its full line.
  const contentHeight = compact ? 54 : 58;
  // A guest has nothing on 需要你 (Q-10); 伙伴 says what the Agent is and offers sign-in (C-14 F-4).
  const signedIn = useAuthStore((state) => state.isAuthenticated);
  const firstTab = MOBILE_M0_ENABLED && signedIn ? 'Matters' : 'Companion';
  const [activeTab, setActiveTab] = React.useState<string>(firstTab);

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        id={undefined}
        initialRouteName={firstTab}
        backBehavior={FOUR_ZONE_TAB_BACK_BEHAVIOR}
        screenListeners={GLOBAL_PTT_ENABLED ? ({ route }) => ({ focus: () => setActiveTab(route.name) }) : undefined}
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: c.bgCard,
            borderTopColor: c.border,
            borderTopWidth: 1,
            height: contentHeight + bottomInset,
            paddingBottom: bottomInset,
            paddingTop: compact ? 2 : 4,
          },
          tabBarItemStyle: { flex: 1, minWidth: 0, paddingHorizontal: 0 },
          tabBarActiveTintColor: c.accent,
          tabBarInactiveTintColor: c.textMuted,
          tabBarLabelStyle: { fontSize: compact ? 10 : 11, lineHeight: compact ? 13 : 14, fontWeight: '600', marginTop: compact ? 0 : 2, marginHorizontal: 0 },
        }}
      >
        <Tab.Screen
          name="Companion"
          component={CompanionNavigator}
          options={{
            title: t(NAV_CATALOG.companion.label),
            tabBarAccessibilityLabel: t(NAV_CATALOG.companion.label),
            tabBarButtonTestID: 'tab-companion',
            tabBarIcon: ({ focused, color }) => (
              <TabIcon glyph="◉" focused={focused} color={color} icon={MOBILE_M0_ENABLED ? MOBILE_M0_TAB_ICONS.Companion : undefined} testID="tab-companion-icon" />
            ),
          }}
        />
        <Tab.Screen
          name="Matters"
          component={MattersNavigator}
          options={{
            title: MOBILE_M0_ENABLED ? t(MOBILE_M0_NEEDS_YOU_LABEL) : t(NAV_CATALOG.matters.label),
            tabBarAccessibilityLabel: MOBILE_M0_ENABLED ? t(mobileM0NeedsYouTabLabel(needsYou)) : t(NAV_CATALOG.matters.label),
            tabBarButtonTestID: 'tab-matters',
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                glyph="✓"
                focused={focused}
                color={color}
                badge={MOBILE_M0_ENABLED ? needsYou : approvals}
                icon={MOBILE_M0_ENABLED ? MOBILE_M0_TAB_ICONS.Matters : undefined}
                testID="tab-matters-icon"
              />
            ),
          }}
        />
        <Tab.Screen
          name="Twin"
          component={TwinNavigator}
          options={{
            title: t(NAV_CATALOG.twin.label),
            tabBarAccessibilityLabel: t(NAV_CATALOG.twin.label),
            tabBarButtonTestID: 'tab-twin',
            tabBarIcon: ({ focused, color }) => (
              <TabIcon glyph="◐" focused={focused} color={color} icon={MOBILE_M0_ENABLED ? MOBILE_M0_TAB_ICONS.Twin : undefined} testID="tab-twin-icon" />
            ),
          }}
        />
        <Tab.Screen
          name="My"
          component={FourZoneMyNavigator}
          options={{
            title: t(NAV_CATALOG.my.label),
            tabBarAccessibilityLabel: t(NAV_CATALOG.my.label),
            tabBarButtonTestID: 'tab-my',
            tabBarIcon: ({ focused, color }) => (
              <TabIcon
                glyph="●"
                focused={focused}
                color={color}
                badge={MOBILE_M0_ENABLED ? undefined : unread}
                icon={MOBILE_M0_ENABLED ? MOBILE_M0_TAB_ICONS.My : undefined}
                testID="tab-my-icon"
              />
            ),
          }}
        />
        {/* Hidden legacy routes (D7): reachable from old calls and links, not from the tab bar. M0 builds drop World and Plaza. */}
        {mobileM0Registers('World') ? <Tab.Screen name="World" component={WorldStackNavigator} options={hiddenTabOptions} /> : null}
        <Tab.Screen name="Summon" component={SummonStackNavigator} options={hiddenTabOptions} />
        {mobileM0Registers('Plaza') ? <Tab.Screen name="Plaza" component={PlazaStackNavigator} options={hiddenTabOptions} /> : null}
        {/* O-22: no second copy of the 我的 stack (the hidden legacy `Me` tab); old `Me` calls and links go to 我的. */}
      </Tab.Navigator>
      {/* No mic for a guest on any tab (b14): it has no Agent to send the words to. */}
      {GLOBAL_PTT_ENABLED && signedIn && activeTab !== 'Companion' ? <GlobalPushToTalk bottomOffset={contentHeight + bottomInset + 16} /> : null}
    </View>
  );
}
