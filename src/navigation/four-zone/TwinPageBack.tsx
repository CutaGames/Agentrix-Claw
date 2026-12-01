/**
 * Every page of the 分身 stack sits in this (FourZoneTabNavigator's screenLayout). A page opened from 需要你 or 通知
 * carries `back` (twinBackTo.ts): back on it goes there and takes the page off the 分身 stack. Other pages are left alone.
 *
 * usePreventRemove, not a bare `beforeRemove` listener: only the hook makes native-stack hold the header arrow and the
 * iOS swipe for JS. Dispatching the action it hands over again lets that action through.
 */
import type React from 'react';
import { useNavigation, usePreventRemove, useRoute } from '@react-navigation/native';
import { isBackAction, twinBackRoutes, twinBackTo } from './twinBackTo';

export function TwinPageBack({ children }: { children: React.ReactElement }) {
  const navigation = useNavigation<any>();
  const back = twinBackTo(useRoute().params);
  usePreventRemove(back !== null, ({ data }) => {
    if (back && isBackAction(data.action)) {
      for (const name of twinBackRoutes(back)) navigation.navigate(name);
    }
    navigation.dispatch(data.action);
  });
  return children;
}
