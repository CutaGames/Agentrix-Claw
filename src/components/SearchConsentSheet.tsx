/**
 * Asks before 深度搜索 sends words to a search engine (O-34, m154 fix 7). Shows the words, lets the person cut them down,
 * and opens Google only where this run reached it, otherwise Bing. Nothing leaves the phone until 「用 … 搜索」 is tapped.
 */
import React, { useState } from 'react';
import { Alert, Linking, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';
import { useGoogleReachability } from '../hooks/useGoogleReachability';
import { SEARCH_CONSENT_COPY, SEARCH_QUERY_MAX, searchEngineFor, searchUrl } from '../services/webSearchHandoff';

export function SearchConsentSheet({ initialQuery, onClose }: { initialQuery: string; onClose: () => void }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const engine = searchEngineFor(useGoogleReachability());
  const [query, setQuery] = useState(initialQuery);

  const search = () => {
    const url = searchUrl(engine, query);
    if (!url) {
      Alert.alert(t(SEARCH_CONSENT_COPY.empty));
      return;
    }
    onClose();
    Linking.openURL(url).catch(() => {});
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet} testID="search-consent-sheet">
          <Text style={styles.title} accessibilityRole="header">{t(SEARCH_CONSENT_COPY.title)}</Text>
          <Text style={styles.body}>{t(SEARCH_CONSENT_COPY.body)}</Text>
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            multiline
            maxLength={SEARCH_QUERY_MAX}
            autoFocus
            testID="search-consent-query"
            accessibilityLabel={t(SEARCH_CONSENT_COPY.title)}
          />
          <View style={styles.actions}>
            <TouchableOpacity style={styles.button} onPress={onClose} accessibilityRole="button" testID="search-consent-cancel">
              <Text style={styles.buttonText}>{t(SEARCH_CONSENT_COPY.cancel)}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primary} onPress={search} accessibilityRole="button" testID="search-consent-go">
              <Text style={styles.primaryText}>{t(SEARCH_CONSENT_COPY.engine[engine])}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    sheet: { backgroundColor: c.bgCard, borderRadius: 16, padding: 18, gap: 10 },
    title: { color: c.textPrimary, fontSize: 17, fontWeight: '800' },
    body: { color: c.textSecondary, fontSize: 13, lineHeight: 19 },
    input: {
      minHeight: 88,
      maxHeight: 160,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bgPrimary,
      color: c.textPrimary,
      fontSize: 15,
      padding: 12,
      textAlignVertical: 'top',
    },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
    button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.textPrimary, fontSize: 14, fontWeight: '700' },
    primary: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: c.onAccent, fontSize: 14, fontWeight: '800' },
  });
