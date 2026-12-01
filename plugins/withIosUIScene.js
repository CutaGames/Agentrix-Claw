const { createRunOncePlugin, withAppDelegate, withInfoPlist } = require('@expo/config-plugins');

// UIScene life cycle for the iOS app (C-80 #4 (1), D-110). The iOS 27 SDK (Xcode 27) refuses to launch an app that has no
// scene support: "UIScene life cycle is required for apps built with this SDK". Expo SDK 54 does not write it (Expo adds
// it in SDK 58; see expo/fyi ios-scene-lifecycle.md and expo/expo#50179), so `expo prebuild --clean` has to get it from
// this plugin. Two edits:
//
//  1. Info.plist gets UIApplicationSceneManifest, with one window scene configuration whose delegate is SceneDelegate.
//  2. AppDelegate.swift gets a SceneDelegate class at the end. The window is still made in AppDelegate's
//     didFinishLaunching, because expo-dev-launcher (SDK 54) looks for a window there and crashes without one. The
//     SceneDelegate attaches that window to the connecting UIWindowScene and makes it key and visible. UIKit no longer
//     calls application(_:open:options:) and application(_:continue:restorationHandler:) under the scene life cycle, so
//     the SceneDelegate hands URLs and user activities to the AppDelegate methods (ExpoAppDelegate subscribers such as
//     expo-dev-client, then RCTLinkingManager).
//
// The markers keep a second prebuild from adding anything twice. An existing UIApplicationSceneManifest is left alone.
const MARKER = 'AGENTRIX_UISCENE';

const SCENE_MANIFEST = {
  UIApplicationSupportsMultipleScenes: false,
  UISceneConfigurations: {
    UIWindowSceneSessionRoleApplication: [
      {
        UISceneConfigurationName: 'Default Configuration',
        UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
      },
    ],
  },
};

const SCENE_DELEGATE_SWIFT = `
// ${MARKER} (plugins/withIosUIScene.js): the iOS 27 SDK refuses to launch an app without the UIScene life cycle
// ("UIScene life cycle is required for apps built with this SDK"). Like the workaround in expo/expo#50179, but because
// expo-dev-launcher (SDK 54) needs the window during didFinishLaunching, the window that AppDelegate made is attached to
// the connecting UIWindowScene here instead of making a new one. URLs and user activities are forwarded to the
// AppDelegate methods (ExpoAppDelegate subscribers such as expo-dev-client, then RCTLinkingManager), since UIKit no
// longer calls application(_:open:options:) under the scene life cycle.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate else {
      return
    }
    let window = appDelegate.window ?? UIWindow(windowScene: windowScene)
    window.windowScene = windowScene
    self.window = window
    appDelegate.window = window
    window.makeKeyAndVisible()

    for context in connectionOptions.urlContexts {
      _ = appDelegate.application(UIApplication.shared, open: context.url, options: [:])
    }
    for activity in connectionOptions.userActivities {
      _ = appDelegate.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    for context in URLContexts {
      _ = appDelegate.application(UIApplication.shared, open: context.url, options: [:])
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = appDelegate.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

/** Returns the Info.plist object with UIApplicationSceneManifest added, unless it already has one. */
function addSceneManifest(infoPlist) {
  if (infoPlist.UIApplicationSceneManifest) {
    return infoPlist;
  }
  return { ...infoPlist, UIApplicationSceneManifest: SCENE_MANIFEST };
}

/** Returns the AppDelegate.swift text with the SceneDelegate class added at the end, or the same text when it is there. */
function addSceneDelegate(contents) {
  if (contents.includes(MARKER) || /class\s+SceneDelegate\b/.test(contents)) {
    return contents;
  }
  return contents.replace(/\s*$/, '\n') + SCENE_DELEGATE_SWIFT;
}

const withIosUIScene = (config) => {
  config = withInfoPlist(config, (plistConfig) => {
    plistConfig.modResults = addSceneManifest(plistConfig.modResults);
    return plistConfig;
  });
  return withAppDelegate(config, (delegateConfig) => {
    if (delegateConfig.modResults.language !== 'swift') {
      throw new Error('withIosUIScene: AppDelegate is not Swift, so the SceneDelegate cannot be added.');
    }
    delegateConfig.modResults.contents = addSceneDelegate(delegateConfig.modResults.contents);
    return delegateConfig;
  });
};

module.exports = createRunOncePlugin(withIosUIScene, 'agentrix-ios-uiscene', '1.0.0');
module.exports.addSceneManifest = addSceneManifest;
module.exports.addSceneDelegate = addSceneDelegate;
module.exports.SCENE_MANIFEST = SCENE_MANIFEST;
module.exports.SCENE_DELEGATE_SWIFT = SCENE_DELEGATE_SWIFT;
module.exports.MARKER = MARKER;
