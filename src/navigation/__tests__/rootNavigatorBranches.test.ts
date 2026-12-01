/**
 * Q-1 (11-21, build 557 on the emulator): after 「先逛逛」 the screen stayed on the sign-in page although React had
 * switched to the main branch. The root navigator was remounted through a changing `key`, and the native layer kept
 * the old screens. The branches now switch through `navigationKey` on a `Root.Group`, which only removes routes.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const root = fs.readFileSync(path.resolve(__dirname, '..', 'RootNavigator.tsx'), 'utf8').replace(/\r\n/g, '\n');
const signedOut = root.slice(root.indexOf('{!isAuthenticated && !isGuest ? ('), root.indexOf(') : ('));
const signedIn = root.slice(root.indexOf(') : ('), root.indexOf('</Root.Navigator>'));

describe('the root navigator switches branches without remounting (Q-1)', () => {
  it('the navigator itself carries no changing key', () => {
    expect(root).toMatch(/<Root\.Navigator id=\{undefined\} screenOptions=/);
    expect(root).not.toMatch(/<Root\.Navigator[^>]*\bkey=/);
  });

  it('each branch is a group keyed by the sign-in boundary', () => {
    expect(root).toMatch(/const rootBranchKey = isAuthenticated \|\| isGuest \? 'app-main' : 'app-auth';/);
    expect(root.match(/<Root\.Group navigationKey=\{rootBranchKey\}>/g) ?? []).toHaveLength(2);
    expect(signedOut).toMatch(/<Root\.Group navigationKey=\{rootBranchKey\}>\n\s+<Root\.Screen name="Auth" component=\{AuthNavigator\} \/>/);
    expect(signedIn).toMatch(/<Root\.Group navigationKey=\{rootBranchKey\}>\n\s+<Root\.Screen name="Main" component=\{MainTabNavigator\} \/>/);
    expect(signedOut).not.toMatch(/<>|<\/>/);
    expect(signedIn).not.toMatch(/<>|<\/>/);
  });

  it('M-50: the scan page opened by agentrix://scan has a title bar, a way back (or 关闭 when nothing is under it)', () => {
    const scan = signedIn.slice(signedIn.indexOf('name="Scan"'), signedIn.indexOf('name="ZoneUnavailable"'));
    expect(scan).toMatch(/component=\{GlobalScanScreen\}/);
    expect(scan).toMatch(/headerShown: true/);
    expect(scan).toMatch(/title: t\(\{ en: 'Scan & Create', zh: '扫描与生成' \}\)/);
    // The default back button when there is a page under it; otherwise a 关闭 button that goes to the home tabs.
    expect(scan).toMatch(/headerLeft: navigation\.canGoBack\(\)\s+\? undefined/);
    expect(scan).toMatch(/navigation\.reset\(\{ index: 0, routes: \[\{ name: 'Main' \}\] \}\)/);
    // The other sheets keep what they had: Inbox still has no header of its own.
    expect(signedIn.slice(signedIn.indexOf('name="Inbox"'), signedIn.indexOf('name="Scan"'))).not.toMatch(/headerShown: true/);
  });

  it("keeps Auth registered for guests, so navigate('Auth') still opens sign-in from inside the app", () => {
    expect(signedIn).toMatch(/name="Auth"\n\s+component=\{AuthNavigator\}\n\s+options=\{\{ presentation: 'modal'/);
  });
});
