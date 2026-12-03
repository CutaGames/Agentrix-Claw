/**
 * DeviceRentalScreen — 我的 → 设备 → 设备出租和机器任务 (T-24, R13; deviceRental.ts). Registered only behind
 * EXPO_PUBLIC_DEVICE_RENTAL_ENABLED=1. Three blocks, each read on its own and shown as the server answered:
 * - 我挂出去的: my offers; for a device that declared local inference, hours, price and jobs per day → rule + offer.
 * - 租一台干活: other owners' offers; the active Agent orders one job. Over its no-approval amount the order waits for the
 *   owner's card (事项 → 待我处理); 「批准好了，再下单」 sends the same order with the card's reference.
 * - 机器任务: what my Agent rented and what was rented from me; each opens its device receipt (who, what, how long, how
 *   much, whether the signatures check out). Everything is the rental's test ledger; no real money.
 */
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiConfig } from '../../services/api';
import { mobileV6HttpTransport } from '../../services/mobileV6Runtime';
import {
  DEVICE_RENTAL_COPY,
  DEVICE_RENTAL_FAILURE_COPY,
  createMobileDeviceRentalClient,
  RENTAL_TASK_STATUS_COPY,
  rentalCapabilityLabel,
  rentalOrderMaxLine,
  rentalPerDayCopy,
  rentalReceiptLines,
  rentalRuleFromDraft,
  type MobileDeviceRentalClientV1,
  type RentalReceiptLinesV1,
} from '../../services/deviceRental';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { useAuthStore } from '../../stores/authStore';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import type { DeviceRentalOfferV0 } from '../../../shared/types/device-capability';
import type { MachineTaskViewV1 } from '../../../shared/types/machine-task';

type Copy = { zh: string; en: string };

function client(): MobileDeviceRentalClientV1 {
  return createMobileDeviceRentalClient({
    transport: mobileV6HttpTransport,
    baseUrl: getApiConfig().baseUrl || 'https://api.agentrix.top/api',
    token: () => getApiConfig().token || useAuthStore.getState().token,
  });
}

const usd = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
const timezone = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
})();

export function DeviceRentalScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const activeInstance = useAuthStore((state) => state.activeInstance);
  const agentAccountId: string = activeInstance?.agentAccountId ?? activeInstance?.metadata?.agentAccountId ?? '';

  const devices = useQuery({ queryKey: ['device-rental', 'devices'], queryFn: () => client().rentableDevices(), retry: 0 });
  const mine = useQuery({ queryKey: ['device-rental', 'mine'], queryFn: () => client().myOffers(), retry: 0 });
  const offers = useQuery({ queryKey: ['device-rental', 'offers'], queryFn: () => client().offers(), retry: 0 });
  const bought = useQuery({ queryKey: ['device-rental', 'tasks', 'buyer'], queryFn: () => client().tasks('buyer'), retry: 0 });
  const sold = useQuery({ queryKey: ['device-rental', 'tasks', 'seller'], queryFn: () => client().tasks('seller'), retry: 0 });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['device-rental'] });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="device-rental-screen">
      <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.testMode)}</Text>

      <Text style={styles.section}>{t(DEVICE_RENTAL_COPY.mine)}</Text>
      <View style={styles.block}>
        {mine.data?.ok === true
          ? mine.data.value.map((offer) => (
              <Text key={offer.offerRef} style={styles.item}>
                {`${offer.deviceId.slice(0, 14)} · ${t(DEVICE_RENTAL_COPY.priceLine)} ${usd(offer.priceCentsPerUnit)} · ${t(rentalPerDayCopy(offer.maxJobsPerDay))}${offer.pausedAt ? ` · ${t(DEVICE_RENTAL_COPY.paused)}` : ''}`}
              </Text>
            ))
          : null}
        {mine.data?.ok === false ? <Text style={styles.note}>{t(DEVICE_RENTAL_FAILURE_COPY[mine.data.failure])}</Text> : null}
        {devices.data?.ok === true && devices.data.value.length === 0 ? <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.noDevice)}</Text> : null}
        {devices.data?.ok === true ? devices.data.value.map((deviceId) => <PublishForm key={deviceId} deviceId={deviceId} onDone={refresh} />) : null}
      </View>

      <Text style={styles.section}>{t(DEVICE_RENTAL_COPY.rent)}</Text>
      <View style={styles.block}>
        {offers.isLoading ? <ActivityIndicator /> : null}
        {offers.data?.ok === false ? <Text style={styles.note}>{t(DEVICE_RENTAL_FAILURE_COPY[offers.data.failure])}</Text> : null}
        {offers.data?.ok === true && offers.data.value.length === 0 ? <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.noOffers)}</Text> : null}
        {!agentAccountId ? <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.noAgent)}</Text> : null}
        {offers.data?.ok === true && agentAccountId
          ? offers.data.value.map((offer) => <OrderForm key={offer.offerRef} offer={offer} agentAccountId={agentAccountId} onDone={refresh} />)
          : null}
      </View>

      <Text style={styles.section}>{t(DEVICE_RENTAL_COPY.tasks)}</Text>
      <TaskList title={DEVICE_RENTAL_COPY.bought} read={bought.data} />
      <TaskList title={DEVICE_RENTAL_COPY.sold} read={sold.data} />
    </ScrollView>
  );
}

