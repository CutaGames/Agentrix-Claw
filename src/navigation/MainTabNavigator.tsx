/**
 * MainTabNavigator — the `Main` route of the root stack.
 *
 * O-27 (1.5.4): the four-zone IA (伙伴 / 事项 / 分身 / 我的, FourZoneTabNavigator) is the only navigator. The old
 * 世界 / 召唤 / 集市 / 我 tabs and the agent-first tabs are gone, and no build switch picks a navigator any more. Old
 * deep links are mapped by four-zone/fourZoneLegacyLinks.ts (a four-zone page, a hidden legacy route, or the
 * "link no longer works" notice).
 */
import React from 'react';
import { FourZoneTabNavigator } from './four-zone/FourZoneTabNavigator';
import { configureMobileV6FeatureFlagsFromEnvironment } from '../services/mobileV6FeatureFlags';

configureMobileV6FeatureFlagsFromEnvironment();

export function MainTabNavigator() {
  return <FourZoneTabNavigator />;
}
