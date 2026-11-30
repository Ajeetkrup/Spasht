/**
 * Canonical Hindi + Hinglish phoneme inventory (69 tokens).
 *
 * Design notes:
 * - Compact 69-token IPA/pause inventory for low-latency Hindi/Hinglish synthesis.
 * - Preserves Hindi's 4-way stop contrast (unvoiced, aspirated, voiced, breathy-voiced).
 * - Preserves Urdu/Persian/English nukta contrasts (q, x, ɣ, z, f) and retroflex flaps (ɽ, ɽʱ).
 * - Includes 10 explicit nasalized vowels (word-final anusvara & chandrabindu) and Candra vowels (æ, ɔː).
 * - Geminates are represented as doubled phoneme tokens (e.g. पत्ता -> p ə t̪ t̪ aː, अच्छा -> ə tʃ tʃʰ aː)
 *   so MFA aligns closures cleanly and fast-speech min-duration floors keep them distinct.
 */

export const SPECIAL_TOKENS = [
  "<pad>",
  "<bos>",
  "<eos>",
  "<unk>",
  "SIL",
  ",",
  ".",
  "?",
  "!",
] as const;

export const ORAL_VOWELS = [
  "ə",
  "aː",
  "ɪ",
  "iː",
  "ʊ",
  "uː",
  "eː",
  "ɛː",
  "æ",
  "oː",
  "ɔː",
] as const;

export const NASAL_VOWELS = [
  "ə̃",
  "ãː",
  "ɪ̃",
  "ĩː",
  "ʊ̃",
  "ũː",
  "ẽː",
  "ɛ̃ː",
  "õː",
  "ɔ̃ː",
] as const;

export const CONSONANTS = [
  // Velars
  "k",
  "kʰ",
  "ɡ",
  "ɡʱ",
  "ŋ",
  // Palatal affricates
  "tʃ",
  "tʃʰ",
  "dʒ",
  "dʒʱ",
  "ɲ",
  // Retroflex stops
  "ʈ",
  "ʈʰ",
  "ɖ",
  "ɖʱ",
  "ɳ",
  // Dental stops
  "t̪",
  "t̪ʰ",
  "d̪",
  "d̪ʱ",
  "n",
  // Bilabial stops
  "p",
  "pʰ",
  "b",
  "bʱ",
  "m",
  // Approximants, liquids, flaps
  "j",
  "ɾ",
  "l",
  "ʋ",
  "ɽ",
  "ɽʱ",
  // Fricatives & glottal (native + nukta loans)
  "ʃ",
  "s",
  "ɦ",
  "q",
  "x",
  "ɣ",
  "z",
  "f",
] as const;

export const PHONEME_LIST = [
  ...SPECIAL_TOKENS,
  ...ORAL_VOWELS,
  ...NASAL_VOWELS,
  ...CONSONANTS,
] as const;

export type Phoneme = (typeof PHONEME_LIST)[number];

export const PHONEME_TO_ID: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(PHONEME_LIST.map((p, idx) => [p, idx]))
);

export const ID_TO_PHONEME: readonly Phoneme[] = PHONEME_LIST;

export const NASALIZE_VOWEL: Readonly<Record<string, Phoneme>> = Object.freeze({
  "ə": "ə̃",
  "aː": "ãː",
  "ɪ": "ɪ̃",
  "iː": "ĩː",
  "ʊ": "ʊ̃",
  "uː": "ũː",
  "eː": "ẽː",
  "ɛː": "ɛ̃ː",
  "æ": "ɛ̃ː",
  "oː": "õː",
  "ɔː": "ɔ̃ː",
});

export const VOWEL_SET: ReadonlySet<string> = new Set<string>([
  ...ORAL_VOWELS,
  ...NASAL_VOWELS,
]);

export const SHORT_CONSONANT_SET: ReadonlySet<string> = new Set<string>([
  "k", "kʰ", "ɡ", "ɡʱ",
  "tʃ", "tʃʰ", "dʒ", "dʒʱ",
  "ʈ", "ʈʰ", "ɖ", "ɖʱ",
  "t̪", "t̪ʰ", "d̪", "d̪ʱ",
  "p", "pʰ", "b", "bʱ",
  "ɽ", "ɽʱ", "ɾ",
]);

export function phonemesToIds(phonemes: readonly string[]): number[] {
  const unk = PHONEME_TO_ID["<unk>"]!;
  return phonemes.map((p) => PHONEME_TO_ID[p] ?? unk);
}
