/**
 * 转介 → 分身先聊 (A5): the owner's own settings for "two twins talk first", the web's TwinPrechatSettings on the phone.
 * Both switches start off. The card says, per kind of request, take / do not take / leave blank, which areas, and one
 * sentence in the owner's own words, plus up to three conditions a peer's twin may ask about by code. The whole form is
 * checked with the shared decoder before anything is sent (a wrong field is named next to it and next to 保存), and the card
 * goes out only when it changed: every saved card is a new version (`cardRev`) that the twin's answers cite.
 * Only in EXPO_PUBLIC_TWIN_PRECHAT=1 builds; a 404 (the server switch, or outside the L9 list) says it is not open.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../stores/i18nStore';
import { useThemedStyles } from '../../theme/useTheme';
import { GLOBAL_PTT_SCROLL_INSET } from '../../services/pushToTalk';
import { INTRODUCTION_NEED_REGIONS_V1 } from '../../../shared/types/introduction';
import { TWIN_PRECHAT_CARD_CATEGORIES_V0, TWIN_PRECHAT_LIMITS_V0, type TwinPrechatCardCategoryV0, type TwinPrechatProfileV0 } from '../../../shared/types/twin-prechat';
import { IntroductionsError } from '../../services/introductions';
import { NEED_CATEGORY_LABELS, NEED_REGION_LABELS, type Words } from '../../services/introductionWords';
import {
  TWIN_PRECHAT_WORDS as W,
  twinPrechatCardRevWords,
  twinPrechatFormFrom,
  twinPrechatSavePatch,
  type TwinPrechatConditionForm,
  type TwinPrechatEntryForm,
  type TwinPrechatFieldError,
  type TwinPrechatForm,
} from '../../services/twinPrechat';
import { mobileTwinPrechatClient } from '../../services/twinPrechatSession';
import { TwinFormFrame } from './TwinFormFrame';
import { TwinRepresentationHint } from './TwinRepresentationHint';
import { TwinEveryoneButton, TwinEveryoneCheck, makeTwinEveryoneStyles } from './TwinEveryoneParts';
import { REFERRALS_KEY, useSignedInUserId } from './referralQueries';

const TEXT_MAX = TWIN_PRECHAT_LIMITS_V0.textMax;

export function TwinPrechatSettingsScreen() {
  const { t } = useI18n();
  const styles = useThemedStyles(makeTwinEveryoneStyles);
  const queryClient = useQueryClient();
  const userId = useSignedInUserId();
  const key = [...REFERRALS_KEY, 'prechat-profile', userId];
  // Read once for the form; the form is not reset by a read in the background while the owner edits it.
  const profile = useQuery({ queryKey: key, queryFn: () => mobileTwinPrechatClient().profile(), enabled: !!userId, retry: 0, staleTime: Infinity });

  const [base, setBase] = useState<TwinPrechatProfileV0 | null>(null);
  const [form, setForm] = useState<TwinPrechatForm | null>(null);
  const [error, setError] = useState<TwinPrechatFieldError | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const nextKey = useRef(1000);
  useEffect(() => {
    if (!profile.data || base) return;
    setBase(profile.data);
    setForm(twinPrechatFormFrom(profile.data));
  }, [profile.data, base]);

  const edit = (change: (current: TwinPrechatForm) => TwinPrechatForm) => {
    setForm((current) => (current ? change(current) : current));
    if (state === 'saved') setState('idle');
  };
  const editEntry = (category: TwinPrechatCardCategoryV0, change: Partial<TwinPrechatEntryForm>) =>
    edit((current) => ({ ...current, entries: { ...current.entries, [category]: { ...current.entries[category], ...change } } }));
  const editCondition = (conditionKey: number, change: Partial<TwinPrechatConditionForm>) =>
    edit((current) => ({ ...current, conditions: current.conditions.map((condition) => (condition.key === conditionKey ? { ...condition, ...change } : condition)) }));

  const save = async () => {
    if (!form || !base || state === 'saving') return;
    const built = twinPrechatSavePatch(form, base);
    if (built.ok === false) return setError(built.error);
    setError(null);
    setState('saving');
    try {
      const saved = await mobileTwinPrechatClient().saveProfile(built.patch);
      queryClient.setQueryData(key, saved);
      setBase(saved);
      setForm(twinPrechatFormFrom(saved));
      return setState('saved');
    } catch {
      return setState('failed');
    }
  };

  const errorLine = (id: string) =>
    error?.id === id ? (
      <Text style={styles.problem} accessibilityLiveRegion="polite" testID={`twin-prechat-error-${id}`}>
        {error.words.map((words) => t(words)).join(' ')}
      </Text>
    ) : null;
  const radio = (on: boolean, label: Words, onPress: () => void, testID?: string) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on, checked: on }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} testID={testID}>
      <Text style={[styles.pill, on ? styles.pillOn : null]}>{t(label)}</Text>
    </TouchableOpacity>
  );

  const closed = profile.isError && profile.error instanceof IntroductionsError && profile.error.failure === 'not_found';

  return (
    <TwinFormFrame style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: 24 + GLOBAL_PTT_SCROLL_INSET }]} testID="twin-prechat-settings">
      <Text style={styles.title} accessibilityRole="header">
        {t(W.settingsTitle)}
      </Text>
      <Text style={styles.muted}>{t(W.settingsIntro)}</Text>
      {profile.isLoading ? <ActivityIndicator /> : null}
      {closed ? (
        <View style={styles.card} testID="twin-prechat-settings-closed">
          <Text style={styles.body}>{t({ zh: '分身先聊还没对你开放。', en: 'Twins talking first is not open to you yet.' })}</Text>
        </View>
      ) : null}
      {profile.isError && !closed ? (
        <View style={styles.card}>
          <Text style={styles.body}>{t(W.unreadable)}</Text>
          <TwinEveryoneButton styles={styles} label={t(W.retry)} onPress={() => void profile.refetch()} />
        </View>
      ) : null}
      {form && base ? (
        <>
          <View style={styles.card}>
            <TwinEveryoneCheck styles={styles} checked={form.initiatorOptIn} onChange={(on) => edit((current) => ({ ...current, initiatorOptIn: on }))} label={t(W.initiatorOptIn)} testID="twin-prechat-initiator-opt-in" />
            <TwinEveryoneCheck styles={styles} checked={form.responderOptIn} onChange={(on) => edit((current) => ({ ...current, responderOptIn: on }))} label={t(W.responderOptIn)} testID="twin-prechat-responder-opt-in" />
            {/* C-121 F1 item 3 (T-15): each twin passes its own 代表范围 (other Agents, A2A) before a round; widening is on the web only. */}
            <TwinRepresentationHint use="prechat" on={form.initiatorOptIn || form.responderOptIn} />
            <Text style={styles.label}>{t(W.dailyCap)}</Text>
            <TextInput
              style={styles.inputLine}
              value={form.dailyCap}
              onChangeText={(text) => edit((current) => ({ ...current, dailyCap: text }))}
              keyboardType="number-pad"
              maxLength={2}
              accessibilityLabel={t(W.dailyCap)}
              testID="twin-prechat-daily-cap"
            />
            <Text style={styles.muted}>{t(W.dailyCapHint)}</Text>
            {errorLine('cap')}
          </View>

          <View style={styles.card} testID="twin-prechat-card">
            <Text style={styles.cardTitle}>{t(W.cardTitle)}</Text>
            <Text style={styles.muted} testID="twin-prechat-card-rev">{`${base.cardRev > 0 ? t(twinPrechatCardRevWords(base.cardRev)) : t(W.cardNoRev)} ${t(W.cardRevNote)}`}</Text>
            {TWIN_PRECHAT_CARD_CATEGORIES_V0.map((category) => {
              const entry = form.entries[category];
              return (
                <View key={category} style={styles.item} testID={`twin-prechat-entry-${category}`}>
                  <Text style={styles.body}>{t(NEED_CATEGORY_LABELS[category])}</Text>
                  <View style={styles.row}>
                    {radio(entry.choice === 'takes', W.takes, () => editEntry(category, { choice: 'takes' }), `twin-prechat-${category}-takes`)}
                    {radio(entry.choice === 'declines', W.declines, () => editEntry(category, { choice: 'declines' }), `twin-prechat-${category}-declines`)}
                    {radio(entry.choice === 'unset', W.unset, () => editEntry(category, { choice: 'unset' }), `twin-prechat-${category}-unset`)}
                  </View>
                  {entry.choice === 'takes' ? (
                    <>
                      <Text style={styles.label}>{t(W.regionsLegend)}</Text>
                      <View style={styles.row}>
                        {INTRODUCTION_NEED_REGIONS_V1.map((region) => {
                          const on = entry.regions.includes(region);
                          return (
                            <TouchableOpacity
                              key={region}
                              onPress={() => editEntry(category, { regions: on ? entry.regions.filter((r) => r !== region) : [...entry.regions, region] })}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: on }}
                              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                            >
                              <Text style={[styles.pill, on ? styles.pillOn : null]}>{t(NEED_REGION_LABELS[region])}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                      {errorLine(`entry:${category}:regions`)}
                    </>
                  ) : null}
                  {entry.choice !== 'unset' ? (
                    <>
                      <Text style={styles.label}>{t(W.ownWords)}</Text>
                      <TextInput
                        style={styles.input}
                        value={entry.text}
                        onChangeText={(text) => editEntry(category, { text })}
                        multiline
                        maxLength={TEXT_MAX * 2}
                        accessibilityLabel={`${t(NEED_CATEGORY_LABELS[category])} · ${t(W.ownWords)}`}
                        testID={`twin-prechat-${category}-text`}
                      />
                      {errorLine(`entry:${category}:text`)}
                    </>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={styles.card} testID="twin-prechat-conditions">
            <Text style={styles.cardTitle}>{t(W.conditionsTitle)}</Text>
            {form.conditions.map((condition, index) => (
              <View key={condition.key} style={styles.item} testID="twin-prechat-condition">
                <Text style={styles.label}>{`${t(W.conditionRef)} ${index + 1}`}</Text>
                <TextInput
                  style={styles.inputLine}
                  value={condition.ref}
                  onChangeText={(text) => editCondition(condition.key, { ref: text })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={`${t(W.conditionRef)} ${index + 1}`}
                  testID={`twin-prechat-condition-${index}-ref`}
                />
                <Text style={styles.muted}>{t(W.conditionRefHint)}</Text>
                {errorLine(`condition:${condition.key}:ref`)}
                <Text style={styles.label}>{t(W.ownWords)}</Text>
                <TextInput
                  style={styles.input}
                  value={condition.text}
                  onChangeText={(text) => editCondition(condition.key, { text })}
                  multiline
                  maxLength={TEXT_MAX * 2}
                  accessibilityLabel={`${t(W.conditionRef)} ${index + 1} · ${t(W.ownWords)}`}
                  testID={`twin-prechat-condition-${index}-text`}
                />
                {errorLine(`condition:${condition.key}:text`)}
                <TwinEveryoneButton
                  styles={styles}
                  label={t(W.removeCondition)}
                  onPress={() => edit((current) => ({ ...current, conditions: current.conditions.filter((c) => c.key !== condition.key) }))}
                />
              </View>
            ))}
            {form.conditions.length < TWIN_PRECHAT_LIMITS_V0.conditionsMax ? (
              <TwinEveryoneButton
                styles={styles}
                label={t(W.addCondition)}
                onPress={() => {
                  nextKey.current += 1;
                  const conditionKey = nextKey.current;
                  edit((current) => ({ ...current, conditions: [...current.conditions, { key: conditionKey, ref: '', text: '' }] }));
                }}
                testID="twin-prechat-add-condition"
              />
            ) : null}
          </View>

          {error ? (
            <Text style={styles.problem} accessibilityLiveRegion="polite" testID="twin-prechat-error">
              {`${error.where ? `${t(error.where)}${t({ zh: '：', en: ': ' })}` : ''}${error.words.map((words) => t(words)).join(' ')}`}
            </Text>
          ) : null}
          <TwinEveryoneButton styles={styles} kind="primary" label={state === 'saving' ? t(W.saving) : t(W.save)} disabled={state === 'saving'} onPress={() => void save()} testID="twin-prechat-save" />
          {state === 'saved' ? <Text style={styles.ok} accessibilityLiveRegion="polite">{t(W.saved)}</Text> : null}
          {state === 'failed' ? <Text style={styles.problem} accessibilityLiveRegion="polite">{t(W.saveFailed)}</Text> : null}
        </>
      ) : null}
    </TwinFormFrame>
  );
}
