/**
 * UIScene life cycle config plugin (C-80 #4 (1), D-110).
 *
 * The iOS 27 SDK will not launch an app without the UIScene life cycle, and Expo SDK 54 does not write it. `ios/` is made
 * by `expo prebuild`, so the Info.plist manifest and the SceneDelegate come in through plugins/withIosUIScene.js. These
 * tests run the plugin's two edits on the Info.plist and the AppDelegate.swift text that SDK 54's template writes, and
 * pin what comes out: the manifest keys, the scene delegate wiring (window made in AppDelegate, attached to the scene,
 * URLs and user activities handed back) and that a second prebuild adds nothing.
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const expo = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const plugin = require(path.join(ROOT, 'plugins', 'withIosUIScene.js'));
const { addSceneManifest, addSceneDelegate, SCENE_MANIFEST, SCENE_DELEGATE_SWIFT, MARKER } = plugin as {
  addSceneManifest: (infoPlist: Record<string, unknown>) => Record<string, unknown>;
  addSceneDelegate: (contents: string) => string;
  SCENE_MANIFEST: Record<string, unknown>;
  SCENE_DELEGATE_SWIFT: string;
  MARKER: string;
};

// AppDelegate.swift as `expo prebuild` writes it for SDK 54 (expo/template.tgz, ios/HelloWorld/AppDelegate.swift),
// shortened to the parts the plugin relies on.
const APP_DELEGATE = [
  'import Expo',
  'import React',
  'import ReactAppDependencyProvider',
  '',
  '@UIApplicationMain',
  'public class AppDelegate: ExpoAppDelegate {',
  '  var window: UIWindow?',
  '',
  '  public override func application(',
  '    _ application: UIApplication,',
  '    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil',
  '  ) -> Bool {',
  '#if os(iOS) || os(tvOS)',
  '    window = UIWindow(frame: UIScreen.main.bounds)',
  '    factory.startReactNative(withModuleName: "main", in: window, launchOptions: launchOptions)',
  '#endif',
  '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)',
  '  }',
  '}',
  '',
  'class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {',
  '}',
  '',
].join('\n');

const INFO_PLIST = {
  CFBundleDisplayName: 'Agentrix',
  UIRequiresFullScreen: false,
  UIStatusBarStyle: 'UIStatusBarStyleDefault',
};

describe('withIosUIScene: Info.plist', () => {
  it('is listed in app.json, and the plugin file is there', () => {
    expect(expo.plugins).toContain('./plugins/withIosUIScene');
    expect(fs.existsSync(path.join(ROOT, 'plugins', 'withIosUIScene.js'))).toBe(true);
  });

  it('adds a single-scene manifest whose window scene delegate is SceneDelegate in the app module', () => {
    const plist = addSceneManifest(INFO_PLIST);
    expect(plist.UIApplicationSceneManifest).toEqual({
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    });
    expect(plist.UIApplicationSceneManifest).toBe(SCENE_MANIFEST);
  });

  it('keeps every other key as it was', () => {
    const { UIApplicationSceneManifest, ...rest } = addSceneManifest(INFO_PLIST);
    expect(UIApplicationSceneManifest).toBeDefined();
    expect(rest).toEqual(INFO_PLIST);
  });

  it('leaves a manifest that is already there alone', () => {
    const own = { UIApplicationSceneManifest: { UIApplicationSupportsMultipleScenes: true } };
    expect(addSceneManifest(own)).toBe(own);
  });
});

describe('withIosUIScene: AppDelegate.swift', () => {
  it('only adds: taking the SceneDelegate block out gives the file it started from', () => {
    const fixed = addSceneDelegate(APP_DELEGATE);
    expect(fixed).toContain(SCENE_DELEGATE_SWIFT);
    expect(fixed.replace(SCENE_DELEGATE_SWIFT, '')).toBe(APP_DELEGATE.replace(/\s*$/, '\n'));
    expect(fixed.startsWith(APP_DELEGATE.replace(/\s*$/, '\n'))).toBe(true);
  });

  it('keeps making the window in didFinishLaunching, where expo-dev-launcher looks for it', () => {
    const fixed = addSceneDelegate(APP_DELEGATE);
    expect(fixed.indexOf('window = UIWindow(frame: UIScreen.main.bounds)')).toBeLessThan(fixed.indexOf('class SceneDelegate'));
    // the scene delegate does not start React Native a second time
    expect(SCENE_DELEGATE_SWIFT).not.toContain('startReactNative');
  });

  it('attaches the AppDelegate window to the connecting window scene, then makes it key and visible', () => {
    const swift = SCENE_DELEGATE_SWIFT;
    expect(swift).toContain('class SceneDelegate: UIResponder, UIWindowSceneDelegate');
    expect(swift).toContain('let window = appDelegate.window ?? UIWindow(windowScene: windowScene)');
    expect(swift).toContain('window.windowScene = windowScene');
    expect(swift).toContain('appDelegate.window = window');
    expect(swift.indexOf('window.windowScene = windowScene')).toBeLessThan(swift.indexOf('window.makeKeyAndVisible()'));
  });

  it('hands URLs and user activities to the AppDelegate, at launch and while running', () => {
    const swift = SCENE_DELEGATE_SWIFT;
    expect(swift).toContain('for context in connectionOptions.urlContexts');
    expect(swift).toContain('for activity in connectionOptions.userActivities');
    expect(swift).toContain('func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>)');
    expect(swift).toContain('func scene(_ scene: UIScene, continue userActivity: NSUserActivity)');
    expect(swift.match(/appDelegate\.application\(UIApplication\.shared, open: context\.url, options: \[:\]\)/g)).toHaveLength(2);
    expect(swift.match(/appDelegate\.application\(UIApplication\.shared, continue: activity, restorationHandler: \{ _ in \}\)/g)).toHaveLength(1);
    expect(swift).toContain('appDelegate.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })');
  });

  it('adds nothing the second time', () => {
    const once = addSceneDelegate(APP_DELEGATE);
    expect(addSceneDelegate(once)).toBe(once);
    expect(once.split(MARKER).length - 1).toBe(1);
    expect(once.match(/class SceneDelegate/g)).toHaveLength(1);
  });

  it('does not add a second SceneDelegate to a file that already has one', () => {
    const own = `${APP_DELEGATE}\nclass SceneDelegate: UIResponder, UIWindowSceneDelegate {}\n`;
    expect(addSceneDelegate(own)).toBe(own);
  });
});
