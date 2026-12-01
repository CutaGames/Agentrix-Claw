/**
 * C-23 M-4 / b14 ②: a guest saw the hold-to-talk mic on 需要你, 分身 and 我的 (n09–n12) but not on 伙伴 (n08). On 我的 it
 * covered the arrow of 「设置与隐私」, and holding it asked for the microphone to send words to an Agent the guest does
 * not have. A guest now gets no mic on any tab; a signed-in account keeps it everywhere but 伙伴, as before.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '../../..', rel), 'utf8').replace(/\r\n/g, '\n');
const nav = read('src/navigation/four-zone/FourZoneTabNavigator.tsx');
const auth = read('src/stores/authStore.ts');

describe('no mic for a guest', () => {
  it('shows the mic only for a signed-in account, and still not on 伙伴', () => {
    expect(nav).toContain('const signedIn = useAuthStore((state) => state.isAuthenticated);');
    expect(nav).toContain("{GLOBAL_PTT_ENABLED && signedIn && activeTab !== 'Companion' ? <GlobalPushToTalk ");
    expect(nav.match(/<GlobalPushToTalk /g)).toHaveLength(1);
  });

  it('a guest session is not signed in', () => {
    expect(auth).toContain('set({ token, isGuest: true, isAuthenticated: false });');
  });
});
