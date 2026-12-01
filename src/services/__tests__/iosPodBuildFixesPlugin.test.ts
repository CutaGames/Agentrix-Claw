/**
 * iOS pod build fixes for Xcode 26.4 and newer (C-77 #4, C-78 #3, D-110).
 *
 * `ios/` is made by `expo prebuild`, so what a local iOS build needs from the Podfile has to come in through
 * app.json and a config plugin, not through hand edits in one worktree: the pods' deployment floor (Xcode 27 refuses
 * pod targets below iOS 15), the app's own 16.0 (porcupine-react-native needs it) and building React Native from source
 * (react-native-voice-processor needs RCT-Folly). These tests read app.json and run the plugin's Podfile edit on the
 * Podfile text that Expo SDK 54's template writes, plus the two blocks other plugins add.
 */
import { describe, it, expect } from '@jest/globals';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const expo = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const plugin = require(path.join(ROOT, 'plugins', 'withIosPodBuildFixes.js'));
const { addPodfileFixes, POD_FIXES_BLOCK, MARKER } = plugin as {
  addPodfileFixes: (contents: string) => string;
  POD_FIXES_BLOCK: string;
  MARKER: string;
};

// The tail of the Podfile that `expo prebuild` writes for SDK 54 (expo/template.tgz), with the block the MapLibre plugin
// adds and the C++20 block that plugins/withLlamaRN.js adds, which is what a real prebuild has when this plugin runs.
const PODFILE = [
  "platform :ios, podfile_properties['ios.deploymentTarget'] || '15.1'",
  '',
  "target 'Agentrix' do",
  '  use_expo_modules!',
  '  config = use_native_modules!(config_command)',
  '',
  '  post_install do |installer|',
  '# @generated begin @maplibre/maplibre-react-native:post-install - expo prebuild (DO NOT MODIFY) sync-abc',
  '    $MLRN.post_install(installer)',
  '# @generated end @maplibre/maplibre-react-native:post-install',
  '    react_native_post_install(',
  '      installer,',
  '      config[:reactNativePath],',
  '      :mac_catalyst_enabled => false,',
  '      :ccache_enabled => ccache_enabled?(podfile_properties),',
  '    )',
  '',
  '\t\t# LLAMA_RN_CXX20: Force C++20 on all Pods',
  '\t\tinstaller.pods_project.targets.each do |target|',
  '\t\t\ttarget.build_configurations.each do |config|',
  "\t\t\t\tconfig.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'gnu++20'",
  '\t\t\tend',
  '\t\tend',
  '  end',
  'end',
  '',
].join('\n');

describe('app.json iOS build properties', () => {
  const buildProperties = (expo.plugins as unknown[]).find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-build-properties',
  ) as [string, { android: Record<string, unknown>; ios: { deploymentTarget: string; buildReactNativeFromSource: boolean } }];

  it('asks for iOS 16.0 and for React Native built from source, next to the Android settings', () => {
    expect(buildProperties).toBeDefined();
    expect(buildProperties[1].ios.deploymentTarget).toBe('16.0');
    expect(buildProperties[1].ios.buildReactNativeFromSource).toBe(true);
    expect(buildProperties[1].android.newArchEnabled).toBe(true);
  });

  it('lists the pod fixes plugin, and the plugin file is there', () => {
    expect(expo.plugins).toContain('./plugins/withIosPodBuildFixes');
    expect(fs.existsSync(path.join(ROOT, 'plugins', 'withIosPodBuildFixes.js'))).toBe(true);
  });

  it('raises pods to the same floor the app asks for', () => {
    const floor = buildProperties[1].ios.deploymentTarget;
    const fixed = addPodfileFixes(PODFILE);
    expect(fixed).toContain(`.to_f < ${floor}`);
    expect(fixed).toContain(`['IPHONEOS_DEPLOYMENT_TARGET'] = '${floor}'`);
  });
});

describe('withIosPodBuildFixes: the Podfile edit', () => {
  it('puts the block at the end of post_install, after the React Native post install and the other plugins', () => {
    const fixed = addPodfileFixes(PODFILE);
    const markerAt = fixed.indexOf(MARKER);
    expect(markerAt).toBeGreaterThan(fixed.indexOf('react_native_post_install('));
    expect(markerAt).toBeGreaterThan(fixed.indexOf('LLAMA_RN_CXX20'));
    // still inside post_install: the closing `  end` of the block and of the target come after it, in that order
    expect(fixed.indexOf('\n  end\nend', markerAt)).toBeGreaterThan(markerAt);
    expect(fixed.endsWith('\n  end\nend\n')).toBe(true);
  });

  it('only adds: taking the block out gives the Podfile it started from', () => {
    const fixed = addPodfileFixes(PODFILE);
    expect(fixed).toContain(POD_FIXES_BLOCK);
    expect(fixed.replace(POD_FIXES_BLOCK, '')).toBe(PODFILE);
  });

  it('raises every pod target below the floor, and does not touch the ones already at or above it', () => {
    const fixed = addPodfileFixes(PODFILE);
    expect(fixed).toContain("agentrix_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 16.0");
    expect(fixed).toContain("agentrix_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'");
    // loop variables do not reuse `config`, which the Podfile already holds (use_native_modules!)
    expect(fixed.slice(fixed.indexOf(MARKER))).not.toMatch(/\|config\|/);
  });

  it('turns fmt consteval off only when the vendored header is there and still says 1', () => {
    const fixed = addPodfileFixes(PODFILE);
    const block = fixed.slice(fixed.indexOf(MARKER));
    expect(block).toContain("File.join(installer.sandbox.root.to_s, 'fmt', 'include', 'fmt', 'base.h')");
    expect(block).toContain('if File.exist?(agentrix_fmt_base)');
    expect(block).toContain("agentrix_fmt_src.include?('#  define FMT_USE_CONSTEVAL 1')");
    expect(block).toContain("gsub('#  define FMT_USE_CONSTEVAL 1', '#  define FMT_USE_CONSTEVAL 0')");
  });

  it('adds nothing the second time', () => {
    const once = addPodfileFixes(PODFILE);
    expect(addPodfileFixes(once)).toBe(once);
    expect(once.split(MARKER).length - 1).toBe(1);
  });

  it('is valid Ruby when the machine has ruby (ruby -c)', () => {
    const ruby = spawnSync('ruby', ['-c'], { input: addPodfileFixes(PODFILE), encoding: 'utf8' });
    if (ruby.error) {
      return; // no ruby on this machine
    }
    expect(ruby.stderr).toBe('');
    expect(ruby.stdout.trim()).toBe('Syntax OK');
  });

  it('leaves a Podfile without post_install alone', () => {
    const bare = "platform :ios, '16.0'\n\ntarget 'Agentrix' do\n  use_expo_modules!\nend\n";
    expect(addPodfileFixes(bare)).toBe(bare);
  });
});