function PublishForm({ deviceId, onDone }: { deviceId: string; onDone: () => void }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [windows, setWindows] = useState('00:00-00:00');
  const [price, setPrice] = useState('0.25');
  const [maxJobs, setMaxJobs] = useState('10');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ copy: Copy; ok: boolean } | null>(null);
  const publish = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const c = client();
    const read = await c.rules(deviceId);
    const existing = read.ok === true ? read.value.find((rule) => rule.capabilityType === 'llm.generate.v1') ?? null : null;
    const built = rentalRuleFromDraft(existing, deviceId, { windows, priceDollars: price, maxJobsPerDay: maxJobs }, timezone);
    if (built.ok === false) {
      setBusy(false);
      setMessage({ copy: DEVICE_RENTAL_COPY.draftInvalid, ok: false });
      return;
    }
    const saved = await c.putRule(built.rule);
    const listed = saved.ok === true ? await c.publishOffer({ deviceId, priceCentsPerUnit: built.priceCents, maxJobsPerDay: built.maxJobs }) : saved;
    setBusy(false);
    setMessage(listed.ok === true ? { copy: DEVICE_RENTAL_COPY.published, ok: true } : { copy: DEVICE_RENTAL_FAILURE_COPY[listed.failure], ok: false });
    onDone();
  };
  return (
    <View style={styles.form} testID={`device-rental-publish-${deviceId}`}>
      <Text style={styles.item}>{deviceId}</Text>
      <Text style={styles.label}>{t(DEVICE_RENTAL_COPY.windows)}</Text>
      <TextInput value={windows} onChangeText={setWindows} multiline style={styles.input} accessibilityLabel={t(DEVICE_RENTAL_COPY.windows)} />
      <Text style={styles.label}>{t(DEVICE_RENTAL_COPY.price)}</Text>
      <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={styles.input} accessibilityLabel={t(DEVICE_RENTAL_COPY.price)} />
      <Text style={styles.label}>{t(DEVICE_RENTAL_COPY.maxJobs)}</Text>
      <TextInput value={maxJobs} onChangeText={setMaxJobs} keyboardType="number-pad" style={styles.input} accessibilityLabel={t(DEVICE_RENTAL_COPY.maxJobs)} />
      <TouchableOpacity onPress={() => void publish()} disabled={busy} accessibilityRole="button" style={[styles.primary, busy ? styles.disabled : null]} testID="device-rental-publish">
        <Text style={styles.primaryText}>{t(DEVICE_RENTAL_COPY.publish)}</Text>
      </TouchableOpacity>
      {message ? <Text style={message.ok ? styles.ok : styles.danger}>{t(message.copy)}</Text> : null}
    </View>
  );
}

function OrderForm({ offer, agentAccountId, onDone }: { offer: DeviceRentalOfferV0; agentAccountId: string; onDone: () => void }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [task, setTask] = useState('');
  const [maxUnits, setMaxUnits] = useState('1');
  const [busy, setBusy] = useState(false);
  const [approvalRef, setApprovalRef] = useState<string | null>(null);
  const [message, setMessage] = useState<{ copy: Copy; ok: boolean } | null>(null);
  const maxLine = rentalOrderMaxLine(maxUnits, offer.priceCentsPerUnit);
  const order = async (withApproval: boolean) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const units = /^\d{1,4}$/.test(maxUnits.trim()) ? Number(maxUnits.trim()) : 0;
    const result = await client().order({ offerRef: offer.offerRef, buyerAgentAccountId: agentAccountId, maxUnits: units, input: task, ...(withApproval && approvalRef ? { approvalRef } : {}) });
    setBusy(false);
    if (result.ok === true) {
      setApprovalRef(null);
      setMessage({ copy: DEVICE_RENTAL_COPY.ordered, ok: true });
      onDone();
      return;
    }
    if (result.failure === 'approval_required') {
      if ('approvalRef' in result && result.approvalRef) setApprovalRef(result.approvalRef);
      setMessage({ copy: DEVICE_RENTAL_COPY.approvalRequired, ok: false });
      return;
    }
    if (result.failure === 'approval_not_usable') setApprovalRef(null);
    setMessage({ copy: DEVICE_RENTAL_FAILURE_COPY[result.failure], ok: false });
  };
  return (
    <View style={styles.form} testID={`device-rental-offer-${offer.offerRef}`}>
      <Text style={styles.item}>
        {`${offer.sellerAgentId} · ${t(DEVICE_RENTAL_COPY.priceLine)} ${usd(offer.priceCentsPerUnit)} · ${t(DEVICE_RENTAL_COPY.reputation)} ${offer.reputation.completedJobs}`}
      </Text>
      <Text style={styles.label}>{t(DEVICE_RENTAL_COPY.task)}</Text>
      {/* Review L3: a changed order is another order; its card (if any) no longer fits, so a new one may be asked for. */}
      <TextInput value={task} onChangeText={(v) => { setTask(v); setApprovalRef(null); }} multiline style={styles.input} accessibilityLabel={t(DEVICE_RENTAL_COPY.task)} />
      <Text style={styles.label}>{t(DEVICE_RENTAL_COPY.maxUnits)}</Text>
      <TextInput value={maxUnits} onChangeText={(v) => { setMaxUnits(v); setApprovalRef(null); }} keyboardType="number-pad" style={styles.input} accessibilityLabel={t(DEVICE_RENTAL_COPY.maxUnits)} />
      {maxLine ? <Text style={styles.item} testID="device-rental-order-max">{t(maxLine)}</Text> : null}
      <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.inputGoesOut)}</Text>
      <View style={styles.row}>
        {/* Review L3: while a card waits for this order, the first button is off: tapping it again would ask for another card. */}
        <TouchableOpacity onPress={() => void order(false)} disabled={busy || !offer.availableNow || approvalRef !== null} accessibilityRole="button" style={[styles.primary, busy || !offer.availableNow || approvalRef !== null ? styles.disabled : null]} testID="device-rental-order">
          <Text style={styles.primaryText}>{t(DEVICE_RENTAL_COPY.order)}</Text>
        </TouchableOpacity>
        {approvalRef ? (
          <TouchableOpacity onPress={() => void order(true)} disabled={busy} accessibilityRole="button" style={styles.secondary} testID="device-rental-order-approved">
            <Text style={styles.secondaryText}>{t(DEVICE_RENTAL_COPY.orderAgain)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {message ? <Text style={message.ok ? styles.ok : styles.danger}>{t(message.copy)}</Text> : null}
    </View>
  );
}

function TaskList({ title, read }: { title: Copy; read: Awaited<ReturnType<MobileDeviceRentalClientV1['tasks']>> | undefined }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{t(title)}</Text>
      {read?.ok === false ? <Text style={styles.note}>{t(DEVICE_RENTAL_FAILURE_COPY[read.failure])}</Text> : null}
      {read?.ok === true && read.value.length === 0 ? <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.noTasks)}</Text> : null}
      {read?.ok === true ? read.value.map((task) => <TaskRow key={task.taskRef} task={task} />) : null}
    </View>
  );
}

