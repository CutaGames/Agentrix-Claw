/**
 * 「在这里粘贴」 on 我的 → 带入与备份 (backlog F-13, lane-friends FR-39, IOS-7 #2, T-20): paste what another AI remembers
 * about you, look at the preview, tick what goes in, write. The server flow and the rules are the web's
 * (services/memoryBringIn.ts). Nothing is written before the owner ticks and confirms; nothing is ticked at first.
 * Undo is on the web's 带入与备份 page; this card says so and opens it.
 * O-16 #6 (1.5.4): or pick an exported file on the phone (services/memoryBringInFile.ts): it becomes the same archive and
 * gets the same check, preview and ticks. The picker's native module is loaded only at the tap.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles, type Palette } from '../../theme/useTheme';
import {
  BRING_IN_FAILURE_COPY,
  BRING_IN_PRIMARY_COPY,
  BRING_IN_UNDO_COPY,
  BringInError,
  bringInPastedWords,
  type BringInArchiveInput,
  type BringInDraft,
} from '../../services/memoryBringIn';
import { mobileMemoryBringInClient, phoneBringInFileReader, pickBringInFileOnPhone } from '../../services/memoryBringInSession';
import { BRING_IN_FILE_COPY, BringInFileError, bringInFileArchive, bringInPrepareFailure } from '../../services/memoryBringInFile';
import { MY_IMPORT_FILE_WEB_BUTTON } from '../../services/myImportWords';
import { BRING_IN_POOL_COPY, allowImportedForPlatformModels, readContextRouting } from '../../services/contextRouting';
import type { ContextRoutingSettingsV1 } from '../../../shared/types/context-data-class';
import { useSignedInUserId } from './referralQueries';

const failureOf = (error: unknown) => (error instanceof BringInError ? error.failure : 'unavailable');
/** A failure before the upload: the file's own (type, size, no picker …) or the paste rules' 「没有能带进来的内容」. */
const fileFailureCopy = (error: unknown) =>
  error instanceof BringInFileError
    ? BRING_IN_FILE_COPY.failure[error.failure]
    : error instanceof BringInError
      ? BRING_IN_FAILURE_COPY[error.failure]
      : BRING_IN_FILE_COPY.failure.unreadable_file;

type PrepareInput = { kind: 'text'; text: string } | { kind: 'file'; archive: BringInArchiveInput };

