/**
 * O-30 (1.5.4): what the Android package leaves out, and why the phone still works without it.
 *
 * - Native libraries no arm64 phone loads (android/app/build.gradle jniLibs excludes): the llama.rn variants
 *   v8_2_i8mm and v8_2_dotprod_i8mm_hexagon_opencl, and whisper.rn's generic librnwhisper.so. The loaders in
 *   node_modules are read here so a library upgrade that changes how they pick a file fails this test.
 * - The Hexagon NPU libraries llama.rn copies into assets/ggml-hexagon/.
 * - Old-direction art (Aeon world, pet sprite sheets) in M0 four-zone builds: the release build inlines the two
 *   switches and Metro's constant folding drops the requires. The files are run through babel-preset-expo (production)
 *   and Metro's constant-folding plugin, the two steps Metro runs before it collects a file's dependencies.
 * - Native libraries packed compressed (expo-build-properties android.useLegacyPackaging).
 */
import { describe, it, expect, jest } from '@jest/globals';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { resolveLocalLlamaContextInitOptions } from '../llamaContextConfig.service';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const EXCLUDED = [
  '**/librnllama_v8_2_i8mm.so',
  '**/librnllama_jni_v8_2_i8mm.so',
  '**/librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so',
  '**/librnllama_jni_v8_2_dotprod_i8mm_hexagon_opencl.so',
  '**/librnwhisper.so',
];

function jniExcludes(gradle: string): string[] {
  const start = gradle.indexOf('jniLibs {');
  const block = gradle.slice(start, gradle.indexOf('androidResources', start));
  const list = block.slice(block.indexOf('excludes += ['), block.indexOf(']', block.indexOf('excludes += [')));
  return Array.from(list.matchAll(/'([^']+)'/g), (m) => m[1]);
}