function TaskRow({ task }: { task: MachineTaskViewV1 }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const receipt = useQuery({ queryKey: ['device-rental', 'receipt', task.taskRef], queryFn: () => client().receipt(task.taskRef), enabled: open && task.receipt.state === 'issued', retry: 0 });
  const lines: RentalReceiptLinesV1 | null = receipt.data?.ok === true ? rentalReceiptLines(receipt.data.value) : null;
  return (
    <View style={styles.task} testID={`device-rental-task-${task.taskRef}`}>
      <Text style={styles.item}>{`${t(rentalCapabilityLabel(task.bounds.capabilityType))} · ${t(RENTAL_TASK_STATUS_COPY[task.status] ?? RENTAL_TASK_STATUS_COPY.pending)}${task.ledger.amountCents !== null ? ` · ${t(DEVICE_RENTAL_COPY.amount)} ${usd(task.ledger.amountCents)}` : ''}`}</Text>
      <TouchableOpacity onPress={() => setOpen(!open)} accessibilityRole="button" style={styles.linkButton}>
        <Text style={styles.linkText}>{t(DEVICE_RENTAL_COPY.receipt)}</Text>
      </TouchableOpacity>
      {open && task.receipt.state !== 'issued' ? <Text style={styles.note}>{t(DEVICE_RENTAL_COPY.noReceipt)}</Text> : null}
      {open && receipt.data?.ok === false ? <Text style={styles.note}>{t(DEVICE_RENTAL_FAILURE_COPY[receipt.data.failure])}</Text> : null}
      {open && lines ? (
        <View testID={`device-rental-receipt-${task.taskRef}`}>
          {[lines.who, lines.what, lines.howLong, lines.howMuch].map((line) => (
            <Text key={line.en} style={styles.note}>{t(line)}</Text>
          ))}
          <Text style={lines.signatureOk ? styles.ok : styles.danger}>{t(lines.signature)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bgPrimary },
    content: { padding: 18, paddingBottom: 48 + GLOBAL_PTT_SCROLL_INSET, gap: 12 },
    section: { color: c.textSecondary, fontSize: 13, fontWeight: '700', marginTop: 4 },
    block: { backgroundColor: c.bgCard, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: c.border, gap: 8 },
    form: { gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.border },
    task: { gap: 4, paddingVertical: 4, borderTopWidth: 1, borderTopColor: c.border },
    item: { color: c.textPrimary, fontSize: 13, fontWeight: '700' },
    label: { color: c.textPrimary, fontSize: 13, fontWeight: '700' },
    note: { color: c.textSecondary, fontSize: 13, lineHeight: 20 },
    input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, color: c.textPrimary, fontSize: 14 },
    row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    primary: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
    secondary: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    ok: { color: c.success, fontSize: 13, fontWeight: '800' },
    danger: { color: c.danger, fontSize: 13, fontWeight: '800' },
    linkButton: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
    linkText: { color: c.accent, fontSize: 13, fontWeight: '800' },
  });
