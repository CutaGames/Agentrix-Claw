import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the connect-your-computer card guides the sign-in the desktop app really offers', () => {
  const banner = stripComments(read('src/components/desktop/DesktopBanner.tsx'));

  it('no longer asks for a bind session nothing confirms, and shows no QR of its own', () => {
    expect(banner).not.toMatch(/createBindSession|pollBindSession|QrCode|setInterval/);
    expect(banner).not.toContain('连接手机 / 扫码登录');
    expect(banner).not.toContain('用桌面端扫描');
  });

  it('the steps are: install the desktop app, then sign in there with this account', () => {
    expect(banner).toContain("zh: '打开桌面端，用这个账号登录：在浏览器里登录、用邮箱验证码都行'");
    expect(banner).toContain("en: 'Open the desktop app and sign in with this account, in your browser or with an email code'");
  });

  it('the desktop sign-in page still offers what the steps name', () => {
    const login = read('desktop/src/components/LoginPanel.tsx');
    expect(login).toContain('p("打开 Agentrix App → 扫一扫 → 确认登录"');
    expect(login).toContain('p("在浏览器里登录"');
    expect(login).toContain('p("用邮箱验证码登录"');
  });

  it('「扫一扫」 shows only where the host page can open the scan page', () => {
    expect(banner).toContain('const steps = onScan ? [...PAIRING_STEPS, SCAN_STEP] : PAIRING_STEPS;');
    expect(banner).toMatch(/\{onScan \? \(\s*<Pressable[\s\S]{0,120}onPress=\{onScan\}/);
    expect(read('src/screens/me/ProfileScreen.tsx')).toContain('<DesktopBanner variant="persistent" onScan={openScan} />');
    expect(read('src/components/onboarding/steps/ConnectDesktopStep.tsx')).toContain(
      '<DesktopBanner variant="embedded" onLater={handleLater} />',
    );
  });

  it('the first run keeps 「稍后连接」, which the first-run UI flow taps', () => {
    expect(banner).toContain("const CONNECT_LATER = { zh: '稍后连接', en: 'Connect later' };");
    expect(read('.maestro/61-soul-birth-happy-path.yaml')).toContain('text: "稍后连接.*"');
  });

  it('the Chinese texts use Chinese punctuation between Chinese words', () => {
    const texts = banner.match(/zh: '[^']*'/g) ?? [];
    expect(texts.length).toBeGreaterThan(15);
    expect(texts.filter((text) => /[\u4e00-\u9fff」][,:;!?]|[,:;!?][\u4e00-\u9fff「]/.test(text))).toEqual([]);
  });

  it('the first run gives the card the full width, not the width of its widest line', () => {
    const step = read('src/components/onboarding/steps/ConnectDesktopStep.tsx');
    expect(step).toMatch(
      /<View style=\{styles\.card\}>\s*<DesktopBanner variant="embedded" onLater=\{handleLater\} \/>\s*<\/View>/,
    );
    expect(step).toContain("card: { alignSelf: 'stretch' }");
  });

  it('the list of steps is as tall as what it holds, so the card ends under its last button', () => {
    expect(banner).toContain('connectScroll: { maxHeight: 520, flexGrow: 0 }');
  });

  it('on a phone it offers to send the download page to the computer, not installers a phone cannot run', () => {
    expect(banner).not.toMatch(/Agentrix-Claw-Setup\.exe|agentrix-claw-mac|Download for (Windows|macOS)/);
    expect(banner).toContain("const SEND_TO_COMPUTER = { zh: '把下载地址发到电脑', en: 'Send link to computer' };");
    expect(banner).toContain('void Share.share({ message })');
    expect(banner).toMatch(/onPress=\{\(\) => shareToComputer\(t\(SEND_TO_COMPUTER_MESSAGE\)\)\}/);
    expect(banner).toMatch(/onPress=\{\(\) => openUrl\(DOWNLOAD_PAGE_URL\)\}/);
    expect(banner).toMatch(/zh: `[^`]*\$\{DOWNLOAD_PAGE_URL\}`/);
  });
});

describe('four-zone builds reach the scan page from 我的 → 设备', () => {
  it('a 扫一扫 row under the computers opens the scan page the My stack registers', () => {
    const devices = read('src/screens/four-zone/MyDevicesScreen.tsx');
    const computers = devices.indexOf('testID="my-devices-computers"');
    const scanRow = devices.indexOf('testID="my-devices-scan-desktop"');
    expect(computers).toBeGreaterThan(-1);
    expect(scanRow).toBeGreaterThan(computers);
    expect(scanRow).toBeLessThan(devices.indexOf('testID="my-devices-hardware"'));
    expect(devices).toMatch(/onPress=\{\(\) => navigation\.navigate\('Scan'\)\}[\s\S]{0,160}testID="my-devices-scan-desktop"/);
    expect(read('src/navigation/MeStackNavigator.tsx')).toContain('<Stack.Screen name="Scan" component={ScanScreen}');
  });

  it('the scan page signs the desktop in from the code its sign-in page shows', () => {
    expect(read('desktop/src/services/desktopLogin.ts')).toContain(
      '/pair?session=${encodeURIComponent(input.sessionId)}&platform=desktop',
    );
    // M-48 (3f9d4b591) moved reading the code into services/desktopPairSignIn.ts and asks before signing in
    // (desktopPairSignIn.test.ts covers that); the scan page still hands it the same confirmation call.
    const scan = read('src/screens/me/ScanScreen.tsx');
    expect(scan).toMatch(/if \(looksLikeDesktopPairCode\(scanText\)\) \{\s*const code = readDesktopPairCode\(scanText\);/);
    expect(scan).toContain('await signInComputerFromCode(code, t, { confirm: confirmDesktopPairWithApiBase })');
    expect(read('src/services/desktopPairSignIn.ts')).toContain("text.includes('platform=desktop')");
  });
});
