/**
 * Backlog F-3 (lane-friends FR-24, C-103 #5): 做宠物's provider picker showed the catalog's Chinese (「$0.05–0.15/模型」)
 * in an English app. The screen now passes every provider through generationProviderInV1 with the app language, and a
 * server without `en` still shows the Chinese it always did.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { generationProviderInV1 } from '../../../shared/types/generation-provider-text';

const screen = fs.readFileSync(path.join(__dirname, '../../screens/pet/PetCreatorScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
const meshy = {
  id: 'meshy',
  name: 'Meshy 5',
  vendor: 'Meshy',
  pricingLabel: '$0.05–0.15/模型',
  strength: '纹理细节、易用',
  latencyHint: '60-120s',
  en: { pricingLabel: '$0.05–0.15/model', strength: 'Detailed textures, easy to use' },
};

describe('provider words in the app language (F-3)', () => {
  it('English reads the English, Chinese reads the Chinese, an older server (no en) reads the Chinese', () => {
    expect(generationProviderInV1(meshy, 'en')).toMatchObject({ pricingLabel: '$0.05–0.15/model', strength: 'Detailed textures, easy to use', name: 'Meshy 5', latencyHint: '60-120s' });
    expect(generationProviderInV1(meshy, 'zh')).toBe(meshy);
    const { en: _en, ...older } = meshy;
    expect(generationProviderInV1(older, 'en')).toBe(older);
  });

  it('the picker on 做宠物 shows the providers through it, with the app language', () => {
    expect(screen).toContain("import { generationProviderInV1, type GenerationProviderEnglishV1 } from '../../../shared/types/generation-provider-text';");
    expect(screen).toMatch(/export function PetCreatorScreen\(\) \{\n {2}const \{ language \} = useI18n\(\);/);
    expect(screen).toContain('const shown = providers.map((p) => generationProviderInV1(p, language));');
    expect(screen).toContain("const selected = shown.find((p) => p.id === provider);");
    expect(screen).toContain("const live = shown.filter((p) => p.status === 'live');");
    expect(screen).toContain("const coming = shown.filter((p) => p.status === 'coming_soon');");
  });
});
