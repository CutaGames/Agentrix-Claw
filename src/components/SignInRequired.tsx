/**
 * What a guest (「先逛逛」) sees where a page or a block needs the person's account (mobile audit Q-6, Q-10, D-6).
 * Guests used to get the page itself: its requests failed and the raw reasons were shown (「agent_account_required」,
 * 「No pet agent account found.」), and the guest token made several account endpoints answer 500.
 */
import React, { useCallback } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useI18n } from '../stores/i18nStore';
import { useThemedStyles, type Palette } from '../theme/useTheme';

const SIGN_IN = { en: 'Sign in', zh: '登录' };

/** Opens the sign-in sheet; once the guest signs in, the sheet closes and the page behind it shows (RootNavigator). */
export function useOpenSignIn() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return useCallback(() => navigation.navigate('Auth', { screen: 'Login' }), [navigation]);
}

/** In place of a whole page. */
export function SignInRequired({ testID = 'sign-in-required' }: { testID?: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const openSignIn = useOpenSignIn();
  return (
    <View style={styles.page} testID={testID}>
      <Text style={styles.title} accessibilityRole="header">
        {t({ en: 'Sign in to use this', zh: '登录后可用' })}
      </Text>
      <Text style={styles.body}>
        {t({
          en: 'This page works with your account. You are looking around without signing in.',
          zh: '这一页要用到你的账号。你现在是先逛逛，还没登录。',
        })}
      </Text>
      <TouchableOpacity style={styles.button} onPress={openSignIn} accessibilityRole="button" testID={`${testID}-sign-in`}>
        <Text style={styles.buttonText}>{t(SIGN_IN)}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** In place of a block on a page a guest can open (需要你, 我的). */
export function SignInCard({ text, testID }: { text: { en: string; zh: string }; testID: string }) {
  const { t } = useI18n();
  const styles = useThemedStyles(makeStyles);
  const openSignIn = useOpenSignIn();
  return (
    <View style={styles.card} testID={testID}>
      <Text style={styles.cardText}>{t(text)}</Text>
      <TouchableOpacity style={styles.cardButton} onPress={openSignIn} accessibilityRole="button" testID={`${testID}-sign-in`}>
        <Text style={styles.buttonText}>{t(SIGN_IN)}</Text>
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: c.bgPrimary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 12 },
    title: { color: c.textPrimary, fontSize: 18, fontWeight: '700', textAlign: 'center' },
    body: { color: c.textSecondary, fontSize: 14, lineHeight: 20, textAlign: 'center' },
    button: { marginTop: 8, minHeight: 44, paddingHorizontal: 28, borderRadius: 22, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: c.onAccent, fontSize: 15, fontWeight: '700' },
    card: { backgroundColor: c.bgCard, borderColor: c.border, borderWidth: 1, borderRadius: 14, padding: 16, gap: 12 },
    cardText: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    cardButton: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
  });