export function MyImportPasteCard(props: { webUrl: string | null }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<BringInDraft | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // O-16 #6: a file picked on the phone becomes the same archive; the last input is kept so picking a primary Agent
  // (below) runs the same preview again.
  const [lastInput, setLastInput] = useState<PrepareInput | null>(null);
  const prepare = useMutation({
    mutationFn: (input: PrepareInput) =>
      input.kind === 'text' ? mobileMemoryBringInClient().prepare(input.text) : mobileMemoryBringInClient().prepareArchive(input.archive),
    onMutate: (input) => setLastInput(input),
    onSuccess: (made) => {
      setDraft(made);
      setTicked(new Set());
    },
  });
  // Pick (the picker module loads here, at the tap), check type and size, read, build the archive; then the preview.
  const pickFile = useMutation({
    mutationFn: async (): Promise<BringInArchiveInput | null> => {
      const picked = await pickBringInFileOnPhone();
      if (picked.status === 'canceled') return null;
      return bringInFileArchive(picked.file, phoneBringInFileReader);
    },
    onMutate: () => prepare.reset(),
    onSuccess: (archive) => {
      if (archive) prepare.mutate({ kind: 'file', archive });
    },
  });
  const write = useMutation({
    mutationFn: (input: { draft: BringInDraft; accepted: string[] }) => mobileMemoryBringInClient().write(input.draft, input.accepted),
  });
  // T-20 (C-119): no primary Agent yet. With Agents to pick from, the owner picks one here and the preview goes on;
  // only an account with no Agent at all gets the 「先建一个 Agent」 sentence.
  const userId = useSignedInUserId();
  const noPrimary = prepare.isError && failureOf(prepare.error) === 'no_agent';
  const choices = useQuery({
    queryKey: ['memory-bring-in', 'primary-choices', userId],
    queryFn: () => mobileMemoryBringInClient().primaryChoices(),
    enabled: noPrimary && !!userId,
    retry: 0,
    staleTime: 0,
  });
  const pick = useMutation({
    mutationFn: (agentAccountId: string) => {
      if (!choices.data) throw new BringInError('unreadable', 'primary_choice');
      return mobileMemoryBringInClient().choosePrimary(choices.data, agentAccountId);
    },
    onSuccess: () => prepare.mutate(lastInput ?? { kind: 'text', text }),
  });
  const picking = noPrimary && !!choices.data && choices.data.agents.length > 0;
  // C-120 (owner 12-02): what was brought in is private, so the platform's own models do not get it unless the owner allows
  // it. Read once the write is done; offer the switch only while the server sorts by data level (404: nothing is held back).
  const routing = useQuery({
    queryKey: ['context-routing', userId],
    queryFn: () => readContextRouting(),
    enabled: write.isSuccess && !!userId,
    retry: 0,
    staleTime: 0,
  });
  const allow = useMutation({ mutationFn: (current: ContextRoutingSettingsV1) => allowImportedForPlatformModels(current) });
  const busy = prepare.isPending || write.isPending || pick.isPending || pickFile.isPending;
  // A picked file the server finds nothing in gets the web's words and button, not the paste rules (debt3b MEDIUM-1).
  const prepareFailure = bringInPrepareFailure(prepare.error, lastInput?.kind ?? null);
  const toggle = (planItemId: string): void => {
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(planItemId)) next.delete(planItemId);
      else next.add(planItemId);
      return next;
    });
  };
  const startOver = (): void => {
    setDraft(null);
    setTicked(new Set());
    prepare.reset();
    write.reset();
    pick.reset();
    pickFile.reset();
    allow.reset();
    setLastInput(null);
  };
  const openWeb = (): void => {
    if (props.webUrl) void Linking.openURL(props.webUrl).catch(() => undefined);
  };

  if (write.isSuccess) {
    const open = routing.data?.status === 'open' ? routing.data : null;
    const allowedNow = allow.data?.status === 'open' && allow.data.importedAllowed;
    const allowFailed = allow.isError || (allow.isSuccess && !allowedNow);
    return (
      <View style={styles.card} testID="my-import-paste-done">
        <Text style={styles.heading}>{t({ zh: `写好了 ${write.data.written} 条。`, en: `${write.data.written} written.` })}</Text>
        <Text style={styles.muted}>{t(BRING_IN_UNDO_COPY)}</Text>
        {open && (open.importedAllowed || allowedNow) ? (
          <Text style={styles.muted} testID="my-import-paste-pool-on">{t(BRING_IN_POOL_COPY.allowed)}</Text>
        ) : open ? (
          <View style={styles.choice} testID="my-import-paste-pool-offer">
            <Text style={styles.heading}>{t(BRING_IN_POOL_COPY.heading)}</Text>
            <Text style={styles.muted}>{t(BRING_IN_POOL_COPY.body)}</Text>
            <TouchableOpacity
              style={[styles.primary, allow.isPending ? styles.disabled : null]}
              onPress={() => allow.mutate(open.settings)}
              disabled={allow.isPending}
              accessibilityRole="button"
              testID="my-import-paste-pool-allow"
            >
              {allow.isPending ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t(BRING_IN_POOL_COPY.allow)}</Text>}
            </TouchableOpacity>
            {allowFailed ? <Text style={styles.error} testID="my-import-paste-pool-error">{t(BRING_IN_POOL_COPY.failed)}</Text> : null}
          </View>
        ) : null}
        {props.webUrl ? (
          <TouchableOpacity style={styles.button} onPress={openWeb} accessibilityRole="link" testID="my-import-paste-undo-web">
            <Text style={styles.buttonText}>{t({ zh: '到网页上看回执、撤回', en: 'Receipt and undo on the web' })}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.button} onPress={startOver} accessibilityRole="button" testID="my-import-paste-again">
          <Text style={styles.buttonText}>{t({ zh: '再带一次', en: 'Bring in more' })}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (draft) {
    return (
      <View style={styles.card} testID="my-import-paste-preview">
        <Text style={styles.heading}>{t({ zh: '勾选要写进去的', en: 'Tick what should go in' })}</Text>
        <Text style={styles.muted}>{t(bringInPastedWords(draft))}</Text>
        {draft.memories.map((memory) => {
          const on = ticked.has(memory.planItemId);
          return (
            <TouchableOpacity
              key={memory.planItemId}
              style={[styles.row, on ? styles.rowOn : null]}
              onPress={() => toggle(memory.planItemId)}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busy }}
              testID={`my-import-paste-item-${memory.planItemId}`}
            >
              <Text style={styles.box}>{on ? '☑' : '☐'}</Text>
              <Text style={styles.rowText}>
                {memory.text}
                {memory.truncated ? '…' : ''}
                {memory.duplicate ? t({ zh: '（和上面一条一样）', en: ' (same as another line)' }) : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          style={[styles.primary, ticked.size === 0 || busy ? styles.disabled : null]}
          onPress={() => write.mutate({ draft, accepted: [...ticked] })}
          disabled={ticked.size === 0 || busy}
          accessibilityRole="button"
          testID="my-import-paste-write"
        >
          {write.isPending ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t({ zh: `写入 ${ticked.size} 条`, en: `Write ${ticked.size}` })}</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={startOver} disabled={busy} accessibilityRole="button" testID="my-import-paste-cancel">
          <Text style={styles.buttonText}>{t({ zh: '不写了', en: 'Do not write' })}</Text>
        </TouchableOpacity>
        {write.isError ? <Text style={styles.error} testID="my-import-paste-write-error">{t(BRING_IN_FAILURE_COPY[failureOf(write.error)])}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.card} testID="my-import-paste">
      <Text style={styles.heading}>{t({ zh: '在这里粘贴', en: 'Paste it here' })}</Text>
      <Text style={styles.muted}>
        {t({
          zh: '一行一条。先做安全检查、给你看预览，你勾了才写进你的主 Agent。像密钥的行会被丢掉。',
          en: 'One per line. A safety check and a preview come first; only what you tick goes into your primary Agent. Lines that look like keys are dropped.',
        })}
      </Text>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        multiline
        editable={!busy}
        placeholder={t({ zh: '例如：我不吃香菜。', en: 'For example: I do not eat coriander.' })}
        accessibilityLabel={t({ zh: '要带进来的记忆', en: 'Memory to bring in' })}
        testID="my-import-paste-input"
      />
      <TouchableOpacity
        style={[styles.primary, !text.trim() || busy ? styles.disabled : null]}
        onPress={() => prepare.mutate({ kind: 'text', text })}
        disabled={!text.trim() || busy}
        accessibilityRole="button"
        testID="my-import-paste-preview-button"
      >
        {prepare.isPending ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t({ zh: '看预览', en: 'Preview' })}</Text>}
      </TouchableOpacity>
      {prepare.isPending ? <Text style={styles.muted}>{t({ zh: '正在做安全检查，最多要两分钟。', en: 'Running the safety check; this can take up to two minutes.' })}</Text> : null}
      {/* O-16 #6: or pick an exported file on the phone; it goes through the same check, preview and ticks. */}
      <Text style={styles.muted} testID="my-import-file-hint">{t(BRING_IN_FILE_COPY.hint)}</Text>
      <TouchableOpacity
        style={[styles.button, busy ? styles.disabled : null]}
        onPress={() => pickFile.mutate()}
        disabled={busy}
        accessibilityRole="button"
        testID="my-import-file-pick"
      >
        {pickFile.isPending ? <ActivityIndicator /> : <Text style={styles.buttonText}>{t(BRING_IN_FILE_COPY.pick)}</Text>}
      </TouchableOpacity>
      {pickFile.isPending ? <Text style={styles.muted}>{t(BRING_IN_FILE_COPY.picking)}</Text> : null}
      {pickFile.isError ? <Text style={styles.error} testID="my-import-file-error">{t(fileFailureCopy(pickFile.error))}</Text> : null}
      {pickFile.isError && pickFile.error instanceof BringInFileError && pickFile.error.failure !== 'wrong_type' && props.webUrl ? (
        <TouchableOpacity style={styles.button} onPress={openWeb} accessibilityRole="link" testID="my-import-file-web">
          <Text style={styles.buttonText}>{t(MY_IMPORT_FILE_WEB_BUTTON)}</Text>
        </TouchableOpacity>
      ) : null}
      {picking && choices.data ? (
        <View style={styles.choice} testID="my-import-paste-primary">
          <Text style={styles.heading}>{t(BRING_IN_PRIMARY_COPY.heading)}</Text>
          <Text style={styles.muted}>{t(BRING_IN_PRIMARY_COPY.body)}</Text>
          {choices.data.agents.map((agent) => (
            <TouchableOpacity
              key={agent.agentAccountId}
              style={[styles.button, busy ? styles.disabled : null]}
              onPress={() => pick.mutate(agent.agentAccountId)}
              disabled={busy}
              accessibilityRole="button"
              testID={`my-import-paste-primary-${agent.agentAccountId}`}
            >
              {pick.isPending && pick.variables === agent.agentAccountId ? <ActivityIndicator /> : <Text style={styles.buttonText}>{t(BRING_IN_PRIMARY_COPY.choose(agent.name))}</Text>}
            </TouchableOpacity>
          ))}
          {pick.isError ? <Text style={styles.error} testID="my-import-paste-primary-error">{t(BRING_IN_FAILURE_COPY[failureOf(pick.error)])}</Text> : null}
        </View>
      ) : prepare.isError && !(noPrimary && choices.isPending) ? (
        <>
          <Text style={styles.error} testID="my-import-paste-error">{t(prepareFailure.words)}</Text>
          {prepareFailure.offerWeb && props.webUrl ? (
            <TouchableOpacity style={styles.button} onPress={openWeb} accessibilityRole="link" testID="my-import-file-checked-web">
              <Text style={styles.buttonText}>{t(MY_IMPORT_FILE_WEB_BUTTON)}</Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
    choice: { gap: 8, paddingTop: 4 },
    heading: { color: c.textPrimary, fontSize: 16, fontWeight: '800' },
    muted: { color: c.textMuted, fontSize: 13, lineHeight: 19 },
    error: { color: c.textPrimary, fontSize: 13, lineHeight: 19, fontWeight: '600' },
    input: { minHeight: 120, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.textPrimary, fontSize: 14, lineHeight: 20, textAlignVertical: 'top' },
    row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', minHeight: 44, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: c.border },
    rowOn: { borderColor: c.accent },
    box: { color: c.textPrimary, fontSize: 18, lineHeight: 22 },
    rowText: { flex: 1, color: c.textPrimary, fontSize: 14, lineHeight: 20 },
    primary: { minHeight: 48, paddingHorizontal: 18, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 15, fontWeight: '800' },
    disabled: { opacity: 0.5 },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
  });
