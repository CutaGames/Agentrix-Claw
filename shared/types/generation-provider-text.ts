/**
 * The words of a video / 3D generation provider in the interface language (backlog F-3, lane-friends FR-24, C-103 #5).
 *
 * `GET /generation-providers/video` and `/3d` (backend provider-catalog.ts) have always written their words in Chinese
 * (「$0.05–0.15/模型」「开源（自部署）」「纹理细节、易用」), so an English interface showed Chinese. Each provider now also
 * carries `en` with the English of every field that is not already language-free. The plain fields stay Chinese, so an
 * older desktop or phone build reads exactly what it read before.
 *
 * Read by the desktop ProviderPicker and the phone PetCreatorScreen.
 */

/** The fields that are words for a person to read. */
export const GENERATION_PROVIDER_TEXT_FIELDS_V1 = ['name', 'pricingLabel', 'strength', 'capability', 'freeTier', 'latencyHint'] as const;
export type GenerationProviderTextFieldV1 = (typeof GENERATION_PROVIDER_TEXT_FIELDS_V1)[number];

/** English for the fields whose Chinese differs; a field left out reads the same in both languages. */
export type GenerationProviderEnglishV1 = Partial<Record<GenerationProviderTextFieldV1, string>>;

export interface GenerationProviderWordsV1 {
  name: string;
  pricingLabel: string;
  strength: string;
  capability?: string;
  freeTier?: string | null;
  latencyHint?: string;
  en?: GenerationProviderEnglishV1;
}

/** The provider with its words in `language`: English takes `en` where it has one; anything else is the Chinese. */
export function generationProviderInV1<T extends GenerationProviderWordsV1>(provider: T, language: string | null | undefined): T {
  if (language !== 'en' || !provider.en || typeof provider.en !== 'object') return provider;
  const words: Partial<Record<GenerationProviderTextFieldV1, string>> = {};
  for (const field of GENERATION_PROVIDER_TEXT_FIELDS_V1) {
    const english = provider.en[field];
    if (typeof english === 'string' && english.trim() !== '') words[field] = english;
  }
  return { ...provider, ...words };
}

/** True when the text has Chinese characters (used by the catalog test). */
export function hasChineseV1(text: string | null | undefined): boolean {
  return typeof text === 'string' && /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/.test(text);
}
