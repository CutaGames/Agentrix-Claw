/**
 * O-07 (12-06 inventory, E335; phone 1.5.3): the phone's first run speaks of 「你的 Agent」 like the web and the desktop
 * (E330). It used to open with 「诞生你的 AI」, a pet look to pick (灵狐 by default) and 「赋予它灵魂」, then 「灵魂的第一句话」.
 * With M0 it is now welcome → the Agent's name (default: the nickname and 「的助手」) → 连接你的电脑 (skippable).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { AGENT_NAME_MAX_LEN, defaultAgentName } from '../../components/onboarding/defaultAgentName';
import { firstRunCompleted } from '../../components/onboarding/m0FirstRun';
import { currentStep, type OnboardingStep } from '../../stores/soulBirthStore';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;,({])\/\/.*$/gm, '$1');

/** What the M0 first run draws: the scaffold, the first step, the computer step and the pairing card inside it. */
const M0_FIRST_RUN = [
  'src/components/onboarding/StepScaffold.tsx',
  'src/components/onboarding/steps/BirthStep.tsx',
  'src/components/onboarding/defaultAgentName.ts',
  'src/components/onboarding/steps/ConnectDesktopStep.tsx',
  'src/components/desktop/DesktopBanner.tsx',
];
const PET_OR_SOUL_ZH = /宠|灵狐|灵魂|皮肤|诞生|苏醒|孵化|萌芽|墨灵|小灵|元神/;
const PET_OR_SOUL_EN = /\bpets?\b|\bsouls?\b|kitsune|\bhatch|\bwake it\b|waking up/i;
/** String literals only, so identifiers such as SoulBirthStepProps and petName do not count. */
const literals = (code: string) => [...code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2]);

describe('O-07: the first run has no pet and no soul', () => {
  it.each(M0_FIRST_RUN)('%s says nothing about pets or souls', (file) => {
    const hits = literals(stripComments(read(file))).filter((s) => PET_OR_SOUL_ZH.test(s) || PET_OR_SOUL_EN.test(s));
    expect(hits).toEqual([]);
  });

  it('the first step is welcome, then the name, then the Agent is made; no look, no camera, no market', () => {
    const birth = read('src/components/onboarding/steps/BirthStep.tsx');
    expect(birth).toContain("type Phase = 'welcome' | 'setup' | 'creating' | 'failed';");
    expect(birth).toContain("t({ en: 'Welcome to Agentrix', zh: '欢迎使用 Agentrix' })");
    expect(birth).toContain("t({ en: 'Name your Agent', zh: '给你的 Agent 起个名字' })");
    expect(birth).toContain('const defaultName = t(defaultAgentName(nickname));');
    expect(birth).toContain('placeholder={defaultName}');
    for (const gone of ['PetRenderer', 'BUILTIN_AVATARS', 'avatarId', 'navRefNavigate', 'suspend']) {
      expect([gone, birth.includes(gone)]).toEqual([gone, false]);
    }
  });

  it('with M0 the first run is the name and then 连接你的电脑, and it ends there', () => {
    const none: Record<OnboardingStep, boolean> = { birth: false, first_words: false, connect_desktop: false, settle_aeon: false };
    expect(currentStep(firstRunCompleted(none, true))).toBe('birth');
    expect(currentStep(firstRunCompleted({ ...none, birth: true }, true))).toBe('connect_desktop');
    expect(currentStep(firstRunCompleted({ ...none, birth: true, connect_desktop: true }, true))).toBeNull();
  });
});

describe('O-07: the default name', () => {
  it('is the nickname and 「的助手」, as owners name their Agent on the web', () => {
    expect(defaultAgentName('测试甲')).toEqual({ zh: '测试甲的助手', en: "测试甲's assistant" });
    expect(defaultAgentName('  Ann ')).toEqual({ zh: 'Ann的助手', en: "Ann's assistant" });
  });

  it('is 「我的助手」 without a nickname, and never comes from anything else', () => {
    for (const v of [undefined, null, '', '   ', 42]) expect(defaultAgentName(v)).toEqual({ zh: '我的助手', en: 'My assistant' });
  });

  it('fits the name field', () => {
    const long = '很长的名字'.repeat(10);
    for (const name of Object.values(defaultAgentName(long))) expect([...name].length).toBeLessThanOrEqual(AGENT_NAME_MAX_LEN);
    expect(defaultAgentName(long).zh.endsWith('的助手')).toBe(true);
  });
});
