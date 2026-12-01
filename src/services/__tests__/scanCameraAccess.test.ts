/**
 * C-23 M-2 (n30–n32): on 扫描与生成, "Don't allow" brought the camera dialog straight back, and after the second one the
 * page showed only 「需要相机权限」 and a 「授予权限」 button that did nothing, because Android shows no dialog any more.
 * The page now asks on its own only the first time, sends the button to system settings once the dialog is gone, reads
 * the permission again on return, and keeps the two mode tabs above the notice.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { askCameraOnOpen, cameraAccess } from '../../utils/cameraAccess';

const scan = fs.readFileSync(path.join(__dirname, '../../..', 'src/screens/me/ScanScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
const never = { granted: false, canAskAgain: true, status: 'undetermined' };
const deniedOnce = { granted: false, canAskAgain: true, status: 'denied' };
const deniedForGood = { granted: false, canAskAgain: false, status: 'denied' };
const granted = { granted: true, canAskAgain: true, status: 'granted' };

describe('camera access on 扫描与生成', () => {
  it('tells checking, camera, ask and settings apart', () => {
    expect(cameraAccess(null)).toBe('checking');
    expect(cameraAccess(undefined)).toBe('checking');
    expect(cameraAccess(granted)).toBe('granted');
    expect(cameraAccess(never)).toBe('ask');
    expect(cameraAccess(deniedOnce)).toBe('ask');
    expect(cameraAccess(deniedForGood)).toBe('settings');
  });

  it('asks on its own only when the camera was never asked for', () => {
    expect(askCameraOnOpen(never)).toBe(true);
    expect(askCameraOnOpen(deniedOnce)).toBe(false);
    expect(askCameraOnOpen(deniedForGood)).toBe(false);
    expect(askCameraOnOpen(granted)).toBe(false);
    expect(askCameraOnOpen(null)).toBe(false);
  });

  it('asks once per visit, never again from the effect after an answer', () => {
    expect(scan).not.toContain('if (!permission?.granted) {\n      requestPermission();');
    const effect = scan.slice(scan.indexOf('const askedOnOpen = React.useRef(false);'), scan.indexOf('}, [permission, requestPermission]);'));
    expect(effect).toContain('if (askedOnOpen.current || !permission) return;');
    expect(effect).toContain('askedOnOpen.current = true;');
    expect(effect).toContain('if (askCameraOnOpen(permission)) void requestPermission();');
  });

  it('reads the permission again when the app comes back from settings', () => {
    expect(scan).toContain('const [permission, requestPermission, getPermission] = useCameraPermissions();');
    expect(scan).toContain("if (next === 'active') void getPermission();");
    expect(scan).toContain('return () => subscription.remove();');
  });

  it('sends the button to system settings once the dialog no longer shows', () => {
    const notice = scan.slice(scan.indexOf(") : access !== 'granted' ? ("), scan.indexOf('<CameraView'));
    expect(notice).toContain("{access === 'settings' ? (");
    expect(notice).toContain("zh: '在系统设置里打开相机权限'");
    expect(notice).toContain('onPress={() => void Linking.openSettings()}');
    expect(notice).toContain("zh: '去系统设置'");
    expect(notice).toContain('testID="scan-camera-grant" style={styles.permBtn} onPress={() => void requestPermission()}');
    expect(notice.indexOf('Linking.openSettings')).toBeLessThan(notice.indexOf('requestPermission'));
  });

  it('keeps the mode tabs above the notice so 六视角生成 stays reachable', () => {
    const body = scan.slice(scan.indexOf('const access = cameraAccess(permission);'));
    expect(body.indexOf('style={styles.modeSwitch}')).toBeGreaterThan(0);
    expect(body.indexOf('style={styles.modeSwitch}')).toBeLessThan(body.indexOf("zh: '需要相机权限'"));
    expect(scan.match(/zh: '需要相机权限' \}\)\}<\/Text>/g)).toHaveLength(1);
  });
});
