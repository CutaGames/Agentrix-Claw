/**
 * MyDevicesScreen — 我的 → 设备 (M1-k; four-zone, the only navigator).
 *
 * Computers (desktop-sync) and hardware devices (device registry) in one
 * list, each read shown as loaded / empty / failed on its own. A computer
 * opens 事项 → 电脑上; pairing opens the existing device screen; watches open
 * the wearable hub.
 *
 * C-15: 扫一扫 under the computers opens the scan page; scanning the QR code on the desktop app's sign-in page
 * signs that computer in with this account. Four-zone builds have no other way to reach the scan page.
 *
 * M1-l (E30 补偿措施①): each active hardware device has a one-tap 解绑
 * (tightening, confirm first). The list shown afterwards is the backend
 * read-back, never an optimistic removal. A `device_paired` push (ref = the
 * device id) opens this list with that device highlighted and its unbind
 * button up front; an unknown ref highlights nothing.
 *
 * L5 (REQ-mobile-095): 这台手机 registers the phone itself as a device with its own hardware key
 * (phoneDeviceKey.ts). Only in builds with `EXPO_PUBLIC_PHONE_DEVICE_KEY=1` and the native module; the
 * phone's own row in the hardware list is labelled 这台手机.
 *
 * L5 B2 phone: once registered, and with `EXPO_PUBLIC_DEVICE_MESH_ENABLED=1`, 这台手机 can tell the active Agent
 * what it can do (shell binding + signed capability declaration, phoneCapabilityDeclaration.ts).
 *
 * L9 S16: with the "My things" build switch on, one more row opens 我的东西 (deviceAssets.ts); without it nothing changes.
 *
 * R13 T-24: with EXPO_PUBLIC_DEVICE_RENTAL_ENABLED=1 one more row opens 设备出租和机器任务 (DeviceRentalScreen).
 */
import React from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useAuthStore } from '../../stores/authStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { fetchDesktopState } from '../../services/desktopSync';
import {
  canRevokeDevice,
  fetchRegisteredDevices,
  findFocusedDevice,
  lastSeenLabel,
  normalizeComputers,
  revokeMyDevice,
  shortDeviceId,
  type DeviceRevokeOutcome,
  type MobileRegisteredDevice,
} from '../../services/myDevices';
import { declareThisPhone, enrollThisPhone, readThisPhone } from '../../services/phoneDeviceEnrollment';
import { isDeviceMeshReadonlyEnabled, readMyDevices, readRentalEarnings } from '../../services/deviceMeshReadonly';
import { devicePassportJobsText, devicePassportServicesText, isDevicePassportsEnabled, readDevicePassports } from '../../services/devicePassports';
import { myDevicesThingsEntry } from '../../services/deviceAssets';
import { DEVICE_RENTAL_COPY, DEVICE_RENTAL_MOBILE_ENABLED } from '../../services/deviceRental';
import { getApiConfig } from '../../services/api';
import { mobileV6HttpTransport } from '../../services/mobileV6Runtime';
import {
  PHONE_DECLARE_COPY,
  PHONE_DECLARE_FAILURE_COPY,
  PHONE_DEVICE_KEY_COPY,
  PHONE_KEY_HARDWARE_COPY,
  phoneDeclaredText,
  phoneDeviceKeyErrorText,
} from '../../services/phoneDeviceKeyCopy';
import { useNotificationStore } from '../../stores/notificationStore';

type Lang = 'zh' | 'en';

