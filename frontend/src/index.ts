import { chunkText } from "./chunker.ts";
import { devaToPhonemes } from "./g2p.ts";
import { normalizeText, type NormalizeMode, type NormalizeResult } from "./normalizer.ts";
import {
  ID_TO_PHONEME,
  PHONEME_LIST,
  PHONEME_TO_ID,
  phonemesToIds,
  SHORT_CONSONANT_SET,
  VOWEL_SET,
} from "./phonemes.ts";

export const VERSION = "0.1.0";

export interface PhonemizeResult {
  normalizedText: string;
  mode: NormalizeMode;
  phonemes: string[];
  phonemeIds: number[];
}

export interface ChunkPhonemizeResult {
  text: string;
  normalizedText: string;
  phonemes: string[];
  phonemeIds: number[];
}

export function normalize(input: string, mode?: NormalizeMode): NormalizeResult {
  return normalizeText(input, mode);
}

export function phonemize(input: string, mode?: NormalizeMode): PhonemizeResult {
  const norm = normalizeText(input, mode);
  const phonemes = devaToPhonemes(norm.normalizedText, norm.preserveFinalSchwa);
  const phonemeIds = phonemesToIds(phonemes);
  return {
    normalizedText: norm.normalizedText,
    mode: norm.mode,
    phonemes,
    phonemeIds,
  };
}

export function chunkAndPhonemize(
  input: string,
  maxWords = 18
): ChunkPhonemizeResult[] {
  const chunks = chunkText(input, maxWords);
  return chunks.map((text) => {
    const res = phonemize(text, "utterance");
    return {
      text,
      normalizedText: res.normalizedText,
      phonemes: res.phonemes,
      phonemeIds: res.phonemeIds,
    };
  });
}

export {
  chunkText,
  devaToPhonemes,
  ID_TO_PHONEME,
  normalizeText,
  PHONEME_LIST,
  PHONEME_TO_ID,
  phonemesToIds,
  SHORT_CONSONANT_SET,
  VOWEL_SET,
};
export type { NormalizeMode, NormalizeResult };
