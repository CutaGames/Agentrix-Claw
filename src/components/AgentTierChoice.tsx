/**
 * AgentTierChoice — the tiers for the sender of another Agent's request (M-28 ⑥): buttons a finger can hit (44 dp), the
 * tier in force marked, and nothing written until the owner confirms the one picked. Used on 需要你 and on the
 * passport's requests.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { agentCollaborationPresetPreviewV1, type AgentCollaborationAudienceV1 } from '../../shared/types/agent-collaboration';
import { AGENT_COLLABORATION_PASS_PRESETS_ENABLED, AGENT_COLLABORATION_TIER_COPY, agentTierConfirmWords } from '../services/agentCollaboration';
import { useThemedStyles, type Palette } from '../theme/useTheme';

type Lang = 'zh' | 'en';

export function AgentTierChoice(props: {
  choices: readonly AgentCollaborationAudienceV1[];
  /** The tier in force; null on 需要你, where the owner has not decided yet. */
  current: AgentCollaborationAudienceV1 | null;
  lang: Lang;
  busy?: boolean;
  onConfirm: (choice: AgentCollaborationAudienceV1) => void;
  testID: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<AgentCollaborationAudienceV1 | null>(null);
  const shown = picked ?? props.current;
  return (
    <View style={styles.wrap}>
      <View style={styles.row} accessibilityRole="radiogroup">
        {props.choices.map((choice) => {
          const on = shown === choice;
          return (
            <TouchableOpacity
              key={choice}
              accessibilityRole="radio"
              accessibilityState={{ selected: on, checked: on }}
              onPress={() => setPicked(choice === props.current ? null : choice)}
              style={[styles.choice, choice === props.current ? styles.choiceCurrent : null, on ? styles.choiceOn : null]}
              testID={`${props.testID}-${choice}`}
            >
              <Text style={on ? styles.choiceTextOn : styles.choiceText}>{AGENT_COLLABORATION_TIER_COPY[choice][props.lang]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {picked ? (
        <>
          {AGENT_COLLABORATION_PASS_PRESETS_ENABLED && picked !== 'stranger' ? (
            <Text style={styles.muted}>{agentCollaborationPresetPreviewV1(picked)[props.lang]}</Text>
          ) : null}
          <View style={styles.row}>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={props.busy}
              onPress={() => {
                props.onConfirm(picked);
                setPicked(null);
              }}
              style={[styles.confirm, props.busy ? styles.off : null]}
              testID={`${props.testID}-confirm`}
            >
              <Text style={styles.confirmText}>{agentTierConfirmWords(picked, props.current)[props.lang]}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setPicked(null)} style={styles.cancel} testID={`${props.testID}-cancel`}>
              <Text style={styles.cancelText}>{props.lang === 'zh' ? '取消' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}
    </View>
  );
}

const makeStyles = (p: Palette) =>
  StyleSheet.create({
    wrap: { gap: 8, marginTop: 6 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: { minHeight: 44, minWidth: 64, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
    choiceCurrent: { borderColor: p.accent },
    choiceOn: { backgroundColor: p.accent, borderColor: p.accent },
    choiceText: { color: p.text, fontSize: 14, fontWeight: '600' },
    choiceTextOn: { color: p.onAccent, fontSize: 14, fontWeight: '700' },
    confirm: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' },
    confirmText: { color: p.onAccent, fontSize: 14, fontWeight: '700' },
    cancel: { minHeight: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
    cancelText: { color: p.textMuted, fontSize: 14, fontWeight: '600' },
    muted: { color: p.textMuted, fontSize: 13, lineHeight: 19 },
    off: { opacity: 0.45 },
  });
