const fs = require('fs');
const path = require('path');
const { createRunOncePlugin, withDangerousMod } = require('@expo/config-plugins');

// Two Podfile fixes that a local iOS build needs on Xcode 26.4 and newer (tested on 27.2). `expo prebuild` writes
// ios/Podfile fresh, so they go in through a plugin, the same way withLlamaRN adds its C++20 block.
//
//  1. Pod deployment targets. Xcode 27 refuses any target below iOS 15, and a few pods (SDWebImage, ReachabilitySwift,
//     RNSVG, AsyncStorage, RevenueCat and their resource bundles) still say 9.0 to 13.4. Raise them to the app's 16.0
//     (expo-build-properties ios.deploymentTarget in app.json).
//  2. fmt consteval. With ios.buildReactNativeFromSource the vendored fmt 11.0.2 is compiled by Apple clang, which since
//     Xcode 26.4 rejects its consteval format strings (facebook/react-native#55601, expo/expo#44229). Turn consteval off
//     in the vendored header so format strings are checked at run time. Nothing happens when fmt is not in Pods (the
//     prebuilt React Native path) or the header already says 0.
//
// An older Xcode is not hurt by either block: pods already at 16.0 or above are left alone, and the fmt edit only moves
// a format string check from compile time to run time. The marker keeps a second prebuild from adding the block twice.
const MARKER = 'AGENTRIX_IOS_POD_FIXES';

const POD_FIXES_BLOCK = `
    # ${MARKER} (plugins/withIosPodBuildFixes.js): Podfile fixes for Xcode 26.4 and newer.
    installer.pods_project.targets.each do |agentrix_target|
      agentrix_target.build_configurations.each do |agentrix_config|
        if agentrix_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 16.0
          agentrix_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
        end
      end
    end
    agentrix_fmt_base = File.join(installer.sandbox.root.to_s, 'fmt', 'include', 'fmt', 'base.h')
    if File.exist?(agentrix_fmt_base)
      agentrix_fmt_src = File.read(agentrix_fmt_base)
      if agentrix_fmt_src.include?('#  define FMT_USE_CONSTEVAL 1')
        File.chmod(0644, agentrix_fmt_base)
        File.write(agentrix_fmt_base, agentrix_fmt_src.gsub('#  define FMT_USE_CONSTEVAL 1', '#  define FMT_USE_CONSTEVAL 0'))
      end
    end`;

/**
 * Returns the Podfile text with the fix block added at the end of its `post_install` block, or the same text when the
 * block is already there or the Podfile has no `post_install do |installer|` to put it in.
 */
function addPodfileFixes(contents) {
  if (contents.includes(MARKER)) {
    return contents;
  }
  const postInstallIndex = contents.indexOf('post_install do |installer|');
  if (postInstallIndex === -1) {
    return contents;
  }
  const endIndex = contents.indexOf('\n  end', postInstallIndex);
  if (endIndex === -1) {
    return contents;
  }
  return contents.slice(0, endIndex) + POD_FIXES_BLOCK + contents.slice(endIndex);
}

const withIosPodBuildFixes = (config) =>
  withDangerousMod(config, [
    'ios',
    async (dangerousConfig) => {
      const podfilePath = path.join(dangerousConfig.modRequest.projectRoot, 'ios', 'Podfile');
      if (!fs.existsSync(podfilePath)) {
        return dangerousConfig;
      }
      const contents = fs.readFileSync(podfilePath, 'utf8');
      const updated = addPodfileFixes(contents);
      if (updated !== contents) {
        fs.writeFileSync(podfilePath, updated);
      }
      return dangerousConfig;
    },
  ]);

module.exports = createRunOncePlugin(withIosPodBuildFixes, 'agentrix-ios-pod-build-fixes', '1.0.0');
module.exports.addPodfileFixes = addPodfileFixes;
module.exports.POD_FIXES_BLOCK = POD_FIXES_BLOCK;
module.exports.MARKER = MARKER;
