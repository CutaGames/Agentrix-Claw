/**
 * BusySpinner — ActivityIndicator that a screen reader calls 「正在处理」 on iOS when the interface is Chinese
 * (services/a11yReadout.ts, polish-m2). Inside a button without its own label, iOS builds the button's name from it,
 * so the button no longer reads UIKit's English 「In progress」. Android and English are unchanged.
 */
import React from 'react';
import { ActivityIndicator, Platform, type ActivityIndicatorProps } from 'react-native';
import { useI18n } from '../../stores/i18nStore';
import { spinnerA11y } from '../../services/a11yReadout';

export function BusySpinner(props: ActivityIndicatorProps) {
  const { language } = useI18n();
  return <ActivityIndicator {...spinnerA11y(language === 'zh', Platform.OS)} {...props} />;
}

export default BusySpinner;