/** C-121 F1 item 7: the fold that holds hardware pairing and watches. */
export const MY_DEVICES_ADVANCED_WORDS = { en: 'Advanced: hardware and watches', zh: '高级：硬件和手表' } as const;
export function MyDevicesScreen() {
  const { t, language } = useI18n();
  const lang: Lang = language === 'zh' ? 'zh' : 'en';
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const route = useRoute<any>();
  const signedIn = useAuthStore((state) => !!state.token);
  // Same key as 事项, so both screens share one read.
  const desktop = useQuery({
    queryKey: ['four-zone', 'desktop-state'],
    queryFn: fetchDesktopState,
    enabled: signedIn,
    retry: 0,
    staleTime: 15_000,
  });
  const queryClient = useQueryClient();
  const registryKey = ['four-zone', 'device-registry'];
  const registry = useQuery({
    queryKey: registryKey,
    queryFn: fetchRegisteredDevices,
    enabled: signedIn,
    retry: 0,
    staleTime: 30_000,
  });
  const thisPhoneKey = ['four-zone', 'this-phone'];
  const thisPhone = useQuery({ queryKey: thisPhoneKey, queryFn: readThisPhone, enabled: signedIn, retry: 0, staleTime: 60_000 });
  const enroll = useMutation({
    mutationFn: () => enrollThisPhone(t(PHONE_DEVICE_KEY_COPY.prompt)),
    onError: (error: any) => {
      if (error?.code === 'user_cancelled') return;
      Alert.alert(t(PHONE_DEVICE_KEY_COPY.failedTitle), t(phoneDeviceKeyErrorText(error?.code)));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: thisPhoneKey });
      void queryClient.invalidateQueries({ queryKey: registryKey });
    },
  });
  // L5 mobile 5: the owner's devices and rental earnings, read only (deviceMeshReadonly.ts).
  const meshOn = isDeviceMeshReadonlyEnabled();
  const meshDevices = useQuery({
    queryKey: ['four-zone', 'device-mesh-devices'],
    queryFn: () => readMyDevices(mobileV6HttpTransport, getApiConfig().baseUrl || 'https://api.agentrix.top/api', getApiConfig().token ?? null),
    enabled: signedIn && meshOn,
    retry: 0,
    staleTime: 60_000,
  });
  const meshEarnings = useQuery({
    queryKey: ['four-zone', 'device-rental-earnings'],
    queryFn: () => readRentalEarnings(mobileV6HttpTransport, getApiConfig().baseUrl || 'https://api.agentrix.top/api', getApiConfig().token ?? null),
    enabled: signedIn && meshOn,
    retry: 0,
    staleTime: 60_000,
  });
  // L7-4 v0: a read-only passport per device (devicePassports.ts).
  const passportsOn = isDevicePassportsEnabled();
  const passports = useQuery({
    queryKey: ['four-zone', 'device-passports'],
    queryFn: () => readDevicePassports(mobileV6HttpTransport, getApiConfig().baseUrl || 'https://api.agentrix.top/api', getApiConfig().token ?? null),
    enabled: signedIn && passportsOn,
    retry: 0,
    staleTime: 60_000,
  });
  // L9 S16: one more row (我的东西) only in builds with the "My things" switch on; null otherwise.
  const thingsEntry = myDevicesThingsEntry();
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string | null = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? null;
  const pushReachable = useNotificationStore((state) => !!state.pushToken);
  const declare = useMutation({
    mutationFn: () => declareThisPhone({ agentAccountId, pushReachable }, t(PHONE_DECLARE_COPY.prompt)),
    onSuccess: (result) => {
      if (result.ok === true) {
        void queryClient.invalidateQueries({ queryKey: ['four-zone', 'device-mesh-devices'] });
        return;
      }
      if (result.reason === 'user_cancelled') return;
      Alert.alert(t(PHONE_DECLARE_COPY.failedTitle), t(PHONE_DECLARE_FAILURE_COPY[result.reason]));
    },
    onError: () => Alert.alert(t(PHONE_DECLARE_COPY.failedTitle), t(PHONE_DECLARE_FAILURE_COPY.network)),
  });
  const declaredMinutes =
    declare.data?.ok === true ? Math.max(1, Math.round((Date.parse(declare.data.expiresAt) - Date.now()) / 60_000)) : null;
  const thisPhoneId = thisPhone.data?.deviceId ?? null;
  const computers = normalizeComputers(desktop.data);
  const hardware = registry.data ?? [];
  const focused = findFocusedDevice(hardware, route.params?.ref);
  const refresh = () => {
    void desktop.refetch();
    void registry.refetch();
  };
  const revoke = useMutation({
    mutationFn: (device: MobileRegisteredDevice) => revokeMyDevice(device),
    onSuccess: (outcome: DeviceRevokeOutcome) => {
      if (outcome.kind === 'revoked' && outcome.mode === 'legacy') {
        Alert.alert(
          t({ en: 'Signed out', zh: '已让它下线' }),
          t({
            en: 'Its login was revoked; it needs to be paired again to work. The server still lists it until the new device lifecycle is on.',
            zh: '它的登录凭据已撤销，要再用需要重新绑定。服务器开启新的设备生命周期之前，列表里还会显示它。',
          }),
        );
      } else if (outcome.kind === 'conflict') {
        Alert.alert(t({ en: 'The device changed', zh: '设备状态有变化' }), t({ en: 'The list was reloaded. Check it and try again.', zh: '已重新读取列表，请确认后再试。' }));
      } else if (outcome.kind === 'blocked' || outcome.kind === 'failed') {
        Alert.alert(t({ en: 'Not unbound', zh: '没有解绑成功' }), outcome.reason);
      }
    },
    onError: (error: any) => Alert.alert(t({ en: 'Not unbound', zh: '没有解绑成功' }), error?.message || t({ en: 'Try again.', zh: '请重试。' })),
    // Always show what the backend says now.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: registryKey }),
  });
  const confirmRevoke = (device: MobileRegisteredDevice) =>
    Alert.alert(
      t({ en: 'Unbind this device?', zh: '解绑这台设备？' }),
      t({
        en: 'It loses access to your account now and has to be paired again to be used. If you did not pair it, unbind it.',
        zh: '它会立即失去对你账号的访问，要再用需要重新绑定。如果不是你本人绑定的，请解绑。',
      }),
      [
        { text: t({ en: 'Cancel', zh: '取消' }), style: 'cancel' },
        { text: t({ en: 'Unbind', zh: '解绑' }), style: 'destructive', onPress: () => revoke.mutate(device) },
      ],
    );
  const statusLabel = (device: MobileRegisteredDevice) =>
    device.status === 'revoked'
      ? t({ en: 'Unbound', zh: '已解绑' })
      : device.status === 'retired'
        ? t({ en: 'Retired', zh: '已停用' })
        : device.online
          ? t({ en: 'Online', zh: '在线' })
          : t({ en: 'Offline', zh: '离线' });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={desktop.isRefetching || registry.isRefetching} onRefresh={refresh} />}
      testID="my-devices-screen"
    >
      <Text style={styles.title} accessibilityRole="header">
        {t({ en: 'Devices', zh: '设备' })}
      </Text>

      {focused ? (
        <View style={styles.focusNotice} testID="my-devices-focus-notice">
          <Text style={styles.focusTitle}>{t({ en: 'A new device was connected', zh: '有新设备连接到你的账号' })}</Text>
          <Text style={styles.muted}>
            {t({
              en: 'It is highlighted below. If you did not pair it, unbind it now.',
              zh: '下面高亮的就是它。如果不是你本人绑定的，请立即解绑。',
            })}
          </Text>
        </View>
      ) : null}
      {thisPhone.data?.available ? (
        <>
          <Text style={styles.section}>{t(PHONE_DEVICE_KEY_COPY.section)}</Text>
          <View style={styles.block} testID="my-devices-this-phone">
            {thisPhone.data.registered ? (
              <Text style={styles.itemLabel} testID="my-devices-this-phone-registered">
                {t(PHONE_DEVICE_KEY_COPY.enrolled)}
              </Text>
            ) : null}
            {thisPhone.data.registered && thisPhone.data.deviceId ? (
              <Text style={styles.itemHint}>
                {shortDeviceId(thisPhone.data.deviceId)}
                {thisPhone.data.hardware ? ` · ${t(PHONE_KEY_HARDWARE_COPY[thisPhone.data.hardware])}` : ''}
              </Text>
            ) : null}
            <Text style={styles.muted}>{t(PHONE_DEVICE_KEY_COPY.explain)}</Text>
            {!thisPhone.data.registered ? (
              <TouchableOpacity
                style={styles.row}
                onPress={() => enroll.mutate()}
                disabled={enroll.isPending}
                accessibilityRole="button"
                accessibilityLabel={t(PHONE_DEVICE_KEY_COPY.enroll)}
                testID="my-devices-this-phone-enroll"
              >
                <Text style={styles.rowLabel}>{t(enroll.isPending ? PHONE_DEVICE_KEY_COPY.enrolling : PHONE_DEVICE_KEY_COPY.enroll)}</Text>
                {enroll.isPending ? <ActivityIndicator /> : <Text style={styles.chevron}>›</Text>}
              </TouchableOpacity>
            ) : null}
            {meshOn && thisPhone.data.registered ? (
              <>
                <Text style={styles.muted}>{t(PHONE_DECLARE_COPY.explain)}</Text>
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => declare.mutate()}
                  disabled={declare.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={t(PHONE_DECLARE_COPY.declare)}
                  testID="my-devices-this-phone-declare"
                >
                  <Text style={styles.rowLabel}>{t(declare.isPending ? PHONE_DECLARE_COPY.declaring : PHONE_DECLARE_COPY.declare)}</Text>
                  {declare.isPending ? <ActivityIndicator /> : <Text style={styles.chevron}>›</Text>}
                </TouchableOpacity>
                {declaredMinutes !== null ? (
                  <Text style={styles.itemHint} testID="my-devices-this-phone-declared">
                    {t(phoneDeclaredText(declaredMinutes))}
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        </>
      ) : null}

      {meshOn ? (
        <>
          <Text style={styles.section}>{t({ en: 'Device mesh (read only)', zh: '设备网（只读）' })}</Text>
          <View style={styles.block} testID="my-devices-mesh">
            {meshDevices.data?.kind === 'closed' ? <Text style={styles.muted}>{t({ en: 'Not open on the platform yet.', zh: '平台还没开放。' })}</Text> : null}
            {meshDevices.data?.kind === 'unreadable' ? <Text style={styles.muted}>{t({ en: 'Cannot be read right now.', zh: '暂时读不到。' })}</Text> : null}
            {meshDevices.data?.kind === 'ready' && meshDevices.data.value.length === 0 ? (
              <Text style={styles.muted}>{t({ en: 'No device has declared capabilities yet.', zh: '还没有设备上报能力。' })}</Text>
            ) : null}
            {meshDevices.data?.kind === 'ready'
              ? meshDevices.data.value.map((device) => (
                  <View key={device.deviceId}>
                    <Text style={styles.itemLabel}>{`${device.kind} · ${shortDeviceId(device.deviceId)}`}</Text>
                    <Text style={styles.itemHint}>{device.items.map((item) => `${item.type} · ${item.state}`).join('\n')}</Text>
                  </View>
                ))
              : null}
            {meshEarnings.data?.kind === 'ready' ? (
              <Text style={styles.itemLabel} testID="my-devices-mesh-earnings">
                {`${t({ en: 'Rental earnings', zh: '设备出租收入' })} $${(meshEarnings.data.value.totalCents / 100).toFixed(2)} · ${t({ en: 'test mode', zh: '测试模式' })}`}
              </Text>
            ) : null}
          </View>
        </>
      ) : null}

      {passportsOn ? (
        <>
          <Text style={styles.section}>{t({ en: 'Device passports (read only)', zh: '设备护照（只读）' })}</Text>
          <View style={styles.block} testID="my-devices-passports">
            {passports.data?.kind === 'closed' ? <Text style={styles.muted}>{t({ en: 'Not open on the platform yet.', zh: '平台还没开放。' })}</Text> : null}
            {passports.data?.kind === 'unreadable' ? <Text style={styles.muted}>{t({ en: 'Cannot be read right now.', zh: '暂时读不到。' })}</Text> : null}
            {passports.data?.kind === 'ready' && passports.data.value.length === 0 ? (
              <Text style={styles.muted}>{t({ en: 'No device has said what it can do in the last 15 minutes.', zh: '最近 15 分钟没有设备上报能做什么。' })}</Text>
            ) : null}
            {passports.data?.kind === 'ready'
              ? passports.data.value.map((passport) => (
                  <View key={passport.deviceId} testID={`my-devices-passport-${passport.deviceId}`}>
                    <Text style={styles.itemLabel}>{`${passport.kind} · ${shortDeviceId(passport.deviceId)}`}</Text>
                    <Text style={styles.itemHint}>
                      {devicePassportServicesText(passport, lang) ?? t({ en: 'No market service declared', zh: '没有可接单的服务' })}
                    </Text>
                    <Text style={styles.itemHint}>{devicePassportJobsText(passport, lang)}</Text>
                  </View>
                ))
              : null}
          </View>
        </>
      ) : null}

      <Text style={styles.section}>{t({ en: 'Computers', zh: '电脑' })}</Text>
      <View style={styles.block} testID="my-devices-computers">
        {desktop.isLoading ? <ActivityIndicator /> : null}
        {desktop.isError ? (
          <Text style={styles.muted}>{t({ en: 'Could not load computers. Pull to retry.', zh: '电脑列表加载失败，下拉重试。' })}</Text>
        ) : null}
        {desktop.data && computers.length === 0 ? (
          <Text style={styles.muted} testID="my-devices-computers-empty">
            {t({
              en: 'No computer yet. Install Agentrix on your computer and sign in with this account; it shows up here.',
              zh: '还没有电脑。在电脑上安装 Agentrix 并用这个账号登录后，会出现在这里。',
            })}
          </Text>
        ) : null}
        {computers.map((computer) => (
          <TouchableOpacity
            key={computer.deviceId}
            style={styles.item}
            onPress={() => navigation.navigate('Matters', { screen: 'MattersDesktop', params: { tab: 'on-computer' } })}
            accessibilityRole="button"
            accessibilityLabel={`${computer.platform} ${lastSeenLabel(computer.lastSeenAgoMs, lang)}`}
            testID={`my-devices-computer-${computer.deviceId}`}
          >
            <Text style={styles.itemLabel}>
              {computer.platform}
              {computer.appVersion ? ` · ${computer.appVersion}` : ''}
            </Text>
            <Text style={styles.itemHint}>
              {t({ en: 'Last seen', zh: '最后在线' })} {lastSeenLabel(computer.lastSeenAgoMs, lang)} · {shortDeviceId(computer.deviceId)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity
        style={styles.row}
        onPress={() => navigation.navigate('Scan')}
        accessibilityRole="button"
        accessibilityLabel={t({ en: 'Scan', zh: '扫一扫' })}
        testID="my-devices-scan-desktop"
      >
        <View style={styles.hardwareText}>
          <Text style={styles.rowLabel}>{t({ en: 'Scan', zh: '扫一扫' })}</Text>
          <Text style={styles.itemHint}>
            {t({
              en: 'Scan the QR code on the Agentrix sign-in page on your computer to sign it in with this account.',
              zh: '扫电脑上 Agentrix 登录页的二维码，电脑就用这个账号登录了。',
            })}
          </Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <Text style={styles.section}>{t({ en: 'Hardware devices', zh: '硬件设备' })}</Text>
      <View style={styles.block} testID="my-devices-hardware">
        {registry.isLoading ? <ActivityIndicator /> : null}
        {registry.isError ? (
          <Text style={styles.muted}>{t({ en: 'Could not load hardware devices. Pull to retry.', zh: '硬件设备加载失败，下拉重试。' })}</Text>
        ) : null}
        {registry.data && hardware.length === 0 ? (
          <Text style={styles.muted} testID="my-devices-hardware-empty">
            {t({ en: 'No paired hardware device.', zh: '还没有配对的硬件设备。' })}
          </Text>
        ) : null}
        {hardware.map((device) => {
          const busy = revoke.isPending && revoke.variables?.deviceId === device.deviceId;
          return (
            <View
              key={device.deviceId}
              style={[styles.hardwareRow, focused?.deviceId === device.deviceId ? styles.hardwareFocused : null]}
              testID={`my-devices-hardware-${device.deviceId}`}
            >
              <View style={styles.hardwareText}>
                <Text style={styles.itemLabel}>
                  {device.deviceId === thisPhoneId ? `${t(PHONE_DEVICE_KEY_COPY.thisPhone)} · ` : ''}
                  {device.label ?? shortDeviceId(device.deviceId)}
                </Text>
                <Text style={styles.itemHint}>
                  {statusLabel(device)}
                  {device.label ? ` · ${shortDeviceId(device.deviceId)}` : ''}
                  {device.updatedAt ? ` · ${t({ en: 'updated', zh: '更新于' })} ${device.updatedAt.slice(0, 10)}` : ''}
                </Text>
              </View>
              {canRevokeDevice(device) ? (
                <TouchableOpacity
                  style={styles.revokeButton}
                  onPress={() => confirmRevoke(device)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${t({ en: 'Unbind', zh: '解绑' })} ${device.label ?? shortDeviceId(device.deviceId)}`}
                  testID={`my-devices-revoke-${device.deviceId}`}
                >
                  {busy ? <ActivityIndicator /> : <Text style={styles.revokeText}>{t({ en: 'Unbind', zh: '解绑' })}</Text>}
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
      </View>

      {DEVICE_RENTAL_MOBILE_ENABLED ? (
        <TouchableOpacity
          style={styles.row}
          onPress={() => navigation.navigate('DeviceRental')}
          accessibilityRole="button"
          accessibilityLabel={t(DEVICE_RENTAL_COPY.entry)}
          testID="my-devices-rental"
        >
          <View style={styles.hardwareText}>
            <Text style={styles.rowLabel}>{t(DEVICE_RENTAL_COPY.entry)}</Text>
            <Text style={styles.itemHint}>{t(DEVICE_RENTAL_COPY.entryHint)}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      ) : null}
      {thingsEntry ? (
        <TouchableOpacity
          style={styles.row}
          onPress={() => navigation.navigate(thingsEntry.route)}
          accessibilityRole="button"
          accessibilityLabel={t(thingsEntry.label)}
          testID="my-devices-my-things"
        >
          <View style={styles.hardwareText}>
            <Text style={styles.rowLabel}>{t(thingsEntry.label)}</Text>
            <Text style={styles.itemHint}>{t(thingsEntry.hint)}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      ) : null}
      {/* C-121 F1 item 7 (inventory 3.2 item 5): hardware pairing and watches are in neither the film nor L9; kept, folded under 高级. */}
      <TouchableOpacity
        style={styles.row}
        onPress={() => setAdvancedOpen((open) => !open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: advancedOpen }}
        accessibilityLabel={t(MY_DEVICES_ADVANCED_WORDS)}
        testID="my-devices-advanced"
      >
        <Text style={styles.rowLabel}>{t(MY_DEVICES_ADVANCED_WORDS)}</Text>
        <Text style={styles.chevron}>{advancedOpen ? '⌄' : '›'}</Text>
      </TouchableOpacity>
      {advancedOpen ? (
        <>
          <TouchableOpacity
            style={styles.row}
            onPress={() => navigation.navigate('ToyBinding')}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Pair or remove hardware', zh: '配对或移除硬件设备' })}
            testID="my-devices-manage-hardware"
          >
            <Text style={styles.rowLabel}>{t({ en: 'Pair or remove hardware', zh: '配对或移除硬件设备' })}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.row}
            onPress={() => navigation.navigate('WearableHub')}
            accessibilityRole="button"
            accessibilityLabel={t({ en: 'Watches and wearables', zh: '手表与穿戴设备' })}
            testID="my-devices-wearables"
          >
            <Text style={styles.rowLabel}>{t({ en: 'Watches and wearables', zh: '手表与穿戴设备' })}</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 20, gap: 10, paddingBottom: 40 + GLOBAL_PTT_SCROLL_INSET },
    title: { color: c.textPrimary, fontSize: 26, fontWeight: '800', marginBottom: 6 },
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 8 },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    block: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
    item: { minHeight: 44, justifyContent: 'center', gap: 2 },
    hardwareRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
    hardwareText: { flex: 1, gap: 2 },
    hardwareFocused: { borderColor: c.warning, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10 },
    focusNotice: { backgroundColor: c.bgCard, borderColor: c.warning, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
    focusTitle: { color: c.textPrimary, fontSize: 15, fontWeight: '800' },
    revokeButton: {
      minHeight: 40,
      minWidth: 72,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.danger,
      alignItems: 'center',
      justifyContent: 'center',
    },
    revokeText: { color: c.danger, fontSize: 13, fontWeight: '800' },
    itemLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '700' },
    itemHint: { color: c.textMuted, fontSize: 12 },
    row: {
      minHeight: 52,
      backgroundColor: c.bgCard,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    rowLabel: { color: c.textPrimary, fontSize: 15, fontWeight: '600', flexShrink: 1 },
    chevron: { color: c.textMuted, fontSize: 20 },
  });