describe('O-30 native libraries', () => {
  const gradle = read('android/app/build.gradle');

  it('leaves out exactly the five libraries no arm64 phone loads', () => {
    expect(jniExcludes(gradle)).toEqual(EXCLUDED);
  });

  it('keeps every llama.rn build a phone can still pick, and the generic fallback', () => {
    const kept = ['rnllama', 'rnllama_jni', 'rnllama_v8', 'rnllama_jni_v8', 'rnllama_v8_2', 'rnllama_jni_v8_2',
      'rnllama_v8_2_dotprod', 'rnllama_jni_v8_2_dotprod', 'rnllama_v8_2_dotprod_i8mm', 'rnllama_jni_v8_2_dotprod_i8mm',
      'rnwhisper_v8', 'rnwhisper_v8fp16_va_2'];
    for (const name of kept) {
      expect(jniExcludes(gradle).some((pattern) => pattern.endsWith(`/lib${name}.so`))).toBe(false);
    }
  });

  it('llama.rn tries each variant, catches a missing one and falls back to the generic library', () => {
    const java = read('node_modules/llama.rn/android/src/main/java/com/rnllama/RNLlama.java');
    const order = ['rnllama_jni_v8_2_dotprod_i8mm_hexagon_opencl', 'rnllama_jni_v8_2_dotprod_i8mm', 'rnllama_jni_v8_2_dotprod',
      'rnllama_jni_v8_2_i8mm', 'rnllama_jni_v8_2', 'rnllama_jni_v8'];
    let at = 0;
    for (const lib of order) {
      const i = java.indexOf(`tryLoadLibrary("${lib}")`, at);
      expect(i).toBeGreaterThan(at);
      at = i;
    }
    // A miss is caught, and the i8mm-only build is only tried on a CPU with i8mm and without dotprod.
    expect(java).toMatch(/private static boolean tryLoadLibrary\(String libraryName\) \{\s*try \{\s*System\.loadLibrary\(libraryName\);\s*return true;\s*\} catch \(UnsatisfiedLinkError ignored\) \{\s*return false;/);
    expect(java).toMatch(/if \(!jniLoaded && hasI8mm\) \{\s*if \(tryLoadLibrary\("rnllama_jni_v8_2_i8mm"\)\)/);
    expect(java).toMatch(/if \(!jniLoaded\) \{\s*\/\/ Fallback to generic JNI\s*System\.loadLibrary\("rnllama_jni"\);/);
    expect(java).toContain('System.loadLibrary("rnllama");');
  });

  it('the hexagon_opencl build only adds GPU and NPU back ends, and Android keeps every model on the CPU', () => {
    for (const profile of ['text', 'multimodal', 'speech'] as const) {
      for (const stage of ['primary', 'fallback'] as const) {
        expect(resolveLocalLlamaContextInitOptions(profile, stage, 'android').n_gpu_layers).toBe(0);
      }
    }
    const cmake = read('node_modules/llama.rn/android/src/main/rnllama/CMakeLists.txt');
    expect(cmake).toContain('build_rnllama_library("rnllama_v8_2_dotprod_i8mm" "arm" "-march=armv8.2-a+dotprod+i8mm")');
    expect(cmake).toContain('build_rnllama_library("rnllama_v8_2_dotprod_i8mm_hexagon_opencl" "arm" "-march=armv8.2-a+dotprod+i8mm")');
  });

  it('whisper.rn never loads the generic library on arm64', () => {
    const java = read('node_modules/whisper.rn/android/src/main/java/com/rnwhisper/WhisperContext.java');
    const arm64 = java.slice(java.indexOf('if (WhisperContext.isArm64V8a())'), java.indexOf('} else if (WhisperContext.isArmeabiV7a())'));
    expect(arm64).toContain('System.loadLibrary("rnwhisper_v8fp16_va_2")');
    expect(arm64).toContain('System.loadLibrary("rnwhisper_v8")');
    expect(java).not.toContain('System.loadLibrary("rnwhisper")');
  });

  it('leaves out the Hexagon NPU assets, which llama.rn skips when they are missing', () => {
    expect(gradle).toMatch(/ignoreAssetsPattern '[^']*:!libggml-htp-\*\.so'/);
    const java = read('node_modules/llama.rn/android/src/main/java/com/rnllama/RNLlama.java');
    expect(java).toMatch(/extractHtpLibrariesFromAssets\(context\);\s*\} catch \(Exception e\) \{/);
    expect(java).toContain('Log.w(NAME, "Failed to extract HTP library " + libName, e);');
  });

  it('packs native libraries compressed, in app.json and in the committed gradle.properties', () => {
    const expo = JSON.parse(read('app.json')).expo;
    const props = (expo.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { android: Record<string, unknown> }];
    expect(props[1].android.useLegacyPackaging).toBe(true);
    expect(read('android/gradle.properties')).toMatch(/^expo\.useLegacyPackaging=true$/m);
  });
});

describe('O-30 in CI', () => {
  const yml = read('.github/workflows/build-apk.yml');
  const stepAt = (name: string) => yml.indexOf(`- name: ${name}`);
  const stepText = (name: string) => {
    const at = stepAt(name);
    return yml.slice(at, yml.indexOf('- name:', at + 8));
  };

  it('runs this test after npm install and before the build', () => {
    const at = stepAt('APK slimming check (O-30)');
    expect(at).toBeGreaterThan(stepAt('npm install'));
    expect(at).toBeLessThan(stepAt('Build public release APK'));
    expect(stepText('APK slimming check (O-30)')).toContain('src/services/__tests__/apkSlimO30.test.ts');
  });

  it('checks the built APK: the five excluded libraries are absent, the loaded ones present', () => {
    const at = stepAt('Check native libraries in the APK (O-30)');
    expect(at).toBeGreaterThan(stepAt('Build public release APK'));
    expect(at).toBeLessThan(stepAt('Stage public release APK'));
    const step = stepText('Check native libraries in the APK (O-30)');
    const [absent, present] = Array.from(step.matchAll(/for lib in ([a-z0-9_. ]+); do/g), (m) => m[1].trim().split(/\s+/));
    expect(absent).toEqual(EXCLUDED.map((p) => p.replace('**/', '')));
    expect(present).toEqual(['librnllama.so', 'librnllama_jni.so', 'librnllama_v8_2_dotprod_i8mm.so', 'librnllama_jni_v8_2_dotprod_i8mm.so', 'librnwhisper_v8.so', 'librnwhisper_v8fp16_va_2.so']);
    expect(step).toContain("grep -q '^assets/ggml-hexagon/'");
  });
});

// Runs in a plain node process: Babel's preset loads JSON data files that this jest config does not resolve.
const TRANSFORM = `
const babel = require('@babel/core');
const { constantFoldingPlugin } = require('metro-transform-plugins');
const fs = require('fs');
const filename = process.argv[1];
const first = babel.transformSync(fs.readFileSync(filename, 'utf8'), {
  ast: true, code: false, babelrc: false, configFile: false, filename,
  presets: [require.resolve('babel-preset-expo')],
  caller: { name: 'metro', bundler: 'metro', platform: 'android', isDev: false, isServer: false },
});
const folded = babel.transformFromAstSync(first.ast, '', {
  ast: false, code: true, comments: false, babelrc: false, configFile: false, filename, plugins: [constantFoldingPlugin],
});
// Any string naming one of the pictures, required or not.
process.stdout.write(JSON.stringify(Array.from(folded.code.matchAll(/["']([^"']*assets\\/(?:aeon|pets)\\/[^"']*\\.png)["']/g), (m) => m[1])));
`;

/** The asset requires left in a file after Metro's production transform, with the given switches set. */
function assetRequires(rel: string, env: Record<string, string | undefined>): string[] {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', BABEL_ENV: 'production' };
  for (const k of ['EXPO_PUBLIC_MOBILE_M0', 'EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA']) {
    if (env[k] === undefined) delete childEnv[k];
    else childEnv[k] = env[k];
  }
  const run = spawnSync(process.execPath, ['-e', TRANSFORM, path.join(ROOT, rel)], { cwd: ROOT, env: childEnv, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout);
}

describe('O-30 old-direction art', () => {
  const files = ['src/components/aeon/aeonAssets.ts', 'src/components/PetSpriteImage.tsx'];
  const film = { EXPO_PUBLIC_MOBILE_M0: '1', EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: '1' };

  it.each(files)('%s: left out of the film and the M0 four-zone preview', (rel) => {
    expect(assetRequires(rel, film)).toEqual([]);
  });

  it.each(files)('%s: left out when no switch is set (M0 and the four-zone IA are on by default)', (rel) => {
    expect(assetRequires(rel, {})).toEqual([]);
  });

  it.each(files)('%s: kept when M0 is switched off (four-zone previews, signing checks)', (rel) => {
    expect(assetRequires(rel, { EXPO_PUBLIC_MOBILE_M0: '0', EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: '1' }).length).toBeGreaterThan(5);
    expect(assetRequires(rel, { EXPO_PUBLIC_MOBILE_M0: 'false', EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: '1' }).length).toBeGreaterThan(5);
  });

  it.each(files)('%s: O-27, the old four-zone switch no longer brings the art back (only M0 decides)', (rel) => {
    expect(assetRequires(rel, { EXPO_PUBLIC_MOBILE_M0: '1', EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: '0' })).toEqual([]);
    expect(assetRequires(rel, { EXPO_PUBLIC_MOBILE_M0: '1', EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA: 'false' })).toEqual([]);
    expect(read(rel)).not.toContain('EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA');
  });

  it('every sprite and Aeon picture is behind the switch (none left in the film)', () => {
    const all = files.flatMap((rel) => assetRequires(rel, { EXPO_PUBLIC_MOBILE_M0: '0' }));
    expect(all.filter((p) => p.includes('/assets/pets/sprites/')).length).toBe(46);
    expect(all.filter((p) => p.includes('/assets/aeon/')).length).toBe(22);
  });

  it('without the art the lookups give undefined (callers fall back), not an empty object', () => {
    const saved = { m0: process.env.EXPO_PUBLIC_MOBILE_M0, fz: process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA };
    try {
      delete process.env.EXPO_PUBLIC_MOBILE_M0;
      delete process.env.EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA;
      jest.isolateModules(() => {
        const a = require('../../components/aeon/aeonAssets');
        expect(a.AEON_PLOT_GROUND).toBeUndefined();
        expect(a.tileImage('base')).toBeUndefined();
        expect(a.tileImage('road')).toBeUndefined();
        expect(a.buildImage('hq-tower')).toBeUndefined();
        expect(a.roomImage('company')).toBeUndefined();
        expect(a.AEON_TILES).toEqual({});
      });
    } finally {
      for (const [k, v] of [['EXPO_PUBLIC_MOBILE_M0', saved.m0], ['EXPO_PUBLIC_MOBILE_FOUR_ZONE_IA', saved.fz]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('the splash shows the logo when the sheets are left out', () => {
    const app = read('App.tsx');
    const splash = app.slice(app.indexOf('function SplashScreen'), app.indexOf('function SplashScreen') + 1600);
    expect(splash).toMatch(/PET_SPRITES_BUNDLED \? \(\s*<PetSpriteImage sprite="idle"[^]*\) : \(\s*<Image source=\{require\('\.\/Agentrix Logo\/agentrix_logo_square_transparent\.png'\)\}/);
  });
});
