/**
 * Jest config — mobile (root) pure-logic SDK tests only.
 * RN/Expo component tests require jest-expo (deferred to Phase 2 sprint).
 */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  // Keep Haste inside the same roots declared by testMatch. The repository
  // contains active worktrees and local backups with duplicate manual mocks;
  // scanning them makes an otherwise targeted mobile test consume all RAM.
  roots: ['<rootDir>/src', '<rootDir>/shared'],
  testMatch: [
    '<rootDir>/src/services/__tests__/**/*.test.ts',
    '<rootDir>/src/navigation/__tests__/**/*.test.ts',
    '<rootDir>/src/utils/__tests__/**/*.test.ts',
    '<rootDir>/shared/**/__tests__/**/*.test.ts',
  ],
  moduleFileExtensions: ['ts', 'tsx', 'js'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { jsx: 'react', esModuleInterop: true, module: 'commonjs', target: 'es2020', strict: false, skipLibCheck: true } }],
  },
  moduleNameMapper: {
    '^expo-secure-store$': '<rootDir>/src/services/__mocks__/expo-secure-store.ts',
    '^@react-native-async-storage/async-storage$': '<rootDir>/src/services/__mocks__/asyncStorage.ts',
    '^react-native-mmkv$': '<rootDir>/src/services/__mocks__/reactNativeMmkv.ts',
    // Expo SDK packages ship ESM in node_modules, which ts-jest does not
    // transform; any import graph reaching src/config/env.ts (expo-constants)
    // or AudioQueuePlayer (expo-av / expo-speech) needs these (2026-09-16).
    '^expo-constants$': '<rootDir>/src/services/__mocks__/expo-constants.ts',
    '^expo-av$': '<rootDir>/src/services/__mocks__/expo-av.ts',
    '^expo-speech$': '<rootDir>/src/services/__mocks__/expo-speech.ts',
    '^expo-crypto$': '<rootDir>/src/services/__mocks__/expo-crypto.ts',
  },
  // `src/config/env.ts` reads the React Native `__DEV__` global at import time.
  globals: { __DEV__: true },
};
